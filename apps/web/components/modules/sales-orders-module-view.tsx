"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Barcode,
  ClipboardList,
  FileOutput,
  LayoutDashboard,
  RefreshCw,
  Search,
  ShoppingCart,
  Truck,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getCompanyId } from "@/lib/api";
import { listClients } from "@/lib/services/cliente-service";
import { getFiscalAiOverview } from "@/lib/services/fiscal/fiscal-ai-overview-service";
import { searchDocuments } from "@/lib/services/fiscal-service";
import { listBoletos } from "@/lib/services/nfe-boleto-service";
import type { DocumentFilters } from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";

type SalesOrdersMode = "sales" | "commerce" | "orders" | "purchases";

const MODE_COPY: Record<SalesOrdersMode, { eyebrow: string; title: string; description: string }> = {
  sales: {
    eyebrow: "Operação Comercial",
    title: "Vendas & Faturamento",
    description: "Acompanhe notas de saída, cobranças geradas por boleto, ticket médio e clientes ativos.",
  },
  commerce: {
    eyebrow: "Commerce",
    title: "Dashboard Commerce",
    description: "Resumo comercial integrado com documentos fiscais, boletos, clientes e canais de venda.",
  },
  orders: {
    eyebrow: "Commerce · Pedidos",
    title: "Pedidos & Faturamento",
    description: "Pedidos faturados em NF-e/NFC-e e cobranças vinculadas com emissão rápida.",
  },
  purchases: {
    eyebrow: "Operação · Compras",
    title: "Compras & Notas de Entrada",
    description: "Documentos fiscais de entrada, fornecedores e importação de XML para reposição de estoque.",
  },
};

function emptyFilters(operationDirection: string): DocumentFilters {
  return {
    query: "",
    documentType: "",
    operationDirection,
    source: "",
    hasLinkedCte: "",
    status: "",
    xmlType: "",
    manifestation: "",
    startDate: "",
    endDate: "",
    minAmount: "",
    maxAmount: "",
    uf: "",
    onlyNewSuppliers: false,
  };
}

export function SalesOrdersModuleView({ mode }: { mode: SalesOrdersMode }) {
  const companyId = getCompanyId();
  const isPurchases = mode === "purchases";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "AUTHORIZED" | "CANCELLED">("ALL");

  const docsQuery = useQuery({
    queryKey: ["module-docs", companyId, isPurchases ? "INBOUND" : "OUTBOUND"],
    queryFn: () =>
      searchDocuments({
        page: 1,
        pageSize: 30,
        filters: emptyFilters(isPurchases ? "INBOUND" : "OUTBOUND"),
      }),
    enabled: Boolean(companyId),
    retry: false,
  });

  const boletosQuery = useQuery({
    queryKey: ["module-sales-boletos", companyId],
    queryFn: () => listBoletos(),
    enabled: Boolean(companyId) && !isPurchases,
    retry: false,
  });

  const clientsQuery = useQuery({
    queryKey: ["module-sales-clients", companyId],
    queryFn: () => listClients(),
    enabled: Boolean(companyId) && !isPurchases,
    retry: false,
  });

  const overviewQuery = useQuery({
    queryKey: ["module-sales-overview", companyId],
    queryFn: () => getFiscalAiOverview(),
    enabled: Boolean(companyId),
    retry: false,
  });

  const docs = useMemo(() => docsQuery.data?.data ?? [], [docsQuery.data]);
  const boletos = useMemo(() => boletosQuery.data?.data ?? [], [boletosQuery.data]);
  const clients = useMemo(() => clientsQuery.data ?? [], [clientsQuery.data]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((doc) => {
      if (statusFilter !== "ALL" && doc.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${doc.invoiceNumber ?? ""} ${doc.issuerName ?? ""} ${doc.recipientName ?? ""} ${doc.accessKey ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [docs, search, statusFilter]);

  const totalAmount = useMemo(
    () => docs.reduce((sum, doc) => sum + Number(doc.totalAmount ?? 0), 0),
    [docs],
  );
  const averageTicket = docs.length > 0 ? totalAmount / docs.length : 0;
  const copy = MODE_COPY[mode];
  const HeaderIcon =
    mode === "purchases"
      ? Truck
      : mode === "commerce"
        ? LayoutDashboard
        : mode === "orders"
          ? ClipboardList
          : ShoppingCart;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        icon={HeaderIcon}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                docsQuery.refetch();
                boletosQuery.refetch();
                clientsQuery.refetch();
                overviewQuery.refetch();
                notify({ title: "Dados atualizados" });
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
            {isPurchases ? (
              <>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/fornecedores">Fornecedores</Link>
                </Button>
                <Button variant="lime" size="sm" asChild>
                  <Link href="/documents/incoming">Importar NF-e Entrada</Link>
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/clients">
                    <UserPlus className="h-3.5 w-3.5" />
                    Novo Cliente
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/boletos">
                    <Barcode className="h-3.5 w-3.5" />
                    Emitir Boleto
                  </Link>
                </Button>
                <Button variant="lime" size="sm" asChild>
                  <Link href="/emitir-nota">
                    <FileOutput className="h-3.5 w-3.5" />
                    Emitir NF-e / NFC-e
                  </Link>
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">
            {isPurchases ? "Total em Compras" : "Total Faturado"}
          </p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">{formatCurrency(totalAmount)}</p>
          <p className="mt-1 text-xs text-subtle">{docs.length} documento(s) listado(s)</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Ticket Médio</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">
            {formatCurrency(
              overviewQuery.data?.intelligence?.commerce?.averageTicket || averageTicket,
            )}
          </p>
          <p className="mt-1 text-xs text-subtle">Média por operação</p>
        </Card>
        {isPurchases ? (
          <>
            <Card className="p-4">
              <p className="text-[11px] font-bold text-subtle">Fornecedores Distintos</p>
              <p className="mt-1.5 text-2xl font-extrabold text-ink">
                {new Set(docs.map((d) => d.issuerCnpj || d.issuerName).filter(Boolean)).size}
              </p>
              <p className="mt-1 text-xs text-subtle">Emitentes das notas de entrada</p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-bold text-subtle">Ações de Estoque</p>
              <p className="mt-1.5 text-sm font-extrabold text-ink">Entrada sincronizada</p>
              <Link href="/stock" className="mt-1 inline-block text-xs font-bold text-blue-600 hover:underline">
                Ver posição de estoque →
              </Link>
            </Card>
          </>
        ) : (
          <>
            <Card className="p-4">
              <p className="text-[11px] font-bold text-subtle">Boletos Emitidos</p>
              <p className="mt-1.5 text-2xl font-extrabold text-ink">{boletos.length}</p>
              <p className="mt-1 text-xs text-subtle">
                A receber: {formatCurrency(boletosQuery.data?.summary?.toReceiveAmount ?? 0)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-bold text-subtle">Clientes Cadastrados</p>
              <p className="mt-1.5 text-2xl font-extrabold text-ink">{clients.length}</p>
              <Link href="/clients" className="mt-1 inline-block text-xs font-bold text-blue-600 hover:underline">
                Gerenciar clientes →
              </Link>
            </Card>
          </>
        )}
      </div>

      {mode === "commerce" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Produtos Marketplace", "/commerce/products", "Catálogo, NCM e estoque"],
            ["Formação de Preços", "/commerce/pricing", "Simulador de margem e comissão"],
            ["Análise de Margens", "/commerce/margins", "Lucro unitário por SKU"],
            ["Marketplaces", "/marketplaces/accounts", "Canais conectados e webhooks"],
          ].map(([label, href, desc]) => (
            <Link key={href} href={href} className="block">
              <Card className="group p-4 transition hover:-translate-y-0.5 hover:border-ink/25">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-ink">{label}</p>
                  <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5" />
                </div>
                <p className="mt-1 text-[11px] text-subtle">{desc}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por número da nota, cliente/fornecedor ou chave..."
              className="pl-9"
            />
          </div>
          <div className="flex gap-1.5">
            {(
              [
                ["ALL", "Todos"],
                ["AUTHORIZED", "Autorizadas"],
                ["CANCELLED", "Canceladas"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={statusFilter === key ? "default" : "outline"}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        {docsQuery.isLoading ? (
          <div className="p-8 text-center text-xs text-subtle">Carregando operações fiscais...</div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-ink">
              {isPurchases
                ? "Nenhuma nota de entrada encontrada."
                : "Nenhuma venda ou pedido faturado encontrado."}
            </p>
            <p className="mt-1 text-xs text-subtle">
              {isPurchases
                ? "Importe XMLs de fornecedores ou sincronize via SEFAZ DFe."
                : "Emita sua primeira NF-e/NFC-e ou gere um boleto de cobrança."}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {isPurchases ? (
                <Button variant="lime" size="sm" asChild>
                  <Link href="/documents/incoming">Importar NF-e de Entrada</Link>
                </Button>
              ) : (
                <>
                  <Button variant="lime" size="sm" asChild>
                    <Link href="/emitir-nota">Emitir NF-e</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/boletos">Emitir Boleto</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                <tr>
                  <th className="px-4 py-2.5">Número / Série</th>
                  <th className="px-3 py-2.5">{isPurchases ? "Fornecedor" : "Cliente"}</th>
                  <th className="px-3 py-2.5">Emissão</th>
                  <th className="px-3 py-2.5">Valor</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="border-t border-line">
                    <td className="px-4 py-3 font-extrabold">
                      {doc.documentType} #{doc.invoiceNumber || "—"}
                      <span className="ml-1 text-[10px] font-normal text-subtle">
                        Série {doc.series || "1"}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-bold">
                      {isPurchases
                        ? doc.issuerName || "Fornecedor não informado"
                        : doc.recipientName || "Consumidor Final"}
                    </td>
                    <td className="px-3 py-3 text-subtle">
                      {doc.emissionDate ? formatDate(doc.emissionDate) : "—"}
                    </td>
                    <td className="px-3 py-3 font-extrabold">
                      {formatCurrency(Number(doc.totalAmount ?? 0))}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          doc.isCancelled || doc.status === "CANCELLED"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {doc.isCancelled || doc.status === "CANCELLED" ? "Cancelada" : "Autorizada"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                      >
                        Detalhes <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
