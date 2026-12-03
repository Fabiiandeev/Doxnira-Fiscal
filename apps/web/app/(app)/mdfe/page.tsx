"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  RefreshCw,
  Route,
  ShieldAlert,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { notify } from "@/components/toast-viewport";
import { ApiError } from "@/lib/api";
import {
  addMdfeDfeEvent,
  addMdfeDriverEvent,
  cancelMdfe,
  closeMdfe,
  deleteMdfeDraft,
  downloadMdfeDamdfe,
  downloadMdfeXml,
  listMdfeDrafts,
  type MdfeDraft,
} from "@/lib/services/mdfe-service";
import { formatDate } from "@/lib/utils";

type ActiveAction =
  | { type: "close"; draft: MdfeDraft }
  | { type: "driver"; draft: MdfeDraft }
  | { type: "dfe"; draft: MdfeDraft }
  | { type: "cancel"; draft: MdfeDraft }
  | null;

export default function MdfePage() {
  const [drafts, setDrafts] = useState<MdfeDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);

  // Campos dos modais inline
  const [closingState, setClosingState] = useState("SP");
  const [closingCityCode, setClosingCityCode] = useState("3550308");
  const [closingDate, setClosingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [driverCpf, setDriverCpf] = useState("");
  const [driverName, setDriverName] = useState("");
  const [dfeKey, setDfeKey] = useState("");
  const [justification, setJustification] = useState("");

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listMdfeDrafts({ page: 1, limit: 50 });
      setDrafts(items);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Erro ao carregar MDF-e.";
      setError(msg);
      setDrafts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteMdfeDraft(id);
      notify({ title: "Rascunho de MDF-e removido." });
      await loadDrafts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível remover o rascunho.";
      notify({ title: "Erro ao remover", description: msg, tone: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!activeAction) return;
    const { draft } = activeAction;
    setBusyId(draft.id);
    try {
      if (activeAction.type === "close") {
        await closeMdfe(draft.id, {
          closingState: closingState.trim().toUpperCase(),
          closingCityCode: closingCityCode.replace(/\D/g, ""),
          closingDate,
        });
        notify({ title: "Evento 110112 (Encerramento) registrado com sucesso." });
      } else if (activeAction.type === "driver") {
        await addMdfeDriverEvent(draft.id, { cpf: driverCpf.replace(/\D/g, ""), name: driverName.trim() });
        notify({ title: "Evento 110114 (Inclusão de Condutor) registrado." });
      } else if (activeAction.type === "dfe") {
        await addMdfeDfeEvent(draft.id, { accessKey: dfeKey.replace(/\D/g, "") });
        notify({ title: "Evento 110115 (Inclusão de DF-e) registrado." });
      } else if (activeAction.type === "cancel") {
        await cancelMdfe(draft.id, justification.trim());
        notify({ title: "Evento 110111 (Cancelamento) registrado." });
      }
      setActiveAction(null);
      setDriverCpf("");
      setDriverName("");
      setDfeKey("");
      setJustification("");
      await loadDrafts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao executar evento MDF-e.";
      notify({ title: "Falha no evento SEFAZ", description: msg, tone: "error" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Documento de transporte (Mod. 58 — Leiaute 3.00a+)"
        title="MDF-e"
        description="Gerencie os Manifestos Eletrônicos de Documentos Fiscais e eventos SEFAZ (110111, 110112, 110114, 110115)"
        icon={Route}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void loadDrafts()} disabled={loading}>
              <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </Button>
            <Button asChild variant="lime">
              <Link href="/mdfe/emitir">Emitir MDF-e</Link>
            </Button>
          </div>
        }
      />

      <Card className="flex items-start gap-3 border-amber-300 bg-amber-50/70 p-4 text-sm text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <strong>Self-Healing & Prevenção cStat 663 / 662:</strong> ao vincular um veículo em um novo MDF-e para a mesma placa e UF de descarregamento, o sistema detecta e encerra automaticamente eventuais MDF-e anteriores abertos.
        </div>
      </Card>

      {error && (
        <Card className="flex items-center gap-2 border-red-300 bg-red-50/60 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {/* Drawer/Modal inline de Eventos SEFAZ */}
      {activeAction && (
        <Card className="space-y-3 border-lime-400 bg-lime-50/40 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">
              {activeAction.type === "close" && "Encerrar MDF-e (Evento 110112)"}
              {activeAction.type === "driver" && "Incluir Condutor (Evento 110114)"}
              {activeAction.type === "dfe" && "Incluir DF-e (Evento 110115)"}
              {activeAction.type === "cancel" && "Cancelar MDF-e (Evento 110111)"}
              {" — "}Série {activeAction.draft.series ?? 1} / Nº {activeAction.draft.number ?? "Rascunho"}
            </h3>
            <Button variant="outline" size="sm" onClick={() => setActiveAction(null)}>Fechar</Button>
          </div>

          {activeAction.type === "close" && (
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">Data Encerramento (dtEnc)</label>
                <Input type="date" value={closingDate} onChange={(e) => setClosingDate(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">UF Encerramento (cUF)</label>
                <Input value={closingState} onChange={(e) => setClosingState(e.target.value)} maxLength={2} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">Município IBGE 7 dígitos (cMun)</label>
                <Input value={closingCityCode} onChange={(e) => setClosingCityCode(e.target.value)} maxLength={7} placeholder="3550308" />
              </div>
            </div>
          )}

          {activeAction.type === "driver" && (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">CPF do Condutor</label>
                <Input value={driverCpf} onChange={(e) => setDriverCpf(e.target.value)} maxLength={14} placeholder="000.000.000-00" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">Nome Completo</label>
                <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Nome do condutor" />
              </div>
            </div>
          )}

          {activeAction.type === "dfe" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Chave de Acesso NF-e/CT-e (44 dígitos)</label>
              <Input value={dfeKey} onChange={(e) => setDfeKey(e.target.value)} maxLength={44} placeholder="3526..." />
            </div>
          )}

          {activeAction.type === "cancel" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Justificativa (mínimo 15 caracteres — prazo legal 24h)</label>
              <Input value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="Informe o motivo do cancelamento do MDF-e..." />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setActiveAction(null)}>Cancelar</Button>
            <Button variant="lime" size="sm" disabled={busyId === activeAction.draft.id} onClick={() => void handleConfirmAction()}>
              {busyId === activeAction.draft.id ? "Enviando..." : "Confirmar Evento"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-subtle">Carregando manifestos MDF-e...</div>
        ) : drafts.length === 0 ? (
          <div className="p-8 text-center text-sm text-subtle">
            Nenhum MDF-e cadastrado ainda. Clique em <strong>Emitir MDF-e</strong> para iniciar um novo manifesto.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-muted/50 text-xs font-bold uppercase text-subtle">
                  <th className="px-4 py-3">Série / Número</th>
                  <th className="px-4 py-3">Chave / Placa</th>
                  <th className="px-4 py-3">Rota (UF)</th>
                  <th className="px-4 py-3">Valor Carga</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Atualizado em</th>
                  <th className="px-4 py-3 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {drafts.map((draft) => {
                  const mainPlate = draft.vehicles?.[0]?.plate || draft.vehicles?.[0]?.placa || "—";
                  const cargoVal = Number(draft.totalCargoValue || 0);
                  return (
                    <tr key={draft.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs">
                        {draft.series ?? 1} / {draft.number ?? "Rascunho"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-mono text-[11px] text-subtle">
                          {draft.accessKey ? `${draft.accessKey.slice(0, 12)}...${draft.accessKey.slice(-6)}` : "Sem chave"}
                        </div>
                        <div className="font-semibold">Placa: {mainPlate}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {draft.loadingState || "—"} → {draft.unloadingState || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        R$ {cargoVal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{draft.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {draft.updatedAt ? formatDate(draft.updatedAt) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            title="Encerrar MDF-e (110112)"
                            onClick={() => {
                              setClosingState(draft.unloadingState || "SP");
                              setActiveAction({ type: "close", draft });
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="Incluir Condutor (110114)"
                            onClick={() => setActiveAction({ type: "driver", draft })}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="Incluir DF-e (110115)"
                            onClick={() => setActiveAction({ type: "dfe", draft })}
                          >
                            <FilePlus2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="Cancelar MDF-e (110111)"
                            onClick={() => setActiveAction({ type: "cancel", draft })}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="Download XML"
                            onClick={() => void downloadMdfeXml(draft.id)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="Visualizar DAMDFE"
                            onClick={() => void downloadMdfeDamdfe(draft.id)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </Button>
                          {draft.status === "DRAFT" && (
                            <Button
                              variant="outline"
                              size="sm"
                              title="Remover rascunho"
                              disabled={busyId === draft.id}
                              onClick={() => void handleDelete(draft.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
