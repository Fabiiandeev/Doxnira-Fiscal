"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Download,
  FileText,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { useConfirmDialog } from "@/components/providers/confirm-dialog-provider";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import { ApiError } from "@/lib/api";
import {
  autoFixClient,
  deleteClient,
  listClients,
  updateClient,
  validateSavedClient,
} from "@/lib/services/cliente-service";
import type { IntelligentClient } from "@/lib/client-types";
import { cn, maskCnpj, maskCpf } from "@/lib/utils";

const SEARCH_DEBOUNCE_MS = 250;

function clientName(client: IntelligentClient) {
  return client.razaoSocial || client.nomeFantasia || client.nome || "Cliente sem nome";
}

function clientDocument(client: IntelligentClient) {
  if (client.tipoPessoa === "PJ" && client.cnpj) return maskCnpj(client.cnpj);
  if (client.cpf) return maskCpf(client.cpf);
  return "--";
}

function fiscalStatus(client: IntelligentClient) {
  const situation = String(client.situacaoCadastral || "").toUpperCase();
  if (situation === "INATIVA" || situation === "INATIVO") {
    return { label: "Inativo", tone: "neutral" as const, key: "blocked" };
  }
  const blocked = ["BAIXADA", "SUSPENSA", "NULA", "INAPTA"].some((status) => situation.includes(status));
  if (blocked) return { label: "Bloqueado", tone: "danger" as const, key: "blocked" };
  const missingRequired = client.tipoPessoa === "PJ"
    ? !client.cnpj || !client.razaoSocial || !client.uf || !client.municipio || !client.indicadorIe
    : !client.cpf || !client.nome;
  if (missingRequired) return { label: "Incompleto", tone: "warning" as const, key: "incomplete" };
  const hasWarnings = !client.codigoIbge || !client.email || (client.tipoPessoa === "PJ" && client.contribuinteIcms && !client.inscricaoEstadual);
  if (hasWarnings) return { label: "Com pendências", tone: "warning" as const, key: "attention" };
  return { label: "Pronto", tone: "success" as const, key: "ready" };
}

function pendingCount(client: IntelligentClient) {
  let count = 0;
  if (client.tipoPessoa === "PJ") {
    if (!client.cnpj) count += 1;
    if (!client.razaoSocial) count += 1;
    if (!client.indicadorIe) count += 1;
    if (client.contribuinteIcms && !client.inscricaoEstadual) count += 1;
  } else {
    if (!client.cpf) count += 1;
    if (!client.nome) count += 1;
  }
  if (!client.uf) count += 1;
  if (!client.municipio) count += 1;
  if (!client.codigoIbge) count += 1;
  if (!client.email) count += 1;
  return count;
}

export function ClientsView() {
  const router = useRouter();
  const { confirm } = useConfirmDialog();
  const [clients, setClients] = useState<IntelligentClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [ufFilter, setUfFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ieFilter, setIeFilter] = useState("all");
  const [taxpayerFilter, setTaxpayerFilter] = useState("all");
  const [pendingFilter, setPendingFilter] = useState("all");
  const [actionId, setActionId] = useState<string | null>(null);
  const [sendModalClient, setSendModalClient] = useState<IntelligentClient | null>(null);
  const [sendModalMode, setSendModalMode] = useState<"nota" | "boleto">("nota");
  const [linkedDeleteTarget, setLinkedDeleteTarget] = useState<{
    client: IntelligentClient;
    message: string;
  } | null>(null);
  const [inactivatingLinked, setInactivatingLinked] = useState(false);

  const fetchClients = useCallback(async (q?: string) => {
    try {
      if (q) setSearching(true);
      else setLoading(true);
      setError(null);
      const data = await listClients(q);
      setClients(data);
    } catch {
      setError("Não foi possível carregar clientes. Tente novamente.");
      notify({ title: "Erro ao carregar clientes", tone: "error" });
    } finally {
      setLoading(false);
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchClients(search.trim() || undefined);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [fetchClients, search]);

  const ufs = useMemo(
    () => Array.from(new Set(clients.map((client) => client.uf).filter(Boolean))).sort() as string[],
    [clients],
  );

  const filteredClients = useMemo(() => {
    return clients.filter((client) => {
      const status = fiscalStatus(client);
      const pendencies = pendingCount(client);
      if (typeFilter !== "all" && client.tipoPessoa !== typeFilter) return false;
      if (ufFilter !== "all" && client.uf !== ufFilter) return false;
      if (statusFilter !== "all" && status.key !== statusFilter) return false;
      if (ieFilter !== "all" && (client.indicadorIe || "missing") !== ieFilter) return false;
      if (taxpayerFilter === "icms" && !client.contribuinteIcms) return false;
      if (taxpayerFilter === "iss" && !client.contribuinteIss) return false;
      if (taxpayerFilter === "none" && (client.contribuinteIcms || client.contribuinteIss)) return false;
      if (pendingFilter === "with" && pendencies === 0) return false;
      if (pendingFilter === "without" && pendencies > 0) return false;
      return true;
    });
  }, [clients, ieFilter, pendingFilter, statusFilter, taxpayerFilter, typeFilter, ufFilter]);

  const metrics = useMemo(() => {
    const total = clients.length;
    const withPending = clients.filter((client) => pendingCount(client) > 0).length;
    const ready = clients.filter((client) => fiscalStatus(client).key === "ready").length;
    const withoutIeOrIm = clients.filter((client) => client.tipoPessoa === "PJ" && (!client.inscricaoEstadual || !client.inscricaoMunicipal)).length;
    return {
      total,
      active: total,
      withPending,
      ready,
      withoutIeOrIm,
    };
  }, [clients]);

  async function handleValidate(client: IntelligentClient) {
    setActionId(client.id);
    try {
      const result = await validateSavedClient(client.id);
      notify({
        title: "Cadastro validado",
        description: `Score ${result.scoreCadastro}% · ${result.pendencias?.length ?? 0} pendência(s).`,
        tone: result.pendencias?.length ? "info" : "success",
      });
      await fetchClients(search.trim() || undefined);
    } catch (error) {
      notify({ title: "Validação indisponível", description: error instanceof Error ? error.message : undefined, tone: "error" });
    } finally {
      setActionId(null);
    }
  }

  async function handleAutoFix(client: IntelligentClient) {
    setActionId(client.id);
    try {
      const result = await autoFixClient(client.id);
      notify({
        title: result.corrected ? "Correções aplicadas" : "Nenhuma correção segura disponível",
        description: result.corrected ? `${result.corrections.length} ajuste(s) aplicado(s).` : "Revise as pendências manualmente.",
        tone: result.corrected ? "success" : "info",
      });
      await fetchClients(search.trim() || undefined);
    } catch (error) {
      notify({ title: "Correção automática indisponível", description: error instanceof Error ? error.message : undefined, tone: "error" });
    } finally {
      setActionId(null);
    }
  }

  function handleExportCsv() {
    if (filteredClients.length === 0) {
      notify({ title: "Nenhum cliente para exportar", tone: "info" });
      return;
    }
    const headers = ["Tipo", "Nome/Razão Social", "CPF/CNPJ", "E-mail", "Telefone", "Cidade", "UF", "IE", "Status Fiscal"];
    const rows = filteredClients.map((c) => [
      c.tipoPessoa,
      clientName(c),
      clientDocument(c),
      c.email || "",
      c.telefone || "",
      c.municipio || "",
      c.uf || "",
      c.inscricaoEstadual || "",
      fiscalStatus(c).label,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(";"))
      .join("\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "clientes.csv";
    link.click();
    URL.revokeObjectURL(url);
    notify({ title: "Exportação gerada", description: `${filteredClients.length} cliente(s) exportado(s).`, tone: "success" });
  }

  async function handleDelete(client: IntelligentClient) {
    const confirmed = await confirm({
      title: "Excluir cliente",
      description: `Tem certeza que deseja excluir este cliente (${clientName(client)})?`,
      confirmLabel: "Excluir",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionId(client.id);
    try {
      await deleteClient(client.id);
      notify({ title: "Cliente excluído com sucesso", tone: "success" });
      await fetchClients(search.trim() || undefined);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === "CLIENT_HAS_LINKED_RECORDS"
      ) {
        setLinkedDeleteTarget({
          client,
          message:
            error.message ||
            "Cliente possui notas/boletos vinculados e não pode ser excluído. Deseja inativar?",
        });
      } else {
        notify({
          title: "Erro ao excluir cliente",
          description: error instanceof Error ? error.message : undefined,
          tone: "error",
        });
      }
    } finally {
      setActionId(null);
    }
  }

  async function handleInactivateLinkedClient() {
    if (!linkedDeleteTarget) return;
    setInactivatingLinked(true);
    try {
      await updateClient(linkedDeleteTarget.client.id, { situacaoCadastral: "INATIVA" });
      notify({
        title: "Cliente inativado",
        description: `${clientName(linkedDeleteTarget.client)} foi marcado como inativo.`,
        tone: "success",
      });
      setLinkedDeleteTarget(null);
      await fetchClients(search.trim() || undefined);
    } catch (error) {
      notify({
        title: "Erro ao inativar cliente",
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    } finally {
      setInactivatingLinked(false);
    }
  }

  const selectClass = "h-10 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink outline-none";

  if (loading && clients.length === 0) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-3xl bg-white/60" />
        <Card className="h-72 animate-pulse bg-muted/40" />
      </div>
    );
  }

  if (error && clients.length === 0) {
    return (
      <Card className="p-6">
        <div className="flex items-center gap-3 text-red-600">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
        <Button variant="outline" className="mt-4" onClick={() => fetchClients()}>
          Tentar novamente
        </Button>
      </Card>
    );
  }

  return (
    <div className="min-w-0 max-w-full space-y-5">
      <PageHeader
        eyebrow="Cadastros"
        title="Clientes"
        description="Gerencie clientes e valide dados fiscais antes da emissão."
        icon={ShieldCheck}
        action={(
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => fetchClients(search.trim() || undefined)}>
              <RefreshCw className="h-4 w-4" /> Atualizar
            </Button>
            <Button variant="outline" onClick={() => router.push("/xml-center")}>
              <Upload className="h-4 w-4" /> Importar XML
            </Button>
            <Button variant="outline" onClick={handleExportCsv}>
              <Download className="h-4 w-4" /> Exportar CSV
            </Button>
            <Button asChild variant="lime">
              <Link href="/customers/new"><Plus className="h-4 w-4" /> Novo cliente</Link>
            </Button>
          </div>
        )}
      />

      <div className="grid gap-3 md:grid-cols-5">
        {[
          ["Total de clientes", metrics.total],
          ["Clientes ativos", metrics.active],
          ["Com pendências", metrics.withPending],
          ["Prontos para emitir", metrics.ready],
          ["Sem IE/IM", metrics.withoutIeOrIm],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-[10px] font-bold uppercase text-subtle">{label}</p>
            <p className="mt-2 text-2xl font-extrabold text-ink">{value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(260px,1fr)_repeat(6,auto)]">
          <div className="relative min-w-0 sm:col-span-2 lg:col-span-4 xl:col-span-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome, razão social, CPF/CNPJ, e-mail, cidade ou UF"
              className="pl-9"
            />
            {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-subtle" />}
          </div>
          <select className={selectClass} value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="all">Tipo: todos</option>
            <option value="PJ">PJ</option>
            <option value="PF">PF</option>
          </select>
          <select className={selectClass} value={ufFilter} onChange={(event) => setUfFilter(event.target.value)}>
            <option value="all">UF: todas</option>
            {ufs.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </select>
          <select className={selectClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Status fiscal</option>
            <option value="ready">Prontos</option>
            <option value="attention">Com pendências</option>
            <option value="incomplete">Incompletos</option>
            <option value="blocked">Bloqueados</option>
          </select>
          <select className={selectClass} value={ieFilter} onChange={(event) => setIeFilter(event.target.value)}>
            <option value="all">Indicador IE</option>
            <option value="1">1 - Contribuinte</option>
            <option value="2">2 - Isento</option>
            <option value="9">9 - Não contribuinte</option>
            <option value="missing">Sem indicador</option>
          </select>
          <select className={selectClass} value={taxpayerFilter} onChange={(event) => setTaxpayerFilter(event.target.value)}>
            <option value="all">Contribuinte</option>
            <option value="icms">ICMS</option>
            <option value="iss">ISS</option>
            <option value="none">Não contribuinte</option>
          </select>
          <select className={selectClass} value={pendingFilter} onChange={(event) => setPendingFilter(event.target.value)}>
            <option value="all">Pendências</option>
            <option value="with">Com pendências</option>
            <option value="without">Sem pendências</option>
          </select>
        </div>
      </Card>

      {clients.length === 0 && (
        <Card className="p-12 text-center">
          <ShieldCheck className="mx-auto mb-3 h-12 w-12 text-subtle" />
          <h2 className="text-xl font-bold text-ink">Nenhum cliente cadastrado.</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-subtle">
            Cadastre seu primeiro cliente ou busque dados fiscais por CPF/CNPJ para iniciar emissões.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button asChild variant="lime"><Link href="/customers/new">Novo cliente</Link></Button>
            <Button asChild variant="outline"><Link href="/customers/new">Buscar CPF/CNPJ</Link></Button>
          </div>
        </Card>
      )}

      {clients.length > 0 && filteredClients.length === 0 && (
        <Card className="p-10 text-center">
          <Search className="mx-auto mb-3 h-10 w-10 text-subtle" />
          <h2 className="text-lg font-bold text-ink">Nenhum cliente encontrado.</h2>
          <p className="mt-2 text-sm text-subtle">Ajuste a busca ou os filtros para visualizar outros clientes.</p>
        </Card>
      )}

      {filteredClients.length > 0 && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px]">
              <thead>
                <tr className="bg-muted/50 text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="px-4 py-3 text-left">Cliente</th>
                  <th className="px-4 py-3 text-left">CPF/CNPJ</th>
                  <th className="px-4 py-3 text-left">Cidade/UF</th>
                  <th className="px-4 py-3 text-left">Tipo</th>
                  <th className="px-4 py-3 text-left">Indicador IE</th>
                  <th className="px-4 py-3 text-left">Status fiscal</th>
                  <th className="px-4 py-3 text-center">Pendências</th>
                  <th className="px-4 py-3 text-left">Última atualização</th>
                  <th className="w-12 shrink-0 px-3 py-3 text-right sm:w-[168px] sm:px-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredClients.map((client) => {
                  const status = fiscalStatus(client);
                  const pendencies = pendingCount(client);
                  const busy = actionId === client.id;
                  return (
                    <tr key={client.id} className="transition hover:bg-muted/30">
                      <td className="px-4 py-3.5">
                        <Link href={`/customers/${client.id}`} className="font-bold text-ink hover:underline">
                          {clientName(client)}
                        </Link>
                        <p className="mt-1 max-w-[240px] truncate text-xs text-subtle">{client.email || "E-mail não informado"}</p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-sm text-ink">{clientDocument(client)}</td>
                      <td className="px-4 py-3.5 text-sm text-ink">{client.municipio || "--"} / {client.uf || "--"}</td>
                      <td className="px-4 py-3.5"><Badge variant={client.tipoPessoa === "PJ" ? "dark" : "info"}>{client.tipoPessoa}</Badge></td>
                      <td className="px-4 py-3.5 text-sm">{client.indicadorIe || <span className="text-subtle">--</span>}</td>
                      <td className="px-4 py-3.5"><Badge variant={status.tone}>{status.label}</Badge></td>
                      <td className="px-4 py-3.5 text-center">
                        <span className={cn("inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-extrabold", pendencies > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700")}>
                          {pendencies}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-sm text-subtle">{new Date(client.updatedAt).toLocaleString("pt-BR")}</td>
                      <td className="w-12 shrink-0 px-3 py-3.5 sm:w-[168px] sm:px-4">
                        <TabelaAcoes
                          viewHref={`/customers/${client.id}`}
                          editHref={`/customers/${client.id}/edit`}
                          onDelete={() => handleDelete(client)}
                          deleteTitle="Excluir cliente"
                          loading={busy}
                          extraActions={[
                            {
                              label: "Validar cadastro",
                              icon: ShieldCheck,
                              onClick: () => handleValidate(client),
                            },
                            {
                              label: "Corrigir dados",
                              icon: Sparkles,
                              onClick: () => handleAutoFix(client),
                            },
                            {
                              label: "Enviar Nota (NF-e / NFS-e)",
                              icon: Send,
                              onClick: () => {
                                setSendModalMode("nota");
                                setSendModalClient(client);
                              },
                            },
                            {
                              label: "Enviar Boleto",
                              icon: Receipt,
                              onClick: () => {
                                setSendModalMode("boleto");
                                setSendModalClient(client);
                              },
                            },
                            {
                              label: "Ver documentos",
                              icon: FileText,
                              href: `/customers/${client.id}/documents`,
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line bg-muted/30 px-4 py-2.5 text-xs text-subtle">
            {filteredClients.length} cliente(s) exibido(s)
          </div>
        </Card>
      )}

      <Dialog open={Boolean(sendModalClient)} onOpenChange={(open) => !open && setSendModalClient(null)}>
        <DialogContent>
          <DialogTitle>
            {sendModalMode === "boleto" ? "Enviar / Gerenciar Boleto" : "Emitir e Enviar Nota Fiscal"}
          </DialogTitle>
          <DialogDescription>
            Cliente selecionado: <strong className="text-ink">{sendModalClient ? clientName(sendModalClient) : ""}</strong> ({sendModalClient ? clientDocument(sendModalClient) : ""}).
          </DialogDescription>
          <div className="mt-4 space-y-2.5">
            {sendModalMode === "nota" ? (
              <>
                <Button
                  variant="lime"
                  className="w-full justify-start"
                  onClick={() => {
                    const id = sendModalClient?.id;
                    setSendModalClient(null);
                    if (id) router.push(`/emitir-nota?customerId=${encodeURIComponent(id)}`);
                  }}
                >
                  <Zap className="h-4 w-4" /> Emitir NF-e / NFC-e para este cliente
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    const id = sendModalClient?.id;
                    setSendModalClient(null);
                    if (id) router.push(`/nfse-national?customerId=${encodeURIComponent(id)}`);
                  }}
                >
                  <FileText className="h-4 w-4" /> Emitir NFS-e para este cliente
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    const id = sendModalClient?.id;
                    setSendModalClient(null);
                    if (id) router.push(`/customers/${encodeURIComponent(id)}/documents`);
                  }}
                >
                  <Send className="h-4 w-4" /> Ver notas fiscais já emitidas
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="lime"
                  className="w-full justify-start"
                  onClick={() => {
                    const id = sendModalClient?.id;
                    setSendModalClient(null);
                    if (id) router.push(`/boletos?customerId=${encodeURIComponent(id)}`);
                  }}
                >
                  <Receipt className="h-4 w-4" /> Abrir Central de Boletos do cliente
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    const id = sendModalClient?.id;
                    setSendModalClient(null);
                    if (id) router.push(`/emitir-nota?customerId=${encodeURIComponent(id)}`);
                  }}
                >
                  <Zap className="h-4 w-4" /> Emitir NF-e com boleto vinculado
                </Button>
              </>
            )}
          </div>
          <div className="mt-5 flex justify-end">
            <Button variant="ghost" onClick={() => setSendModalClient(null)}>Fechar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(linkedDeleteTarget)}
        onOpenChange={(open) => {
          if (!open && !inactivatingLinked) setLinkedDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Não é possível excluir o cliente</DialogTitle>
          <DialogDescription>
            {linkedDeleteTarget?.message}
          </DialogDescription>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={inactivatingLinked}
              onClick={() => setLinkedDeleteTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={inactivatingLinked}
              onClick={handleInactivateLinkedClient}
            >
              {inactivatingLinked ? "Inativando..." : "Inativar cliente"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
