"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileDown,
  Info,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";

import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { NfeDocumentDetail } from "@/lib/nfe-types";
import { cn } from "@/lib/utils";

type UnifiedNoteStatus =
  | "RASCUNHO"
  | "AGUARDANDO_TRANSMISSAO"
  | "PROCESSANDO"
  | "AUTORIZADA"
  | "REJEITADA"
  | "CANCELADA"
  | "DENEGADA"
  | "CONTINGENCIA";

const MODELO_LABELS: Record<string, string> = {
  "55": "55 - NF-e Nota Fiscal Eletrônica",
  "65": "65 - NFC-e Nota Fiscal de Consumidor Eletrônica",
};

const FINALIDADE_LABELS: Record<string, string> = {
  "1": "Normal",
  "2": "Complementar",
  "3": "Ajuste",
  "4": "Devolução",
};

const OPERACAO_LABELS: Record<string, string> = {
  "0": "Entrada",
  "1": "Saída",
};

const STATUS_CONFIG: Record<
  UnifiedNoteStatus,
  { label: string; badgeClass: string; pulse?: boolean }
> = {
  RASCUNHO: {
    label: "RASCUNHO",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-700",
  },
  AGUARDANDO_TRANSMISSAO: {
    label: "AGUARDANDO TRANSMISSÃO",
    badgeClass: "border-blue-300 bg-blue-100 text-blue-800",
  },
  PROCESSANDO: {
    label: "PROCESSANDO",
    badgeClass: "border-amber-400 bg-amber-100 text-amber-900",
    pulse: true,
  },
  AUTORIZADA: {
    label: "AUTORIZADA",
    badgeClass: "border-emerald-300 bg-emerald-100 text-emerald-800",
  },
  REJEITADA: {
    label: "REJEITADA",
    badgeClass: "border-red-300 bg-red-100 text-red-800",
  },
  CANCELADA: {
    label: "CANCELADA",
    badgeClass: "border-red-950 bg-red-950 text-white",
  },
  DENEGADA: {
    label: "DENEGADA",
    badgeClass: "border-orange-500 bg-orange-600 text-white",
  },
  CONTINGENCIA: {
    label: "CONTINGÊNCIA",
    badgeClass: "border-purple-300 bg-purple-100 text-purple-800",
  },
};

export function resolveUnifiedStatus(note: NfeDocumentDetail): UnifiedNoteStatus {
  const raw = String(note.status || "RASCUNHO").toUpperCase();
  const isContingency = ["6", "7", "9"].includes(String(note.tpEmis || ""));
  if (raw === "AUTORIZADA") return "AUTORIZADA";
  if (raw === "REJEITADA") return "REJEITADA";
  if (raw === "CANCELADA" || raw === "INUTILIZADA") return "CANCELADA";
  if (raw === "DENEGADA") return "DENEGADA";
  if (isContingency) return "CONTINGENCIA";
  if (raw === "TRANSMITINDO" || raw === "PROCESSANDO_SEFAZ" || raw === "PROCESSANDO") {
    return "PROCESSANDO";
  }
  if (raw === "PRONTA_TRANSMISSAO" || raw === "EM_VALIDACAO" || raw === "AGUARDANDO_TRANSMISSAO") {
    return "AGUARDANDO_TRANSMISSAO";
  }
  return "RASCUNHO";
}

function formatDateTimePt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function findLogTime(note: NfeDocumentDetail, patterns: string[]): string | null {
  const logs = note.logs ?? [];
  const match = logs.find((entry) => {
    const action = String(entry.action || "").toLowerCase();
    return patterns.some((p) => action.includes(p));
  });
  return formatDateTimePt(match?.createdAt);
}

export interface NotaInfoStickyCardProps {
  note: NfeDocumentDetail;
  modelo: "55" | "65";
  tipoOperacao: string;
  finalidade: string;
  onOpenDanfe: () => void;
  onFixAndResend: () => void;
  fixing?: boolean;
}

export function NotaInfoStickyCard({
  note,
  modelo,
  tipoOperacao,
  finalidade,
  onOpenDanfe,
  onFixAndResend,
  fixing = false,
}: NotaInfoStickyCardProps) {
  const [rejectModalOpen, setRejectModalOpen] = useState(false);

  const unifiedStatus = resolveUnifiedStatus(note);
  const statusMeta = STATUS_CONFIG[unifiedStatus];
  const isProducao = note.ambiente === "1";
  const modeloLabel = MODELO_LABELS[modelo] || `${modelo} - Documento Fiscal`;
  const operacaoLabel = OPERACAO_LABELS[tipoOperacao] || "Saída";
  const finalidadeLabel = FINALIDADE_LABELS[finalidade] || "Normal";
  const protocol = note.authorization?.protocolo || note.sefazReturn?.protocolo || note.protocolo || null;
  const cStat = note.authorization?.cStat || note.sefazReturn?.cStat || note.cStat || null;
  const xMotivo = note.authorization?.xMotivo || note.sefazReturn?.xMotivo || note.xMotivo || null;
  const accessKey = note.chaveAcesso || null;
  const lastUpdated = formatDateTimePt(note.updatedAt) || "--";
  const isEmitted = unifiedStatus === "AUTORIZADA" || Boolean(protocol || accessKey);

  // Linha do tempo
  const createdAt =
    findLogTime(note, ["created", "draft"]) ||
    formatDateTimePt(note.dataEmissao);
  const validatedAt =
    formatDateTimePt(note.validations?.[0]?.validatedAt) ||
    findLogTime(note, ["validat"]);
  const transmittedAt =
    findLogTime(note, ["transmit", "send"]) ||
    formatDateTimePt(note.sefazReturn?.dhRecebto || note.sefazReturn?.createdAt);
  const finalAt =
    formatDateTimePt(note.authorization?.dataAutorizacao) ||
    (unifiedStatus === "AUTORIZADA" || unifiedStatus === "REJEITADA" || unifiedStatus === "CANCELADA" || unifiedStatus === "DENEGADA"
      ? formatDateTimePt(note.sefazReturn?.dhRecebto || note.updatedAt)
      : null);

  const finalLabel =
    unifiedStatus === "REJEITADA"
      ? "Rejeitada em"
      : unifiedStatus === "CANCELADA"
        ? "Cancelada em"
        : unifiedStatus === "DENEGADA"
          ? "Denegada em"
          : "Autorizada em";

  async function handleCopyKey() {
    if (!accessKey) return;
    try {
      await navigator.clipboard.writeText(accessKey);
      notify({ title: "Chave de acesso copiada", description: accessKey, tone: "success" });
    } catch {
      notify({ title: "Não foi possível copiar automaticamente", description: accessKey, tone: "info" });
    }
  }

  return (
    <>
      <section
        aria-label="Informações da Nota"
        className="sticky top-0 z-20 max-w-full overflow-x-clip border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90 shadow-sm"
      >
        <div className="space-y-1.5 px-3 py-2 sm:space-y-2.5 sm:px-4 sm:py-3 md:px-5">
          {/* Linha principal: título, modelo, série/número, operação, finalidade, ambiente e status */}
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-subtle sm:text-[11px]">
                Informações da Nota
              </span>
              <span className="inline-flex max-w-full items-center truncate rounded-lg border border-line bg-muted/60 px-2 py-0.5 text-[11px] font-extrabold text-ink sm:px-2.5 sm:py-1 sm:text-xs">
                {modeloLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-0.5 text-[11px] font-bold text-ink sm:px-2.5 sm:py-1 sm:text-xs">
                <span className="text-subtle">Série:</span> {note.serie ?? (modelo === "65" ? 1 : 1)}
                <span className="mx-1 text-line">|</span>
                <span className="text-subtle">Nº:</span>{" "}
                <span className="font-mono">
                  {note.numero ? String(note.numero).padStart(9, "0") : "Automático"}
                </span>
              </span>
              <span className="inline-flex items-center rounded-lg border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-ink sm:px-2.5 sm:py-1 sm:text-xs">
                {operacaoLabel} · {finalidadeLabel}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:px-3 sm:py-1 sm:text-[11px]",
                  isProducao
                    ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                    : "border-orange-300 bg-orange-100 text-orange-800",
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isProducao ? "bg-emerald-600" : "bg-orange-500",
                  )}
                />
                {isProducao ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}
              </span>
            </div>

            {/* Badge grande de status + última atualização */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <div
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-extrabold tracking-wide sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs",
                  statusMeta.badgeClass,
                  statusMeta.pulse && "animate-pulse",
                )}
              >
                {unifiedStatus === "AUTORIZADA" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : unifiedStatus === "REJEITADA" || unifiedStatus === "DENEGADA" ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                ) : unifiedStatus === "PROCESSANDO" ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Clock className="h-4 w-4 shrink-0" />
                )}
                <span>{statusMeta.label}</span>
              </div>
              <span className="text-[11px] font-medium text-subtle whitespace-nowrap">
                Atualizada: {lastUpdated}
              </span>
            </div>
          </div>

          {/* Avisos contextuais por status */}
          {unifiedStatus === "RASCUNHO" && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
              <Info className="h-4 w-4 shrink-0 text-slate-500" />
              <span>Você está em Rascunho — ainda não foi transmitida para SEFAZ.</span>
              {isProducao && (
                <span className="ml-auto inline-flex items-center gap-1 font-bold text-emerald-800">
                  <ShieldAlert className="h-3.5 w-3.5" /> Ambiente de Produção ativo: confirme os dados antes de transmitir.
                </span>
              )}
            </div>
          )}

          {unifiedStatus === "REJEITADA" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span className="font-bold">
                  Rejeição SEFAZ{cStat ? ` (cStat ${cStat})` : ""}:
                </span>
                <span className="truncate">{xMotivo || "Verifique o retorno detalhado da SEFAZ."}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 border-red-300 bg-white text-xs text-red-700 hover:bg-red-100"
                  onClick={() => setRejectModalOpen(true)}
                >
                  Ver motivo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="lime"
                  className="h-7 text-xs"
                  onClick={onFixAndResend}
                  disabled={fixing}
                >
                  <Wrench className="h-3.5 w-3.5" />
                  {fixing ? "Corrigindo..." : "Corrigir e Reenviar"}
                </Button>
              </div>
            </div>
          )}

          {(unifiedStatus === "CANCELADA" || unifiedStatus === "DENEGADA") && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
              <span>
                {unifiedStatus === "CANCELADA" ? "Nota Cancelada" : "Uso Denegado pela SEFAZ"}
                {protocol ? ` · Protocolo: ${protocol}` : ""}
                {xMotivo ? ` · ${xMotivo}` : ""}
              </span>
            </div>
          )}

          {/* Dados da emissão (protocolo, chave de acesso 44 dígitos + copiar, DANFE) */}
          {isEmitted && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
              {protocol && (
                <span>
                  <strong className="font-bold">Protocolo:</strong>{" "}
                  <span className="font-mono">{protocol}</span>
                  {note.authorization?.dataAutorizacao && (
                    <span className="ml-1 text-emerald-800">
                      ({formatDateTimePt(note.authorization.dataAutorizacao)})
                    </span>
                  )}
                </span>
              )}
              {accessKey && (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <strong className="font-bold shrink-0">Chave (44):</strong>
                  <span className="font-mono text-[11px] break-all">{accessKey}</span>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    title="Copiar chave de acesso"
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Copy className="h-3 w-3" /> Copiar
                  </button>
                </span>
              )}
              {unifiedStatus === "AUTORIZADA" && (
                <button
                  type="button"
                  onClick={onOpenDanfe}
                  className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[11px] font-bold text-white hover:bg-emerald-800"
                >
                  <FileDown className="h-3.5 w-3.5" /> Abrir DANFE
                </button>
              )}
            </div>
          )}

          {/* Linha do tempo da nota */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line/70 pt-1.5 text-[10px] text-subtle sm:gap-x-3 sm:pt-2 sm:text-[11px]">
            <TimelineStep label="Criada em" value={createdAt} done={Boolean(createdAt)} />
            <span className="text-line">→</span>
            <TimelineStep label="Validada em" value={validatedAt} done={Boolean(validatedAt)} />
            <span className="text-line">→</span>
            <TimelineStep label="Transmitida em" value={transmittedAt} done={Boolean(transmittedAt)} />
            <span className="text-line">→</span>
            <TimelineStep
              label={finalLabel}
              value={finalAt}
              done={Boolean(finalAt)}
              tone={
                unifiedStatus === "REJEITADA" || unifiedStatus === "CANCELADA" || unifiedStatus === "DENEGADA"
                  ? "danger"
                  : unifiedStatus === "AUTORIZADA"
                    ? "success"
                    : "neutral"
              }
            />
          </div>
        </div>
      </section>

      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent>
          <DialogTitle>Motivo da Rejeição SEFAZ</DialogTitle>
          <DialogDescription>
            Detalhes retornados pela SEFAZ para a nota {note.numero ? String(note.numero).padStart(9, "0") : note.id}.
          </DialogDescription>
          <div className="mt-4 space-y-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950">
            <p>
              <strong>Código (cStat):</strong> <span className="font-mono">{cStat || "Não informado"}</span>
            </p>
            <p>
              <strong>Motivo (xMotivo):</strong> {xMotivo || "Sem descrição retornada pela SEFAZ."}
            </p>
            {protocol && (
              <p>
                <strong>Protocolo/Recibo:</strong> <span className="font-mono">{protocol}</span>
              </p>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectModalOpen(false)}>
              Fechar
            </Button>
            <Button
              variant="lime"
              onClick={() => {
                setRejectModalOpen(false);
                onFixAndResend();
              }}
              disabled={fixing}
            >
              <Wrench className="h-4 w-4" /> Corrigir e Reenviar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TimelineStep({
  label,
  value,
  done,
  tone = "neutral",
}: {
  label: string;
  value: string | null;
  done: boolean;
  tone?: "neutral" | "success" | "danger";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        done
          ? tone === "danger"
            ? "font-bold text-red-700"
            : tone === "success"
              ? "font-bold text-emerald-700"
              : "font-semibold text-ink"
          : "text-subtle/80",
      )}
    >
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          done
            ? tone === "danger"
              ? "bg-red-500"
              : tone === "success"
                ? "bg-emerald-500"
                : "bg-ink"
            : "bg-line",
        )}
      />
      <span>{label}:</span>
      <span className="font-mono">{value || "Pendente"}</span>
    </span>
  );
}
