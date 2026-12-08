"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Barcode,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  CreditCard,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCompanyId } from "@/lib/api";
import { getFiscalAiOverview } from "@/lib/services/fiscal/fiscal-ai-overview-service";
import {
  listBoletos,
  listReceivables,
  type BoletoStatus,
} from "@/lib/services/nfe-boleto-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const ALL_BOLETO_STATUSES: Array<{ key: BoletoStatus; label: string; tone: string }> = [
  { key: "AGUARDANDO_EMISSAO", label: "Aguardando emissão", tone: "bg-slate-100 text-slate-700" },
  { key: "EMITIDO", label: "Emitido", tone: "bg-sky-50 text-sky-700" },
  { key: "ENVIADO", label: "Enviado", tone: "bg-indigo-50 text-indigo-700" },
  { key: "VISUALIZADO", label: "Visualizado", tone: "bg-violet-50 text-violet-700" },
  { key: "VENCIDO", label: "Vencido", tone: "bg-red-50 text-red-700" },
  { key: "PAGO", label: "Pago", tone: "bg-teal-50 text-teal-700" },
  { key: "LIQUIDADO", label: "Liquidado", tone: "bg-emerald-50 text-emerald-700" },
  { key: "CANCELADO", label: "Cancelado", tone: "bg-zinc-100 text-zinc-600" },
  { key: "FALHA_NA_EMISSAO", label: "Falha na emissão", tone: "bg-rose-50 text-rose-700" },
];

type BankStatementEntry = {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "CREDIT" | "DEBIT";
  matchedReceivableId?: string;
  reconciled: boolean;
};

function parseStatementText(fileName: string, content: string): BankStatementEntry[] {
  const entries: BankStatementEntry[] = [];
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".ofx") || content.includes("<STMTTRN>")) {
    const blocks = content.split(/<STMTTRN>/i).slice(1);
    blocks.forEach((block, index) => {
      const amountRaw = block.match(/<TRNAMT>([^\r\n<]+)/i)?.[1]?.trim() ?? "0";
      const dateRaw = block.match(/<DTPOSTED>(\d{8})/i)?.[1];
      const memo =
        block.match(/<MEMO>([^\r\n<]+)/i)?.[1]?.trim() ||
        block.match(/<NAME>([^\r\n<]+)/i)?.[1]?.trim() ||
        `Lançamento OFX #${index + 1}`;
      const amount = Number.parseFloat(amountRaw.replace(",", "."));
      if (Number.isNaN(amount)) return;
      const formattedDate = dateRaw
        ? `${dateRaw.slice(0, 4)}-${dateRaw.slice(4, 6)}-${dateRaw.slice(6, 8)}`
        : new Date().toISOString().slice(0, 10);
      entries.push({
        id: `ofx-${index}-${amount}`,
        date: formattedDate,
        description: memo,
        amount: Math.abs(amount),
        type: amount >= 0 ? "CREDIT" : "DEBIT",
        reconciled: false,
      });
    });
    return entries;
  }

  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  lines.forEach((line, index) => {
    const sep = line.includes(";") ? ";" : ",";
    const cols = line.split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
    if (cols.length < 2) return;
    if (index === 0 && /data|date|descri|valor|amount/i.test(line)) return;

    const rawAmount = cols[cols.length - 1] ?? cols[2] ?? "0";
    const normalized = rawAmount
      .replace(/R\$\s?/gi, "")
      .replace(/\.(?=\d{3}(?:[,.]|$))/g, "")
      .replace(",", ".");
    const parsedAmount = Number.parseFloat(normalized);
    if (Number.isNaN(parsedAmount)) return;

    entries.push({
      id: `csv-${index}-${parsedAmount}`,
      date: cols[0] || new Date().toISOString().slice(0, 10),
      description: cols[1] || `Lançamento CSV #${index + 1}`,
      amount: Math.abs(parsedAmount),
      type: parsedAmount >= 0 ? "CREDIT" : "DEBIT",
      reconciled: false,
    });
  });

  return entries;
}

export function FinanceModuleView() {
  const companyId = getCompanyId();
  const [activeTab, setActiveTab] = useState<
    "overview" | "receivables" | "boletos" | "dre" | "reconciliation"
  >("overview");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [statementEntries, setStatementEntries] = useState<BankStatementEntry[]>([]);
  const [statementFileName, setStatementFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const boletosQuery = useQuery({
    queryKey: ["finance-boletos", companyId],
    queryFn: () => listBoletos(),
    enabled: Boolean(companyId),
    retry: false,
  });

  const receivablesQuery = useQuery({
    queryKey: ["finance-receivables", companyId],
    queryFn: () => listReceivables(),
    enabled: Boolean(companyId),
    retry: false,
  });

  const fiscalAiQuery = useQuery({
    queryKey: ["finance-fiscal-overview", companyId],
    queryFn: () => getFiscalAiOverview(),
    enabled: Boolean(companyId),
    retry: false,
  });

  const boletos = useMemo(() => boletosQuery.data?.data ?? [], [boletosQuery.data]);
  const boletoSummary = boletosQuery.data?.summary;
  const receivables = useMemo(() => receivablesQuery.data?.data ?? [], [receivablesQuery.data]);
  const receivableSummary = receivablesQuery.data?.summary;
  const fiscalIntel = fiscalAiQuery.data?.intelligence?.fiscal;

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {};
    ALL_BOLETO_STATUSES.forEach((s) => {
      map[s.key] = 0;
    });
    boletos.forEach((b) => {
      map[b.status] = (map[b.status] ?? 0) + 1;
    });
    return map;
  }, [boletos]);

  const filteredBoletos = useMemo(() => {
    if (statusFilter === "ALL") return boletos;
    return boletos.filter((b) => b.status === statusFilter);
  }, [boletos, statusFilter]);

  const grossRevenue = fiscalIntel?.outboundTotal ?? receivableSummary?.settledAmount ?? 0;
  const purchasesCost = fiscalIntel?.inboundTotal ?? 0;
  const estimatedTaxes = fiscalIntel?.estimatedTaxes?.total ?? 0;
  const netRevenue = Math.max(0, grossRevenue - estimatedTaxes);
  const operatingResult = netRevenue - purchasesCost;

  const handleImportStatement = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseStatementText(file.name, text);

    const matched = parsed.map((entry) => {
      if (entry.type !== "CREDIT") return entry;
      const found = receivables.find(
        (rec) => Math.abs(Number(rec.amount) - entry.amount) < 0.02,
      );
      return found ? { ...entry, matchedReceivableId: found.id } : entry;
    });

    setStatementFileName(file.name);
    setStatementEntries(matched);
    notify({
      title: "Extrato importado para conciliação",
      description: `${matched.length} lançamento(s) identificado(s) em ${file.name}.`,
    });
    event.target.value = "";
  };

  const handleLoadSampleStatement = () => {
    const sample: BankStatementEntry[] = receivables.slice(0, 3).map((rec, idx) => ({
      id: `sample-${rec.id}`,
      date: rec.dueDate.slice(0, 10),
      description: `PIX/BOLETO RECEBIDO - ${rec.clientName}`,
      amount: Number(rec.amount),
      type: "CREDIT",
      matchedReceivableId: rec.id,
      reconciled: idx === 0,
    }));
    if (sample.length === 0) {
      sample.push({
        id: "sample-demo-1",
        date: new Date().toISOString().slice(0, 10),
        description: "CRÉDITO LIQUIDAÇÃO COBRANÇA",
        amount: 1250,
        type: "CREDIT",
        reconciled: false,
      });
    }
    setStatementFileName("extrato-exemplo.ofx");
    setStatementEntries(sample);
    notify({
      title: "Extrato de exemplo carregado",
      description: "Você pode conciliar lançamentos ou importar um arquivo CSV/OFX real.",
    });
  };

  const toggleReconcile = (id: string) => {
    setStatementEntries((prev) =>
      prev.map((item) => (item.id === id ? { ...item, reconciled: !item.reconciled } : item)),
    );
  };

  const handleRefresh = () => {
    boletosQuery.refetch();
    receivablesQuery.refetch();
    fiscalAiQuery.refetch();
    notify({ title: "Painel financeiro atualizado" });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Operação Financeira"
        title="Financeiro & Fluxo de Caixa"
        description="Contas a receber, boletos bancários em tempo real, DRE mensal e conciliação bancária CSV/OFX."
        icon={CreditCard}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/portal-contador">
                <Building2 className="h-3.5 w-3.5" />
                Portal do Contador
              </Link>
            </Button>
            <Button variant="lime" size="sm" asChild>
              <Link href="/boletos">
                <Barcode className="h-3.5 w-3.5" />
                Gerenciar Boletos
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Contas a Receber (Em aberto)</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">
            {formatCurrency(receivableSummary?.openAmount ?? boletoSummary?.toReceiveAmount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-subtle">
            {receivableSummary?.openCount ?? boletoSummary?.toReceiveCount ?? 0} título(s) em aberto
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Boletos Vencidos</p>
          <p className="mt-1.5 text-2xl font-extrabold text-red-600">
            {formatCurrency(boletoSummary?.overdueAmount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-subtle">
            {boletoSummary?.overdueCount ?? 0} boleto(s) em atraso
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Liquidados Hoje</p>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-600">
            {formatCurrency(boletoSummary?.settledTodayAmount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-subtle">
            {boletoSummary?.settledTodayCount ?? 0} baixa(s) confirmada(s) hoje
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Resultado Operacional (Mês)</p>
          <p
            className={`mt-1.5 text-2xl font-extrabold ${
              operatingResult >= 0 ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            {formatCurrency(operatingResult)}
          </p>
          <p className="mt-1 text-xs text-subtle">
            Receita bruta {formatCurrency(grossRevenue)} · Impostos est. {formatCurrency(estimatedTaxes)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "overview", label: "Fluxo de Caixa Resumido" },
          { id: "receivables", label: `Contas a Receber (${receivables.length})` },
          { id: "boletos", label: `Boletos (${boletos.length})` },
          { id: "dre", label: "DRE do Mês" },
          { id: "reconciliation", label: "Conciliação CSV/OFX" },
        ].map((tab) => (
          <Button
            key={tab.id}
            size="sm"
            variant={activeTab === tab.id ? "default" : "outline"}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">Resumo do Fluxo de Caixa</h2>
              <Link href="/boletos" className="text-xs font-bold text-blue-600 hover:underline">
                Abrir módulo de boletos →
              </Link>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-emerald-50/40 p-3.5">
                <div className="flex items-center gap-2 text-emerald-700">
                  <ArrowUpRight className="h-4 w-4" />
                  <span className="text-xs font-bold">Entradas Realizadas</span>
                </div>
                <p className="mt-2 text-lg font-extrabold text-ink">
                  {formatCurrency(receivableSummary?.settledAmount ?? 0)}
                </p>
                <p className="mt-0.5 text-[11px] text-subtle">
                  {receivableSummary?.settledCount ?? 0} recebimento(s) liquidado(s)
                </p>
              </div>
              <div className="rounded-xl border border-line bg-amber-50/40 p-3.5">
                <div className="flex items-center gap-2 text-amber-700">
                  <CircleDollarSign className="h-4 w-4" />
                  <span className="text-xs font-bold">Previsto a Receber</span>
                </div>
                <p className="mt-2 text-lg font-extrabold text-ink">
                  {formatCurrency(receivableSummary?.openAmount ?? 0)}
                </p>
                <p className="mt-0.5 text-[11px] text-subtle">
                  {receivableSummary?.openCount ?? 0} título(s) aberto(s)
                </p>
              </div>
              <div className="rounded-xl border border-line bg-red-50/40 p-3.5">
                <div className="flex items-center gap-2 text-red-700">
                  <ArrowDownRight className="h-4 w-4" />
                  <span className="text-xs font-bold">Saídas / Impostos Est.</span>
                </div>
                <p className="mt-2 text-lg font-extrabold text-ink">
                  {formatCurrency(purchasesCost + estimatedTaxes)}
                </p>
                <p className="mt-0.5 text-[11px] text-subtle">
                  Compras + apuração fiscal estimada
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-5">
            <h2 className="text-sm font-extrabold">Distribuição dos Boletos (9 Status)</h2>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {ALL_BOLETO_STATUSES.map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.key);
                    setActiveTab("boletos");
                  }}
                  className="rounded-xl border border-line bg-white p-2.5 text-left transition hover:border-ink/30"
                >
                  <span className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold ${st.tone}`}>
                    {st.label}
                  </span>
                  <p className="mt-1.5 text-lg font-extrabold text-ink">{statusCounts[st.key] ?? 0}</p>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === "receivables" && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="text-sm font-extrabold">Contas a Receber</h2>
            <Button variant="lime" size="sm" asChild>
              <Link href="/boletos">Novo Boleto / Cobrança</Link>
            </Button>
          </div>
          {receivables.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-bold text-ink">Nenhuma conta a receber registrada.</p>
              <p className="mt-1 text-xs text-subtle">
                Emita um boleto ou NF-e faturada para alimentar automaticamente o contas a receber.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="lime" size="sm" asChild>
                  <Link href="/boletos">Emitir Boleto</Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/emitir-nota">Emitir NF-e</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                  <tr>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Descrição</th>
                    <th className="px-4 py-2.5">Vencimento</th>
                    <th className="px-4 py-2.5">Valor</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {receivables.map((rec) => (
                    <tr key={rec.id} className="border-t border-line">
                      <td className="px-4 py-3 font-bold">{rec.clientName}</td>
                      <td className="px-4 py-3 text-subtle">{rec.description}</td>
                      <td className="px-4 py-3">{formatDate(rec.dueDate)}</td>
                      <td className="px-4 py-3 font-extrabold">{formatCurrency(Number(rec.amount))}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            rec.status === "SETTLED" || rec.status === "PAID"
                              ? "bg-emerald-50 text-emerald-700"
                              : rec.status === "CANCELED"
                                ? "bg-zinc-100 text-zinc-600"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href="/boletos"
                          className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                        >
                          Ver boleto <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === "boletos" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={statusFilter === "ALL" ? "default" : "outline"}
                onClick={() => setStatusFilter("ALL")}
              >
                Todos ({boletos.length})
              </Button>
              {ALL_BOLETO_STATUSES.map((st) => (
                <Button
                  key={st.key}
                  size="sm"
                  variant={statusFilter === st.key ? "default" : "outline"}
                  onClick={() => setStatusFilter(st.key)}
                >
                  {st.label} ({statusCounts[st.key] ?? 0})
                </Button>
              ))}
            </div>
            <Button variant="lime" size="sm" asChild>
              <Link href="/boletos">Abrir tela completa</Link>
            </Button>
          </div>
          {filteredBoletos.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-bold text-ink">Nenhum boleto encontrado neste filtro.</p>
              <div className="mt-4 flex justify-center gap-2">
                {statusFilter !== "ALL" && (
                  <Button variant="outline" size="sm" onClick={() => setStatusFilter("ALL")}>
                    Limpar filtro
                  </Button>
                )}
                <Button variant="lime" size="sm" asChild>
                  <Link href="/boletos">Emitir Boleto</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                  <tr>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">NF-e</th>
                    <th className="px-4 py-2.5">Vencimento</th>
                    <th className="px-4 py-2.5">Valor</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBoletos.map((boleto) => {
                    const meta = ALL_BOLETO_STATUSES.find((s) => s.key === boleto.status);
                    return (
                      <tr key={boleto.id} className="border-t border-line">
                        <td className="px-4 py-3 font-bold">{boleto.clientName}</td>
                        <td className="px-4 py-3 text-subtle">{boleto.nfeNumber || "—"}</td>
                        <td className="px-4 py-3">{formatDate(boleto.dueDate)}</td>
                        <td className="px-4 py-3 font-extrabold">
                          {formatCurrency(Number(boleto.amount))}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                              meta?.tone ?? "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {meta?.label ?? boleto.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href="/boletos"
                            className="font-bold text-blue-600 hover:underline"
                          >
                            Gerenciar →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === "dre" && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold">DRE Gerencial do Mês (Estimativa)</h2>
              <p className="text-xs text-subtle">
                Calculado a partir das NF-e de saída, NF-e de entrada, recebíveis e apuração FiscalAI.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/reports/accounting">
                  <FileText className="h-3.5 w-3.5" />
                  Relatório Contábil
                </Link>
              </Button>
              <Button variant="lime" size="sm" asChild>
                <Link href="/portal-contador">Compartilhar com Contador</Link>
              </Button>
            </div>
          </div>
          <div className="mt-4 divide-y divide-line rounded-xl border border-line">
            {[
              { label: "(+) Receita Bruta de Vendas (NF-e Saída)", value: grossRevenue, bold: true },
              { label: "(-) Impostos Estimados sobre Vendas (ICMS/PIS/COFINS/IPI)", value: -estimatedTaxes, bold: false },
              { label: "(=) Receita Líquida Operacional", value: netRevenue, bold: true },
              { label: "(-) Custo de Mercadorias / Compras (NF-e Entrada)", value: -purchasesCost, bold: false },
              { label: "(=) Resultado Operacional Estimado do Mês", value: operatingResult, bold: true },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between px-4 py-3 text-xs">
                <span className={row.bold ? "font-extrabold text-ink" : "text-subtle"}>
                  {row.label}
                </span>
                <span
                  className={`font-extrabold ${
                    row.value < 0 ? "text-red-600" : row.bold ? "text-emerald-700" : "text-ink"
                  }`}
                >
                  {formatCurrency(row.value)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {activeTab === "reconciliation" && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold">Conciliação Bancária (CSV / OFX)</h2>
              <p className="text-xs text-subtle">
                Importe um extrato bancário em CSV ou OFX para pré-visualizar lançamentos e cruzar com Contas a Receber.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.ofx,text/csv,application/octet-stream"
                className="hidden"
                onChange={handleImportStatement}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleLoadSampleStatement}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Carregar exemplo
              </Button>
              <Button
                variant="lime"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                Importar CSV / OFX
              </Button>
            </div>
          </div>

          {statementEntries.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-line p-8 text-center">
              <p className="text-xs font-bold text-ink">Nenhum extrato carregado ainda.</p>
              <p className="mt-1 text-xs text-subtle">
                Aceita arquivos <code>.ofx</code> e <code>.csv</code> (colunas: data;descrição;valor).
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-subtle">
                  Arquivo: <strong className="text-ink">{statementFileName}</strong> ·{" "}
                  {statementEntries.filter((e) => e.reconciled).length}/{statementEntries.length} conciliado(s)
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatementEntries([]);
                    setStatementFileName(null);
                  }}
                >
                  Limpar extrato
                </Button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                    <tr>
                      <th className="px-4 py-2.5">Data</th>
                      <th className="px-4 py-2.5">Descrição</th>
                      <th className="px-4 py-2.5">Tipo</th>
                      <th className="px-4 py-2.5">Valor</th>
                      <th className="px-4 py-2.5">Correspondência</th>
                      <th className="px-4 py-2.5 text-right">Conciliar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statementEntries.map((entry) => (
                      <tr key={entry.id} className="border-t border-line">
                        <td className="px-4 py-2.5">{entry.date}</td>
                        <td className="px-4 py-2.5 font-bold">{entry.description}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                              entry.type === "CREDIT"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {entry.type === "CREDIT" ? "Crédito" : "Débito"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-extrabold">
                          {formatCurrency(entry.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-subtle">
                          {entry.matchedReceivableId
                            ? "Compatível com Contas a Receber"
                            : "Lançamento avulso"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            size="sm"
                            variant={entry.reconciled ? "default" : "outline"}
                            onClick={() => toggleReconcile(entry.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {entry.reconciled ? "Conciliado" : "Conciliar"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
