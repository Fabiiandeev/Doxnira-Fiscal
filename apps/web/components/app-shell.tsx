"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BarChart2,
  Barcode,
  Bell,
  BookOpen,
  Brain,
  Building2,
  Calculator,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Factory,
  FileBarChart,
  FileClock,
  FileKey2,
  FileOutput,
  FileText,
  FolderSync,
  Handshake,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  Menu,
  Package,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShoppingCart,
  Target,
  Truck,
  Route,
  Users,
  Webhook,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { useAuth } from "@/components/providers/auth-provider";
import { usePermissionsContext } from "@/components/providers/permissions-provider";
import { useCompanyContext } from "@/components/providers/company-provider";
import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBrowserLocalStorage } from "@/lib/browser-storage";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import type { AuthUser } from "@/lib/services/auth-service";
import type { Company } from "@/lib/services/company-service";
import { listAlerts, updateAlert } from "@/lib/services/alert-service";
import { getSyncReadiness, requestSync } from "@/lib/services/sync-service";
import { cn, maskCnpj } from "@/lib/utils";

type LucideIcon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  permission?: string;
};

type NavGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    id: "inteligencia",
    label: "Inteligência",
    icon: Brain,
    items: [
      { label: "Fiscal Intelligence", href: "/fiscal-intelligence", icon: Brain },
      { label: "Commerce Intelligence", href: "/commerce-intelligence", icon: BarChart2 },
      { label: "Doxnira Insights", href: "/doxnira-insights", icon: Zap },
      { label: "Centro de Decisão", href: "/decision-center", icon: Target },
      { label: "Benchmark", href: "/benchmark", icon: FileBarChart },
    ],
  },
  {
    id: "fiscal-ai",
    label: "FiscalAI",
    icon: Brain,
    items: [
      { label: "Fiscal Autopilot", href: "/fiscal-autopilot", icon: Zap },
      { label: "Chat Fiscal", href: "/fiscal-ai", icon: Brain },
      { label: "Radar Fiscal", href: "/fiscal-radar", icon: Activity },
      { label: "Score Fiscal", href: "/fiscal-score", icon: Target },
      { label: "Regras Fiscais", href: "/fiscal-rules", icon: Shield },
    ],
  },
  {
    id: "cadastros",
    label: "Cadastros",
    icon: Users,
    items: [
      { label: "Empresas", href: "/companies", icon: Building2 },
      { label: "Clientes", href: "/customers", icon: Users },
      { label: "Produtos", href: "/products", icon: Package },
      { label: "Serviços", href: "/services", icon: ClipboardCheck },
      { label: "Fornecedores", href: "/fornecedores", icon: Package },
      { label: "Transportadoras", href: "/transportadoras", icon: Truck },
    ],
  },
  {
    id: "fiscal-operacional",
    label: "Fiscal",
    icon: FileText,
    items: [
      { label: "Emitir NF-e", href: "/emitir-nota", icon: FileOutput },
      { label: "Boletos", href: "/boletos", icon: Barcode },
      { label: "NF-e Entrada", href: "/documents/incoming", icon: Truck },
      { label: "NFC-e", href: "/nfce", icon: CreditCard },
      { label: "NFS-e", href: "/nfse-national", icon: BookOpen },
      { label: "CT-e", href: "/cte", icon: Truck },
      { label: "MDF-e", href: "/mdfe", icon: Route, permission: "mdfe:read" },
      { label: "XML Fiscal", href: "/xml-center", icon: FileBarChart },
      { label: "Rejeições", href: "/rejections", icon: AlertTriangle },
      { label: "SPED", href: "/sped", icon: FileBarChart },
      { label: "SINTEGRA", href: "/sintegra", icon: FileKey2 },
      { label: "Fechamento Fiscal", href: "/monthly-closing", icon: FileClock },
      { label: "Previsão de Impostos", href: "/tax-forecast", icon: CircleDollarSign },
      { label: "Guias", href: "/guides", icon: FileOutput },
    ],
  },
  {
    id: "commerce",
    label: "Commerce",
    icon: ShoppingCart,
    items: [
      { label: "Dashboard Commerce", href: "/commerce", icon: LayoutDashboard },
      { label: "Produtos Marketplace", href: "/commerce/products", icon: Package },
      { label: "Anúncios", href: "/commerce/listings", icon: Send },
      { label: "Pedidos", href: "/commerce/orders", icon: ClipboardList },
      { label: "Preços", href: "/commerce/pricing", icon: Calculator },
      { label: "Margens", href: "/commerce/margins", icon: CircleDollarSign },
      { label: "Concorrência", href: "/commerce/competition", icon: Target },
      { label: "Oportunidades", href: "/commerce/opportunities", icon: Zap },
    ],
  },
  {
    id: "marketplaces",
    label: "Marketplaces",
    icon: FolderSync,
    items: [
      { label: "Canais Fábrica (5 Canais)", href: "/marketplaces", icon: Layers },
      { label: "Pedidos Marketplace", href: "/marketplaces/pedidos", icon: ClipboardList },
      { label: "NF-e em Lote", href: "/marketplaces/nota-lote", icon: FileOutput },
      { label: "Devoluções", href: "/marketplaces/devolucoes", icon: RefreshCw },
      { label: "Mercado Livre", href: "/marketplaces/mercado-livre", icon: Package },
      { label: "Shopee", href: "/marketplaces/shopee", icon: ShoppingCart },
      { label: "Amazon", href: "/marketplaces/amazon", icon: Package },
      { label: "Magalu", href: "/marketplaces/magalu", icon: ShoppingCart },
      { label: "Shein", href: "/marketplaces/shein", icon: ShoppingCart },
      { label: "TikTok Shop", href: "/marketplaces/tiktok-shop", icon: Zap },
      { label: "Contas Conectadas", href: "/marketplaces/accounts", icon: Handshake },
      { label: "Sincronizações", href: "/marketplaces/sync", icon: RefreshCw },
      { label: "Webhooks", href: "/marketplaces/webhooks", icon: Webhook },
    ],
  },
  {
    id: "vendas-fabrica",
    label: "Vendas & Catálogo",
    icon: Handshake,
    items: [
      { label: "Representantes", href: "/vendas/representantes", icon: Users },
      { label: "Catálogo Digital", href: "/vendas/catalogo", icon: BookOpen },
      { label: "Pedidos Representante", href: "/vendas/pedidos-representante", icon: ClipboardList },
    ],
  },
  {
    id: "fabrica-calcado",
    label: "Fábrica de Calçado",
    icon: Factory,
    items: [
      { label: "Dashboard Fábrica", href: "/fabrica/dashboard", icon: LayoutDashboard },
      { label: "Modelos & Ficha", href: "/fabrica/modelos", icon: Layers },
      { label: "BOM por Grade", href: "/fabrica/bom", icon: ClipboardList },
      { label: "PCP (Mapa)", href: "/fabrica/pcp", icon: CalendarDays },
      { label: "Ordens / Talões", href: "/fabrica/ordens", icon: FileText },
      { label: "Bancas de Pesponto", href: "/fabrica/bancas", icon: Handshake },
      { label: "Remessas Banca", href: "/fabrica/banca/remessas", icon: Truck },
      { label: "Saldo nas Bancas", href: "/fabrica/banca/saldo", icon: CircleDollarSign },
      { label: "Apontamento (QR)", href: "/fabrica/apontamento", icon: QrCode },
      { label: "Qualidade (AQL)", href: "/fabrica/qualidade", icon: ClipboardCheck },
      { label: "Custeio Real", href: "/fabrica/custeio", icon: Calculator },
      { label: "Estoque por Par", href: "/fabrica/estoque", icon: Package },
    ],
  },
  {
    id: "operacao",
    label: "Operação",
    icon: Package,
    items: [
      { label: "Estoque", href: "/stock", icon: Package },
      { label: "Compras", href: "/purchases", icon: ClipboardList },
      { label: "Vendas", href: "/sales", icon: ShoppingCart },
      { label: "PDV (Frente de Caixa)", href: "/pdv", icon: CreditCard },
      { label: "Financeiro", href: "/finance", icon: CreditCard },
      { label: "Boletos", href: "/boletos", icon: Barcode },
      { label: "Contas a Receber", href: "/financeiro/contas-receber", icon: CircleDollarSign },
      { label: "Contas a Pagar", href: "/financeiro/contas-pagar", icon: CreditCard },
      { label: "Fluxo de Caixa", href: "/financeiro/fluxo-caixa", icon: Activity },
      { label: "DRE", href: "/financeiro/dre", icon: BarChart2 },
      { label: "Automação", href: "/automation", icon: Zap },
    ],
  },
  {
    id: "contabilidade",
    label: "Contabilidade",
    icon: BarChart2,
    items: [
      { label: "Portal do Contador", href: "/portal-contador", icon: Building2 },
      { label: "Meu Contador", href: "/accountant/my-accountant", icon: Handshake },
      { label: "Dashboard Contador", href: "/accountant", icon: BarChart2 },
      { label: "Documentos Fiscais", href: "/accountant/documents", icon: FileText },
      { label: "Ranking de Risco", href: "/accountant/risk-ranking", icon: Shield },
      { label: "Fila Fiscal", href: "/accountant/work-queue", icon: ListChecks },
      { label: "Solicitações", href: "/accountant/requests", icon: Inbox },
      { label: "Relatório de Valor", href: "/accountant/value-report", icon: FileBarChart },
    ],
  },
  {
    id: "configuracoes",
    label: "Configurações",
    icon: Settings,
    items: [
      { label: "Empresa", href: "/companies", icon: Building2 },
      { label: "Fiscal", href: "/settings/fiscal", icon: FileText },
      { label: "Certificado", href: "/certificate", icon: FileKey2 },
      { label: "Integrações", href: "/settings/integrations", icon: FolderSync },
      { label: "Usuários", href: "/users", icon: Users },
      { label: "Planos e assinatura", href: "/settings/subscription", icon: CreditCard },
    ],
  },
];

const SINGLE_ITEM_GROUPS = new Set(["dashboard"]);
const ALL_NAV_ITEMS = navGroups.flatMap((group) => group.items);

const OPEN_GROUP_KEY = "ns-sidebar-open-group";

export function isNavItemActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/monthly-closing") {
    return (
      pathname === "/monthly-closing" ||
      pathname === "/reports/monthly-closing" ||
      pathname === "/fechamento-fiscal" ||
      pathname.startsWith("/monthly-closing/") ||
      pathname.startsWith("/reports/monthly-closing/") ||
      pathname.startsWith("/fechamento-fiscal/")
    );
  }
  if (href === "/marketplaces") {
    return pathname === "/marketplaces";
  }
  return pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
}

export const BREADCRUMB_LABELS: Record<string, string> = {
  documents: "Documentos",
  incoming: "NF-e Entrada",
  outgoing: "NF-e Saída",
  alerts: "Alertas",
  settings: "Configurações",
  subscription: "Planos e assinatura",
  fiscal: "Fiscal",
  integrations: "Integrações",
  reports: "Relatórios",
  accounting: "Contábil",
  "monthly-closing": "Fechamento Fiscal",
  "fechamento-fiscal": "Fechamento Fiscal",
  companies: "Empresas",
  customers: "Clientes",
  clients: "Clientes",
  products: "Produtos",
  services: "Serviços",
  users: "Usuários",
  certificate: "Certificado",
  manifestations: "Manifestação",
  sync: "Sincronização",
  boletos: "Boletos",
  financeiro: "Financeiro",
  "contas-receber": "Contas a Receber",
  "contas-pagar": "Contas a Pagar",
  "fluxo-caixa": "Fluxo de Caixa",
  dre: "DRE",
  pdv: "PDV",
  amazon: "Amazon",
  magalu: "Magalu",
  shein: "Shein",
  "tiktok-shop": "TikTok Shop",
  "portal-contador": "Portal do Contador",
  dashboard: "Dashboard",
  empresas: "Empresas",
  fabrica: "Fábrica de Calçado",
  modelos: "Modelos & Ficha",
  ficha: "Ficha Técnica",
  bom: "BOM por Grade",
  pcp: "PCP (Mapa)",
  ordens: "Ordens / Talões",
  bancas: "Bancas de Pesponto",
  banca: "Banca de Pesponto",
  remessas: "Remessas Banca",
  saldo: "Saldo nas Bancas",
  apontamento: "Apontamento (QR)",
  qualidade: "Qualidade (AQL)",
  custeio: "Custeio Real",
  estoque: "Estoque por Par",
  modelo: "Comparação por Modelo",
  vendas: "Vendas & Catálogo",
  representantes: "Representantes",
  catalogo: "Catálogo Digital",
  "pedidos-representante": "Pedidos Representante",
  marketplaces: "Marketplaces",
  pedidos: "Pedidos",
  "nota-lote": "NF-e em Lote",
  devolucoes: "Devoluções",
  novo: "Novo",
  edit: "Editar",
  new: "Novo",
};

export function resolveBreadcrumbLabel(segment: string, href?: string): string {
  const item = href ? ALL_NAV_ITEMS.find((navItem) => navItem.href === href) : undefined;
  return item?.label ?? BREADCRUMB_LABELS[segment] ?? formatSegment(segment);
}

function SidebarContent({
  onNavigate,
  documentCount,
  alertCount,
}: {
  onNavigate?: () => void;
  documentCount?: number;
  alertCount?: number;
}) {
  const pathname = usePathname();
  const { hasPermission } = usePermissionsContext();
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = getBrowserLocalStorage()?.getItem(OPEN_GROUP_KEY);
    if (stored) {
      try { setOpenGroup(JSON.parse(stored)); } catch { /* ignore */ }
    }
  }, []);

  useEffect(() => {
    getBrowserLocalStorage()?.setItem(OPEN_GROUP_KEY, JSON.stringify(openGroup));
  }, [openGroup]);

  const toggleGroup = useCallback((groupId: string) => {
    setOpenGroup((prev) => (prev === groupId ? null : groupId));
  }, []);

  useEffect(() => {
    for (const group of navGroups) {
      if (SINGLE_ITEM_GROUPS.has(group.id)) continue;
      for (const item of group.items) {
        if (isNavItemActive(pathname, item.href)) {
          setOpenGroup((prev) => (prev === group.id ? prev : group.id));
          return;
        }
      }
    }
  }, [pathname]);

  return (
    <>
      <div className="px-5 pb-6 pt-6">
        <BrandMark />
      </div>
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => !item.permission || hasPermission(item.permission));
          if (!visibleItems.length) return null;
          const isSingle = SINGLE_ITEM_GROUPS.has(group.id);
          const isOpen = openGroup === group.id;
          const GroupIcon = group.icon;

          if (isSingle) {
            const item = group.items[0];
            const badge =
              item.href === "/documents"
                ? documentCount
                : item.href === "/alerts"
                  ? alertCount
                  : item.badge;
            const isActive = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={group.id}
                href={item.href}
                onClick={(event) => {
                  (event.currentTarget as HTMLAnchorElement).blur();
                  onNavigate?.();
                }}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-xl px-3 text-[12px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20",
                  isActive
                    ? "bg-lime text-ink shadow-sm"
                    : "text-subtle hover:bg-surface hover:text-ink",
                )}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.4 : 2} />
                <span className="flex-1">{item.label}</span>
                {badge !== undefined && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px]",
                      isActive ? "bg-ink text-white" : "bg-surface text-subtle",
                    )}
                  >
                    {badge}
                  </span>
                )}
              </Link>
            );
          }

          const hasActiveChild = visibleItems.some((item) => isNavItemActive(pathname, item.href));

          return (
            <div key={group.id} className="mt-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className={cn(
                  "flex h-10 w-full items-center gap-3 rounded-xl px-3 text-[12px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20",
                  hasActiveChild
                    ? "text-ink"
                    : "text-subtle hover:bg-surface hover:text-ink",
                )}
              >
                <GroupIcon className="h-[18px] w-[18px]" strokeWidth={hasActiveChild ? 2.4 : 2} />
                <span className="flex-1 text-left">{group.label}</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200",
                    isOpen && "rotate-180",
                  )}
                />
              </button>
              <div
                className={cn(
                  "overflow-hidden transition-[max-height,opacity] duration-200 ease-in-out",
                  isOpen ? "max-h-[600px] opacity-100" : "pointer-events-none max-h-0 opacity-0",
                )}
              >
                <div className="space-y-0.5 pb-1 pl-4">
                  {visibleItems.map((item, index) => {
                    const badge =
                      item.href === "/documents"
                        ? documentCount
                        : item.href === "/alerts"
                          ? alertCount
                          : item.badge;
                    const isActive = isNavItemActive(pathname, item.href);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={`${group.id}-${item.href}-${index}`}
                        href={item.href}
                        onClick={(event) => {
                          (event.currentTarget as HTMLAnchorElement).blur();
                          onNavigate?.();
                        }}
                        className={cn(
                          "flex h-9 items-center gap-2.5 rounded-lg px-3 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20",
                          isActive
                            ? "bg-lime text-ink shadow-sm"
                            : "text-subtle hover:bg-surface hover:text-ink",
                        )}
                      >
                        <Icon className="h-[14px] w-[14px]" strokeWidth={isActive ? 2.4 : 2} />
                        <span className="flex-1">{item.label}</span>
                        {badge !== undefined && (
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[9px]",
                              isActive ? "bg-ink text-white" : "bg-surface text-subtle",
                            )}
                          >
                            {badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="mx-4 mb-3">
        <button type="button" onClick={() => notify({ title: "Menu compacto", description: "Aplicado automaticamente em telas menores." })} className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[10px] font-bold text-subtle">
          <ChevronLeft className="h-3.5 w-3.5" />Recolher menu
        </button>
      </div>
      <div className="m-4 mt-0 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-ink text-white"><Zap className="h-4 w-4" /></div>
          <div><p className="text-[10px] font-extrabold">Contabilidade NS Fiscal</p><p className="mt-1 text-[9px] text-subtle">Portal contábil ativo</p></div>
        </div>
      </div>
    </>
  );
}

function Topbar({
  onOpenMenu,
  companies,
  activeCompany,
  onCompanyChange,
  alertCount,
  user,
  onLogout,
}: {
  onOpenMenu: () => void;
  companies: Company[];
  activeCompany?: Company;
  onCompanyChange: (id: string) => void;
  alertCount: number;
  user: AuthUser | null;
  onLogout: () => Promise<void>;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const readiness = useQuery({
    queryKey: ["sync-readiness", activeCompany?.id],
    queryFn: () => getSyncReadiness(activeCompany?.id ?? ""),
    enabled: Boolean(activeCompany?.id),
  });
  const sync = useMutation({
    mutationFn: () => requestSync(activeCompany?.id ?? ""),
    onSuccess: (result) => {
      notify({ title: result.message, description: "Acompanhe o processamento na tela de sincronização." });
      queryClient.invalidateQueries({ queryKey: ["sync"] });
      router.push("/sync");
    },
    onError: (error) => {
      notify({ title: "Sincronização não iniciada", description: error.message, tone: "error" });
    },
  });

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (debouncedSearch.length >= 3) {
      router.replace(`/documents?q=${encodeURIComponent(debouncedSearch)}`);
    }
  }, [debouncedSearch, router]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    if (search.trim()) router.push(`/documents?q=${encodeURIComponent(search.trim())}`);
  }

  function startSync() {
    if (!readiness.data?.certificate.exists) {
      notify({
        title: "Certificado necessário",
        description: "Cadastre um certificado A1 para iniciar a sincronização.",
        tone: "error",
      });
      router.push("/certificate");
      return;
    }
    sync.mutate();
  }

  async function handleLogout() {
    await onLogout();
    queryClient.clear();
    router.replace("/login");
  }

  return (
    <header className="flex min-h-[82px] items-center gap-3 border-b border-line bg-white px-4 md:px-6">
      <button
        onClick={onOpenMenu}
        className="grid h-11 w-11 place-items-center rounded-xl bg-white text-ink lg:hidden"
        aria-label="Abrir menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden min-w-[205px] 2xl:block">
        <p className="text-base font-extrabold">Olá, {user?.name.split(" ")[0] || "Contador"}!</p>
        <p className="mt-1 text-[10px] text-subtle">Bem-vindo ao portal da contabilidade.</p>
      </div>

      <form onSubmit={submitSearch} className="relative hidden min-w-0 max-w-xl flex-1 md:block">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <Input
          ref={searchRef}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-11 rounded-xl border border-line bg-white pl-11 pr-20 shadow-none"
          placeholder="Buscar empresa, CNPJ, chave, NF-e, cliente..."
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg bg-muted px-2 py-1 text-[10px] font-bold text-subtle">
          ⌘ K
        </span>
      </form>

      <div className="ml-auto flex items-center gap-2">
        <div className="relative hidden h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 lg:flex">
          <CalendarDays className="h-4 w-4 text-subtle" />
          <span className="text-[10px] font-extrabold capitalize">{new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date())}</span>
          <ChevronDown className="h-3.5 w-3.5 text-subtle" />
        </div>
        <Button
          variant="lime"
          className="hidden h-11 rounded-xl xl:flex"
          onClick={startSync}
          disabled={sync.isPending}
        >
          <RefreshCw className={`h-4 w-4 ${sync.isPending ? "animate-spin" : ""}`} />
          {sync.isPending ? "Iniciando..." : "Sincronizar todas"}
        </Button>
        <div className="relative hidden h-11 items-center gap-3 rounded-xl border border-line bg-surface px-3 text-left md:flex">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-pastel-purple text-indigo-700">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="hidden xl:block">
            <p className="max-w-36 truncate text-[11px] font-extrabold">
              {activeCompany?.tradeName || activeCompany?.legalName || "Empresa"}
            </p>
            <p className="text-[9px] font-semibold text-subtle">
              {activeCompany ? maskCnpj(activeCompany.cnpj) : "Carregando..."}
            </p>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-subtle" />
          <select
            value={activeCompany?.id || ""}
            onChange={(event) => onCompanyChange(event.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Selecionar empresa"
          >
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.tradeName || company.legalName}
              </option>
            ))}
          </select>
        </div>
        <Link
          href="/alerts"
          className="relative grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface text-subtle hover:text-ink"
          aria-label="Notificações"
        >
          <Bell className="h-[18px] w-[18px]" />
          {alertCount > 0 && (
            <span className="absolute right-2 top-1.5 grid min-h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[8px] font-extrabold text-white">
              {alertCount}
            </span>
          )}
        </Link>
        <div className="relative">
        <button
          onClick={() => setProfileOpen((value) => !value)}
          className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-1.5 pr-3 text-ink"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-lime text-xs font-extrabold text-ink">
            {user?.name.slice(0, 2).toUpperCase() || "FN"}
          </span>
          <span className="hidden text-left 2xl:block"><span className="block text-[10px] font-extrabold">{user?.name || "Fabian"}</span><span className="block text-[8px] font-semibold text-subtle">{user?.role || "Contador"}</span></span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-subtle 2xl:block" />
        </button>
          {profileOpen && (
            <div className="absolute right-0 top-14 z-40 w-56 rounded-2xl border border-line bg-surface p-2 shadow-card">
              <Link href="/settings" className="block rounded-xl px-3 py-2.5 text-[11px] font-bold hover:bg-muted">
                Preferências
              </Link>
              <button onClick={handleLogout} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-bold text-red-600 hover:bg-red-50">
                Sair da conta
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function formatSegment(segment: string) {
  return decodeURIComponent(segment)
    .replace(/-/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Breadcrumbs() {
  const pathname = usePathname() ?? "/";
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) return null;

  const isDashboardRoot = segments.length === 1 && segments[0] === "dashboard";

  return (
    <div className="border-b border-line bg-white px-4 py-3 md:px-5">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
        {isDashboardRoot ? (
          <span className="text-ink">Dashboard</span>
        ) : (
          <Link href="/dashboard" className="text-subtle hover:text-ink">
            Dashboard
          </Link>
        )}
        {!isDashboardRoot &&
          segments.map((segment, index) => {
            const href = `/${segments.slice(0, index + 1).join("/")}`;
            const label = resolveBreadcrumbLabel(segment, href);
            const isLast = index === segments.length - 1;

            return (
              <span key={href} className="flex items-center gap-2">
                <span className="text-subtle">/</span>
                {isLast ? (
                  <span className="text-ink">{label}</span>
                ) : (
                  <Link href={href} className="text-subtle hover:text-ink">
                    {label}
                  </Link>
                )}
              </span>
            );
          })}
      </nav>
    </div>
  );
}

function BoletoLiquidationBanner({
  companyId,
  alerts,
}: {
  companyId?: string;
  alerts: Awaited<ReturnType<typeof listAlerts>>["data"];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    setDismissedIds([]);
  }, [companyId]);

  const markReadMutation = useMutation({
    mutationFn: (alertId: string) => updateAlert(companyId!, alertId, "resolve"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["boleto-liquidation-alerts", companyId] });
      queryClient.invalidateQueries({ queryKey: ["boleto-liquidation-alerts"] });
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
      queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: (error) => {
      notify({
        title: "Não foi possível marcar alerta como lido",
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    },
  });

  const openBoletoAlerts = alerts.filter(
    (alert) =>
      alert.type === "boleto_liquidado" &&
      !alert.readAt &&
      alert.status !== "resolved" &&
      !dismissedIds.includes(alert.id),
  );

  if (!companyId || openBoletoAlerts.length === 0) return null;

  const latest = openBoletoAlerts[0];
  const extraCount = openBoletoAlerts.length - 1;
  const rawTitle = latest.title?.trim() || "";
  const headline = rawTitle
    ? /^boleto liquidado!/i.test(rawTitle)
      ? rawTitle
      : `Boleto liquidado! ${rawTitle}`
    : "Boleto liquidado!";

  return (
    <div
      role="status"
      data-testid="boleto-liquidation-banner"
      className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 md:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 text-xs text-emerald-950">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-extrabold">{headline}</p>
              {extraCount > 0 && (
                <span className="inline-flex items-center rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                  + {extraCount} {extraCount === 1 ? "alerta" : "alertas"}
                </span>
              )}
            </div>
            {latest.message && (
              <p className="text-[11px] font-medium text-emerald-900">{latest.message}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="lime" onClick={() => router.push("/boletos")}>
            Ver boleto
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/boletos?tab=receivables")}
          >
            Ver conta a receber
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={markReadMutation.isPending}
            onClick={() => markReadMutation.mutate(latest.id)}
          >
            Marcar como lido
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDismissedIds((prev) => [...prev, latest.id])}
            aria-label="Fechar aviso"
          >
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, signOut, user } = useAuth();
  const {
    activeCompany,
    activeCompanyId,
    companies,
    isSuccess: isCompanyQuerySuccess,
    selectCompany,
  } = useCompanyContext();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ready, setReady] = useState(true);
  const resolvedCompanyId = activeCompanyId ?? activeCompany?.id ?? undefined;

  const openAlertsQuery = useQuery({
    queryKey: ["boleto-liquidation-alerts", resolvedCompanyId],
    queryFn: () => listAlerts(resolvedCompanyId!, "open"),
    enabled: Boolean(resolvedCompanyId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }
    setReady(true);
  }, [isAuthenticated, router]);

  useEffect(() => {
    if (
      ready &&
      !activeCompanyId &&
      isCompanyQuerySuccess &&
      companies.length === 0
    ) {
      router.replace("/onboarding");
    }
  }, [ready, activeCompanyId, isCompanyQuerySuccess, companies.length, router]);

  if (!ready) return <div className="min-h-screen animate-pulse bg-canvas" />;

  const documentCount = activeCompany?._count?.fiscalDocuments || 0;
  const openAlerts = openAlertsQuery.data?.data ?? [];
  const alertCount = openAlertsQuery.data?.pagination?.total ?? openAlerts.length;

  function changeCompany(id: string) {
    selectCompany(id);
    notify({ title: "Empresa alterada", description: "Os dados fiscais foram atualizados." });
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="mx-auto flex min-h-screen max-w-[1920px] overflow-hidden bg-surface">
        <aside className="hidden w-[220px] shrink-0 flex-col overflow-y-auto border-r border-line bg-white lg:flex">
          <SidebarContent documentCount={documentCount} alertCount={alertCount} />
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              className="absolute inset-0 bg-black/30 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu"
            />
            <aside className="relative flex h-full w-[290px] flex-col bg-muted shadow-card">
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute right-4 top-5 z-10 grid h-9 w-9 place-items-center rounded-xl bg-white"
                aria-label="Fechar menu"
              >
                <X className="h-4 w-4" />
              </button>
              <SidebarContent
                onNavigate={() => setMobileOpen(false)}
                documentCount={documentCount}
                alertCount={alertCount}
              />
            </aside>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <Topbar
            onOpenMenu={() => setMobileOpen(true)}
            companies={companies}
            activeCompany={activeCompany}
            onCompanyChange={changeCompany}
            alertCount={alertCount}
            user={user}
            onLogout={signOut}
          />
          <Breadcrumbs />
          <BoletoLiquidationBanner companyId={resolvedCompanyId} alerts={openAlerts} />
          <main className="px-4 pb-10 pt-4 md:px-5">{children}</main>
        </div>
      </div>
    </div>
  );
}
