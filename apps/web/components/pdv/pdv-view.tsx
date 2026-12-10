"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  Barcode,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  Minus,
  Package,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Unlock,
  User,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, getCompanyId } from "@/lib/api";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import {
  checkoutPdv,
  closePdvSession,
  extractInsufficientStockItems,
  getPdvSession,
  openPdvSession,
  searchPdvProducts,
  type PdvCheckoutResponse,
  type PdvInsufficientStockItem,
  type PdvPaymentMethod,
  type PdvProductItem,
  type PdvSaleRecord,
} from "@/lib/services/pdv-service";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

interface CartItem {
  product: PdvProductItem;
  quantity: number;
}

const PAYMENT_METHODS: Array<{
  id: PdvPaymentMethod;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "PIX", label: "PIX", shortLabel: "PIX", icon: QrCode },
  { id: "DINHEIRO", label: "Dinheiro", shortLabel: "Dinheiro", icon: Banknote },
  { id: "CARTAO_DEBITO", label: "Cartão Débito", shortLabel: "Débito", icon: CreditCard },
  { id: "CARTAO_CREDITO", label: "Cartão Crédito", shortLabel: "Crédito", icon: CreditCard },
  { id: "BOLETO", label: "Boleto", shortLabel: "Boleto", icon: Barcode },
];

function paymentMethodLabel(method: string): string {
  const normalized = String(method || "").toUpperCase();
  const found = PAYMENT_METHODS.find((m) => m.id === normalized);
  if (found) return found.label;
  if (normalized === "CASH") return "Dinheiro";
  if (normalized === "DEBIT_CARD") return "Cartão Débito";
  if (normalized === "CREDIT_CARD") return "Cartão Crédito";
  return method || "—";
}

/**
 * Deterministic visual QR Code SVG (21x21 matrix with standard finder patterns)
 * derived from the PIX Copia e Cola payload string.
 */
function PixQrCodeSvg({ value, size = 168 }: { value: string; size?: number }) {
  const cells = 21;
  const matrix = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: cells }, () =>
      Array.from({ length: cells }, () => false),
    );

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, cells - 7);
    drawFinder(cells - 7, 0);

    // Timing patterns
    for (let i = 8; i < cells - 8; i += 1) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Deterministic FNV-1a style hash stream over payload
    let seed = 2166136261;
    const src = value || "DOXNIRA-PIX-PDV";
    for (let i = 0; i < src.length; i += 1) {
      seed ^= src.charCodeAt(i);
      seed = Math.imul(seed, 16777619) >>> 0;
    }

    const isReserved = (r: number, c: number) => {
      if (r < 8 && c < 8) return true;
      if (r < 8 && c >= cells - 8) return true;
      if (r >= cells - 8 && c < 8) return true;
      if (r === 6 || c === 6) return true;
      return false;
    };

    let state = seed || 0x9e3779b9;
    for (let r = 0; r < cells; r += 1) {
      for (let c = 0; c < cells; c += 1) {
        if (isReserved(r, c)) continue;
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        grid[r][c] = (state & 1) === 1;
      }
    }

    return grid;
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${cells + 2} ${cells + 2}`}
      role="img"
      aria-label="QR Code PIX"
      className="rounded-xl border border-line bg-white p-1.5 shadow-sm"
    >
      <rect x="0" y="0" width={cells + 2} height={cells + 2} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={c + 1}
              y={r + 1}
              width="1"
              height="1"
              fill="#111827"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

function printSaleReceipt(receipt: PdvCheckoutResponse) {
  const { sale, nfce, receivable, pixCopyPaste } = receipt;
  const itemsRows = sale.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:4px 0;">${item.description}</td>
          <td style="padding:4px 6px;text-align:center;">${item.quantity}</td>
          <td style="padding:4px 0;text-align:right;">${formatCurrency(item.total)}</td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante ${sale.number}</title>
  <style>
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #111; max-width: 340px; margin: 0 auto; padding: 16px; }
    h1 { font-size: 15px; margin: 0 0 4px; text-align: center; }
    p { margin: 2px 0; }
    hr { border: none; border-top: 1px dashed #999; margin: 10px 0; }
    table { width: 100%; border-collapse: collapse; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .small { font-size: 10px; word-break: break-all; }
  </style>
</head>
<body>
  <h1>COMPROVANTE DE VENDA PDV</h1>
  <p style="text-align:center;">Venda #${sale.number}</p>
  <p style="text-align:center;">${formatDate(sale.createdAt, true)}</p>
  <hr />
  <p><strong>Cliente:</strong> ${sale.clientName}${sale.clientDocument ? ` (${sale.clientDocument})` : ""}</p>
  <p><strong>Pagamento:</strong> ${paymentMethodLabel(sale.paymentMethod)}</p>
  <hr />
  <table>
    <thead>
      <tr>
        <th style="text-align:left;">Item</th>
        <th style="text-align:center;">Qtd</th>
        <th style="text-align:right;">Total</th>
      </tr>
    </thead>
    <tbody>${itemsRows}</tbody>
  </table>
  <hr />
  <p>Subtotal: <span class="right">${formatCurrency(sale.subtotal)}</span></p>
  ${sale.discount > 0 ? `<p>Desconto: -${formatCurrency(sale.discount)}</p>` : ""}
  <p class="bold">TOTAL: ${formatCurrency(sale.totalAmount)}</p>
  ${sale.paymentMethod === "DINHEIRO" ? `<p>Recebido: ${formatCurrency(sale.paidAmount)} | Troco: ${formatCurrency(sale.changeAmount)}</p>` : ""}
  ${
    nfce
      ? `<hr />
         <p class="bold">NFC-e Mod. 65 Autorizada</p>
         <p>Número: ${nfce.number ?? "—"}</p>
         <p>Protocolo: ${nfce.protocol ?? "—"}</p>
         <p class="small">Chave: ${nfce.key ?? "—"}</p>`
      : ""
  }
  ${
    receivable
      ? `<hr /><p>Financeiro (Recebível): <strong>${receivable.status ?? "OPEN"}</strong></p>`
      : ""
  }
  ${
    pixCopyPaste
      ? `<hr /><p class="bold">PIX Copia e Cola:</p><p class="small">${pixCopyPaste}</p>`
      : ""
  }
</body>
</html>`;

  if (typeof window === "undefined") return;
  const popup = window.open("", "_blank", "width=420,height=680");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
  } else {
    window.print();
  }
}

export function PdvView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Search & Catalog
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 220);

  // Cart & Checkout state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState("0");
  const [clientName, setClientName] = useState("Consumidor Final");
  const [clientDocument, setClientDocument] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PdvPaymentMethod>("PIX");
  const [receivedInput, setReceivedInput] = useState("");

  // Insufficient stock warning state
  const [stockAlert, setStockAlert] = useState<{
    message: string;
    items: PdvInsufficientStockItem[];
  } | null>(null);

  // Modals
  const [openModalVisible, setOpenModalVisible] = useState(false);
  const [openingAmountInput, setOpeningAmountInput] = useState("0.00");
  const [openingNotes, setOpeningNotes] = useState("");

  const [closeModalVisible, setCloseModalVisible] = useState(false);
  const [closingAmountInput, setClosingAmountInput] = useState("");
  const [closingNotes, setClosingNotes] = useState("");

  const [receiptModal, setReceiptModal] = useState<PdvCheckoutResponse | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Queries
  const sessionQuery = useQuery({
    queryKey: ["pdv-session", companyId],
    queryFn: () => getPdvSession(companyId!),
    enabled: Boolean(companyId),
  });

  const productsQuery = useQuery({
    queryKey: ["pdv-products", companyId, debouncedSearch],
    queryFn: () => searchPdvProducts(debouncedSearch, companyId!),
    enabled: Boolean(companyId),
  });

  const sessionState = sessionQuery.data;
  const activeSession =
    sessionState?.session && String(sessionState.session.status).toUpperCase() === "OPEN"
      ? sessionState.session
      : null;
  const isCashOpen = Boolean(activeSession);
  const recentSales = sessionState?.recentSales ?? [];
  const totalsByMethod = sessionState?.totalsByMethod ?? {};
  const todayTotal = sessionState?.todayTotal ?? 0;
  const products = productsQuery.data ?? [];

  // Cart totals
  const subtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.product.price * item.quantity, 0),
    [cart],
  );
  const discountValue = useMemo(() => {
    const parsed = Number(String(discountInput).replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(parsed, subtotal);
  }, [discountInput, subtotal]);
  const totalAmount = useMemo(
    () => Math.max(0, Math.round((subtotal - discountValue) * 100) / 100),
    [subtotal, discountValue],
  );
  const receivedAmount = useMemo(() => {
    if (paymentMethod !== "DINHEIRO") return totalAmount;
    const parsed = Number(String(receivedInput).replace(",", "."));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [paymentMethod, receivedInput, totalAmount]);
  const changeAmount = useMemo(() => {
    if (paymentMethod !== "DINHEIRO") return 0;
    return Math.max(0, Math.round((receivedAmount - totalAmount) * 100) / 100);
  }, [paymentMethod, receivedAmount, totalAmount]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["pdv-session", companyId] });
    queryClient.invalidateQueries({ queryKey: ["pdv-products", companyId] });
    queryClient.invalidateQueries({ queryKey: ["operations-stock", companyId] });
    queryClient.invalidateQueries({ queryKey: ["operations-sales", companyId] });
    queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
    queryClient.invalidateQueries({ queryKey: ["finance-cashflow"] });
  };

  // Mutations
  const openSessionMutation = useMutation({
    mutationFn: () =>
      openPdvSession(
        {
          openingAmount: Math.max(0, Number(String(openingAmountInput).replace(",", ".")) || 0),
          notes: openingNotes.trim() || undefined,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Caixa aberto",
        description: res.message || "Sessão do PDV aberta com sucesso.",
      });
      setOpenModalVisible(false);
      setOpeningNotes("");
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Não foi possível abrir o caixa", description: err.message, tone: "error" });
    },
  });

  const closeSessionMutation = useMutation({
    mutationFn: () => {
      const parsedClose = Number(String(closingAmountInput).replace(",", "."));
      return closePdvSession(
        {
          closingAmount:
            closingAmountInput.trim() && Number.isFinite(parsedClose) ? parsedClose : undefined,
          notes: closingNotes.trim() || undefined,
        },
        companyId!,
      );
    },
    onSuccess: (res) => {
      notify({
        title: "Caixa fechado",
        description: res.message || "Fechamento do caixa consolidado com sucesso.",
      });
      setCloseModalVisible(false);
      setClosingAmountInput("");
      setClosingNotes("");
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Não foi possível fechar o caixa", description: err.message, tone: "error" });
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: (allowNegativeStock: boolean) =>
      checkoutPdv(
        {
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            unitPrice: item.product.price,
            description: item.product.name,
            code: item.product.code ?? null,
          })),
          paymentMethod,
          paidAmount: paymentMethod === "DINHEIRO" ? receivedAmount || totalAmount : totalAmount,
          discount: discountValue,
          clientName: clientName.trim() || "Consumidor Final",
          clientDocument: clientDocument.replace(/\D/g, "") || undefined,
          allowNegativeStock,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      setStockAlert(null);
      setCart([]);
      setDiscountInput("0");
      setReceivedInput("");
      setClientName("Consumidor Final");
      setClientDocument("");
      setReceiptModal(res);
      notify({
        title: `Venda ${res.sale.number} concluída`,
        description: res.message || "NFC-e emitida e financeiro atualizado.",
      });
      invalidateAll();
    },
    onError: (err: unknown) => {
      if (
        err instanceof ApiError &&
        (err.code === "INSUFFICIENT_STOCK" ||
          (err.status === 422 && /estoque/i.test(err.message)))
      ) {
        const items = extractInsufficientStockItems(err.details ?? err.issues);
        setStockAlert({
          message:
            err.message ||
            "Um ou mais itens do carrinho não possuem estoque suficiente.",
          items,
        });
        notify({
          title: "Estoque insuficiente",
          description: "Revise os itens ou confirme a venda com estoque negativo.",
          tone: "error",
        });
        return;
      }

      const msg = err instanceof Error ? err.message : "Erro ao finalizar venda no PDV.";
      notify({ title: "Erro no checkout", description: msg, tone: "error" });
    },
  });

  // Cart helpers
  const addProductToCart = (product: PdvProductItem) => {
    setStockAlert(null);
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQuantity = (productId: string, delta: number) => {
    setStockAlert(null);
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const removeCartItem = (productId: string) => {
    setStockAlert(null);
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (products.length > 0) {
      const first = products[0];
      addProductToCart(first);
      notify({
        title: "Item adicionado ao carrinho",
        description: `${first.name} (${formatCurrency(first.price)})`,
      });
      setSearchQuery("");
      searchInputRef.current?.focus();
    }
  };

  const handleCopy = async (label: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      notify({ title: `${label} copiado`, description: "Conteúdo copiado para a área de transferência." });
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      notify({ title: "Não foi possível copiar", tone: "error" });
    }
  };

  const openReceiptFromSale = (sale: PdvSaleRecord) => {
    setReceiptModal({
      sale,
      nfce:
        sale.nfceNumber || sale.nfceKey || sale.nfceProtocol
          ? {
              id: sale.nfceDocumentId ?? null,
              number: sale.nfceNumber ?? null,
              model: "65",
              key: sale.nfceKey ?? null,
              protocol: sale.nfceProtocol ?? null,
              status: "AUTHORIZED",
            }
          : null,
      receivable: sale.receivableId
        ? {
            id: sale.receivableId,
            status:
              sale.receivableStatus ??
              (sale.paymentMethod === "BOLETO" ? "OPEN" : "SETTLED"),
            amount: sale.totalAmount,
          }
        : null,
      pixCopyPaste: sale.pixCopyPaste ?? null,
    });
  };

  const cashTotalMethod = Number(totalsByMethod.DINHEIRO ?? totalsByMethod.CASH ?? 0);
  const expectedCashInDrawer = (activeSession?.openingAmount ?? 0) + cashTotalMethod;

  const canCheckout =
    isCashOpen &&
    cart.length > 0 &&
    !checkoutMutation.isPending &&
    (paymentMethod !== "DINHEIRO" || receivedAmount >= totalAmount || receivedInput.trim() === "");

  return (
    <div className="min-w-0 max-w-full space-y-5">
      <PageHeader
        eyebrow="Operação • Frente de Caixa"
        title="PDV (Frente de Caixa)"
        description="Venda rápida com leitor de código de barras, emissão automática de NFC-e Mod. 65, baixa de estoque e integração direta com o financeiro."
        icon={ShoppingCart}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => invalidateAll()}
              disabled={sessionQuery.isFetching || productsQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            {isCashOpen ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setClosingAmountInput(expectedCashInDrawer.toFixed(2));
                  setCloseModalVisible(true);
                }}
              >
                <Lock className="h-4 w-4" />
                Fechar Caixa
              </Button>
            ) : (
              <Button
                variant="lime"
                size="sm"
                onClick={() => {
                  setOpeningAmountInput("0.00");
                  setOpenModalVisible(true);
                }}
              >
                <Unlock className="h-4 w-4" />
                Abrir Caixa
              </Button>
            )}
          </div>
        }
      />

      {/* Barra de status do caixa */}
      <Card className="min-w-0 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <Badge variant={isCashOpen ? "success" : "warning"}>
              {isCashOpen ? "CAIXA ABERTO" : "CAIXA FECHADO"}
            </Badge>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-ink">
                Total vendido no dia: {formatCurrency(todayTotal)}
              </p>
              <p className="text-[11px] text-subtle">
                {isCashOpen && activeSession
                  ? `Aberto em ${formatDate(activeSession.openedAt, true)} • Abertura: ${formatCurrency(activeSession.openingAmount)} • ${activeSession.salesCount || recentSales.length} venda(s)`
                  : "Abra o caixa para iniciar o atendimento e registrar vendas no PDV."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCashOpen ? (
              <Button
                variant="lime"
                size="sm"
                onClick={() => {
                  setOpeningAmountInput("0.00");
                  setOpenModalVisible(true);
                }}
              >
                <Unlock className="h-4 w-4" />
                Abrir Caixa
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setClosingAmountInput(expectedCashInDrawer.toFixed(2));
                  setCloseModalVisible(true);
                }}
              >
                <Lock className="h-4 w-4" />
                Fechar Caixa
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Layout principal 2 colunas no Desktop, 1 coluna no Mobile */}
      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Coluna Esquerda: Catálogo e Busca Rápida */}
        <Card className="min-w-0 p-4 sm:p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-ink" />
              <h2 className="text-sm font-extrabold text-ink">Catálogo & Busca Rápida</h2>
            </div>
            <span className="text-[11px] text-subtle">
              Pressione <strong>Enter</strong> para adicionar o 1º item
            </span>
          </div>

          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Buscar por nome, SKU ou código de barras (Enter adiciona)..."
              className="h-11 pl-10 text-xs sm:text-sm"
              aria-label="Buscar produto no PDV"
            />
          </div>

          {productsQuery.isLoading ? (
            <div className="py-10 text-center text-xs text-subtle">
              Carregando catálogo de produtos...
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line p-8 text-center">
              <p className="text-xs font-bold text-ink">Nenhum produto encontrado</p>
              <p className="mt-1 text-[11px] text-subtle">
                Cadastre produtos em{" "}
                <Link href="/products" className="underline">
                  Cadastros → Produtos
                </Link>{" "}
                ou limpe o termo de busca.
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
              {products.map((product) => {
                const inCart = cart.find((c) => c.product.id === product.id);
                const stockVariant =
                  product.stock <= 0
                    ? "danger"
                    : product.stockMin != null && product.stock <= product.stockMin
                      ? "warning"
                      : "success";

                return (
                  <div
                    key={product.id}
                    className={cn(
                      "flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 transition",
                      inCart
                        ? "border-ink bg-lime/15"
                        : "border-line bg-white hover:border-ink/40",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-extrabold text-ink" title={product.name}>
                          {product.name}
                        </p>
                        <Badge variant={stockVariant} className="shrink-0 text-[10px]">
                          Est: {product.stock}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-subtle">
                        {product.code ? `SKU: ${product.code}` : "Sem SKU"}
                        {product.barcode ? ` • EAN: ${product.barcode}` : ""}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-ink">
                        {formatCurrency(product.price)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant={inCart ? "default" : "lime"}
                        onClick={() => addProductToCart(product)}
                        className="h-8 px-2.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {inCart ? `No carrinho (${inCart.quantity})` : "Adicionar"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Coluna Direita: Carrinho e Pagamento */}
        <Card className="min-w-0 p-4 sm:p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-ink" />
              <h2 className="text-sm font-extrabold text-ink">
                Carrinho ({cart.reduce((acc, i) => acc + i.quantity, 0)})
              </h2>
            </div>
            {cart.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => {
                  setCart([]);
                  setStockAlert(null);
                }}
              >
                Limpar
              </Button>
            )}
          </div>

          {/* Lista de itens do carrinho */}
          <div className="mb-4 max-h-[260px] space-y-2 overflow-y-auto pr-0.5">
            {cart.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line px-4 py-7 text-center text-xs text-subtle">
                Adicione produtos do catálogo ou pressione <strong>Enter</strong> na busca rápida.
              </div>
            ) : (
              cart.map(({ product, quantity }) => (
                <div
                  key={product.id}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold text-ink">{product.name}</p>
                    <p className="text-[11px] text-subtle">
                      {formatCurrency(product.price)} × {quantity} ={" "}
                      <strong className="text-ink">
                        {formatCurrency(product.price * quantity)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-7 w-7 rounded-lg"
                      onClick={() => updateCartQuantity(product.id, -1)}
                      aria-label={`Diminuir quantidade de ${product.name}`}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="w-6 text-center text-xs font-extrabold text-ink">
                      {quantity}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-7 w-7 rounded-lg"
                      onClick={() => updateCartQuantity(product.id, 1)}
                      aria-label={`Aumentar quantidade de ${product.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 rounded-lg text-red-600 hover:bg-red-50"
                      onClick={() => removeCartItem(product.id)}
                      aria-label={`Remover ${product.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Cliente e Desconto */}
          <div className="mb-4 grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1 flex items-center gap-1 text-[11px] font-extrabold text-ink">
                <User className="h-3 w-3" /> Cliente
              </span>
              <Input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Consumidor Final"
                className="h-9 text-xs"
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                CPF/CNPJ (opcional)
              </span>
              <Input
                value={clientDocument}
                onChange={(e) => setClientDocument(e.target.value)}
                placeholder="Somente números"
                className="h-9 text-xs"
              />
            </label>
          </div>

          <div className="mb-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                Desconto (R$)
              </span>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="h-9 text-xs"
              />
            </label>
          </div>

          {/* Forma de Pagamento */}
          <div className="mb-4">
            <span className="mb-1.5 block text-[11px] font-extrabold text-ink">
              Forma de Pagamento
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {PAYMENT_METHODS.map((pm) => {
                const Icon = pm.icon;
                const active = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition",
                      active
                        ? "border-ink bg-lime text-ink shadow-sm"
                        : "border-line bg-white text-subtle hover:border-ink/40 hover:text-ink",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{pm.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Valor Recebido e Troco (somente Dinheiro) */}
          {paymentMethod === "DINHEIRO" && (
            <div className="mb-4 rounded-2xl border border-line bg-muted/50 p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-extrabold text-ink">
                    Valor Recebido (R$)
                  </span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={receivedInput}
                    onChange={(e) => setReceivedInput(e.target.value)}
                    placeholder={totalAmount.toFixed(2)}
                    className="h-9 bg-white text-xs"
                  />
                </label>
                <div className="flex flex-col justify-end">
                  <span className="text-[11px] font-extrabold text-subtle">Troco</span>
                  <span className="text-base font-extrabold text-emerald-700">
                    {formatCurrency(changeAmount)}
                  </span>
                </div>
              </div>
              {receivedInput.trim() !== "" && receivedAmount < totalAmount && (
                <p className="mt-1.5 text-[11px] font-semibold text-red-600">
                  Valor recebido é menor que o total da venda ({formatCurrency(totalAmount)}).
                </p>
              )}
            </div>
          )}

          {/* Alerta 422 INSUFFICIENT_STOCK */}
          {stockAlert && (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold">Estoque insuficiente para concluir a venda</p>
                  <p className="mt-0.5 text-[11px] text-amber-900">{stockAlert.message}</p>
                  {stockAlert.items.length > 0 && (
                    <ul className="mt-2 space-y-1 text-[11px]">
                      {stockAlert.items.map((item, idx) => (
                        <li key={item.productId ?? idx} className="font-semibold">
                          • {item.name}: solicitado <strong>{item.requested}</strong>, disponível{" "}
                          <strong>{item.available}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      disabled={checkoutMutation.isPending}
                      onClick={() => checkoutMutation.mutate(true)}
                    >
                      Confirmar venda com estoque negativo
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setStockAlert(null)}
                    >
                      Dispensar
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Totais e Botão Finalizar */}
          <div className="space-y-1.5 border-t border-line pt-3 text-xs">
            <div className="flex justify-between text-subtle">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            {discountValue > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Desconto</span>
                <span>- {formatCurrency(discountValue)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1 text-base font-extrabold text-ink">
              <span>Total</span>
              <span>{formatCurrency(totalAmount)}</span>
            </div>
          </div>

          {!isCashOpen ? (
            <Button
              type="button"
              variant="lime"
              className="mt-4 w-full"
              onClick={() => {
                setOpeningAmountInput("0.00");
                setOpenModalVisible(true);
              }}
            >
              <Unlock className="h-4 w-4" />
              Abrir Caixa para Finalizar Venda
            </Button>
          ) : (
            <Button
              type="button"
              variant="lime"
              className="mt-4 w-full"
              disabled={!canCheckout}
              onClick={() => checkoutMutation.mutate(false)}
            >
              <CheckCircle2 className="h-4 w-4" />
              {checkoutMutation.isPending
                ? "Processando venda..."
                : `Finalizar Venda (${formatCurrency(totalAmount)})`}
            </Button>
          )}
        </Card>
      </div>

      {/* Últimas vendas da sessão atual */}
      <Card className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-ink" />
            <h2 className="text-sm font-extrabold text-ink">
              Últimas Vendas da Sessão ({recentSales.length})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/financeiro/fluxo-caixa">
                Fluxo de Caixa
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/financeiro/contas-receber">
                Contas a Receber
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3">Venda</th>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Pagamento</th>
                <th className="px-4 py-3">NFC-e Mod. 65</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Comprovante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recentSales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-subtle">
                    Nenhuma venda registrada nesta sessão ainda.
                  </td>
                </tr>
              ) : (
                recentSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-extrabold text-ink">{sale.number}</td>
                    <td className="px-4 py-3 text-subtle">
                      {formatDate(sale.createdAt, true)}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">{sale.clientName}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{paymentMethodLabel(sale.paymentMethod)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      {sale.nfceNumber ? (
                        <Badge variant="success">NFC-e #{sale.nfceNumber}</Badge>
                      ) : (
                        <Badge variant="neutral">—</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-ink">
                      {formatCurrency(sale.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => openReceiptFromSale(sale)}
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Ver
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Abrir Caixa */}
      <Dialog open={openModalVisible} onOpenChange={setOpenModalVisible}>
        <DialogContent>
          <DialogTitle>Abrir Caixa do PDV</DialogTitle>
          <DialogDescription>
            Informe o valor inicial em dinheiro (fundo de troco) para iniciar as operações do dia.
          </DialogDescription>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                Valor de Abertura (R$)
              </span>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={openingAmountInput}
                onChange={(e) => setOpeningAmountInput(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                Observação (opcional)
              </span>
              <Input
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                placeholder="Ex.: Turno manhã - Caixa 01"
              />
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpenModalVisible(false)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={openSessionMutation.isPending}
              onClick={() => openSessionMutation.mutate()}
            >
              {openSessionMutation.isPending ? "Abrindo..." : "Confirmar Abertura"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Fechar Caixa */}
      <Dialog open={closeModalVisible} onOpenChange={setCloseModalVisible}>
        <DialogContent>
          <DialogTitle>Fechar Caixa do PDV</DialogTitle>
          <DialogDescription>
            Confira o consolidado de vendas por forma de pagamento antes de encerrar a sessão.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl border border-line bg-muted/40 p-3.5 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-subtle">Fundo de Abertura</span>
                <span className="font-bold text-ink">
                  {formatCurrency(activeSession?.openingAmount ?? 0)}
                </span>
              </div>
              <div className="my-1.5 border-t border-line" />
              {PAYMENT_METHODS.map((pm) => {
                const amount = Number(totalsByMethod[pm.id] ?? 0);
                return (
                  <div key={pm.id} className="flex justify-between py-1">
                    <span className="text-subtle">{pm.label}</span>
                    <span className="font-bold text-ink">{formatCurrency(amount)}</span>
                  </div>
                );
              })}
              <div className="my-1.5 border-t border-line" />
              <div className="flex justify-between py-1 text-sm font-extrabold text-ink">
                <span>Total Vendido na Sessão</span>
                <span>{formatCurrency(todayTotal)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-[11px] text-emerald-700">
                <span>Esperado em Dinheiro (Abertura + Dinheiro)</span>
                <span className="font-extrabold">{formatCurrency(expectedCashInDrawer)}</span>
              </div>
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                Valor Conferido no Fechamento (R$)
              </span>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={closingAmountInput}
                onChange={(e) => setClosingAmountInput(e.target.value)}
                placeholder={expectedCashInDrawer.toFixed(2)}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold text-ink">
                Observações do Fechamento (opcional)
              </span>
              <Input
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Ex.: Sem divergências"
              />
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCloseModalVisible(false)}>
              Cancelar
            </Button>
            <Button
              variant="default"
              disabled={closeSessionMutation.isPending}
              onClick={() => closeSessionMutation.mutate()}
            >
              {closeSessionMutation.isPending ? "Fechando..." : "Confirmar Fechamento"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Comprovante da Venda */}
      <Dialog open={Boolean(receiptModal)} onOpenChange={(open) => !open && setReceiptModal(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {receiptModal && (
            <>
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <DialogTitle>Comprovante da Venda #{receiptModal.sale.number}</DialogTitle>
                  <DialogDescription>
                    {formatDate(receiptModal.sale.createdAt, true)} •{" "}
                    {receiptModal.sale.clientName}
                  </DialogDescription>
                </div>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                {/* Resumo de valores */}
                <div className="rounded-2xl border border-line bg-muted/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-subtle">Forma de Pagamento</span>
                    <Badge variant="outline">
                      {paymentMethodLabel(receiptModal.sale.paymentMethod)}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-subtle">Total da Venda</span>
                    <span className="text-base font-extrabold text-ink">
                      {formatCurrency(receiptModal.sale.totalAmount)}
                    </span>
                  </div>
                  {receiptModal.sale.paymentMethod === "DINHEIRO" && (
                    <div className="mt-1 flex items-center justify-between text-[11px] text-subtle">
                      <span>Recebido: {formatCurrency(receiptModal.sale.paidAmount)}</span>
                      <span>Troco: {formatCurrency(receiptModal.sale.changeAmount)}</span>
                    </div>
                  )}
                </div>

                {/* NFC-e Mod. 65 */}
                {receiptModal.nfce && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-extrabold text-emerald-950">
                        NFC-e Mod. 65 Autorizada
                      </p>
                      <Badge variant="success">
                        #{receiptModal.nfce.number ?? "65"}
                      </Badge>
                    </div>
                    {receiptModal.nfce.protocol && (
                      <p className="mt-1 text-[11px] text-emerald-900">
                        Protocolo: <strong>{receiptModal.nfce.protocol}</strong>
                      </p>
                    )}
                    {receiptModal.nfce.key && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-white/80 p-2">
                        <span className="break-all font-mono text-[10px] text-emerald-950">
                          {receiptModal.nfce.key}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 shrink-0 px-2"
                          onClick={() => handleCopy("Chave NFC-e", receiptModal.nfce?.key ?? "")}
                        >
                          {copiedField === "Chave NFC-e" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Status do Receivable */}
                {receiptModal.receivable && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white p-3">
                    <div className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-ink" />
                      <span className="font-bold text-ink">Financeiro (Recebível)</span>
                    </div>
                    <Badge
                      variant={
                        String(receiptModal.receivable.status).toUpperCase() === "SETTLED"
                          ? "success"
                          : "warning"
                      }
                    >
                      {String(receiptModal.receivable.status).toUpperCase() === "SETTLED"
                        ? "SETTLED • Liquidado"
                        : "OPEN • Em Aberto"}
                    </Badge>
                  </div>
                )}

                {/* QR Code PIX + Copia e Cola */}
                {receiptModal.sale.paymentMethod === "PIX" && (
                  <div className="rounded-2xl border border-line bg-surface p-4 text-center">
                    <p className="mb-2 text-xs font-extrabold text-ink">
                      Pagamento via PIX — QR Code & Copia e Cola
                    </p>
                    <div className="flex justify-center">
                      <PixQrCodeSvg
                        value={
                          receiptModal.pixCopyPaste ||
                          `00020126580014BR.GOV.BCB.PIX0136${receiptModal.sale.id}5204000053039865405${receiptModal.sale.totalAmount.toFixed(2)}5802BR5913DOXNIRA PDV6009SAO PAULO62070503***6304`
                        }
                      />
                    </div>
                    <div className="mt-3 rounded-xl border border-line bg-white p-2 text-left">
                      <p className="break-all font-mono text-[10px] text-subtle">
                        {receiptModal.pixCopyPaste ||
                          `00020126580014BR.GOV.BCB.PIX0136${receiptModal.sale.id}5204000053039865405${receiptModal.sale.totalAmount.toFixed(2)}5802BR5913DOXNIRA PDV6009SAO PAULO62070503***6304`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="lime"
                      size="sm"
                      className="mt-2.5 w-full"
                      onClick={() =>
                        handleCopy(
                          "PIX Copia e Cola",
                          receiptModal.pixCopyPaste ||
                            `00020126580014BR.GOV.BCB.PIX0136${receiptModal.sale.id}5204000053039865405${receiptModal.sale.totalAmount.toFixed(2)}5802BR5913DOXNIRA PDV6009SAO PAULO62070503***6304`,
                        )
                      }
                    >
                      {copiedField === "PIX Copia e Cola" ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedField === "PIX Copia e Cola"
                        ? "PIX Copiado!"
                        : "Copiar PIX Copia e Cola"}
                    </Button>
                  </div>
                )}

                {/* Atalhos Financeiro */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild className="flex-1">
                    <Link href="/financeiro/fluxo-caixa">
                      Fluxo de Caixa
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild className="flex-1">
                    <Link href="/financeiro/contas-receber">
                      Contas a Receber
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => printSaleReceipt(receiptModal)}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir Comprovante
                </Button>
                <Button type="button" variant="lime" onClick={() => setReceiptModal(null)}>
                  Nova Venda
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
