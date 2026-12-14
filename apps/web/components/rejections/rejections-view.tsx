"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Wrench } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { notify } from "@/components/toast-viewport";
import { ApiError, apiFetch, getCompanyId } from "@/lib/api";
import { formatDate } from "@/lib/utils";

type RejectedNfeItem = {
  id: string;
  numero?: string | number | null;
  number?: string | number | null;
  chaveAcesso?: string | null;
  accessKey?: string | null;
  cStat?: string | number | null;
  codigoRejeicao?: string | number | null;
  xMotivo?: string | null;
  message?: string | null;
  motivoRejeicao?: string | null;
  status?: string | null;
  tpEmis?: string | null;
  selfHealed?: boolean;
  updatedAt?: string | null;
};

function formatApiErrorDetails(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const rawIssues = Array.isArray(err.issues) ? err.issues : Array.isArray(err.details) ? err.details : [];
    const issueLines = rawIssues
      .map((issue) => {
        if (typeof issue === "string") return issue;
        if (issue && typeof issue === "object") {
          const rec = issue as Record<string, unknown>;
          return String(rec.message || rec.description || rec.error || rec.code || "");
        }
        return "";
      })
      .filter(Boolean);
    return issueLines.length > 0 ? `${err.message} (${issueLines.join("; ")})` : err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

function getContingencyLabel(tpEmis?: string | null): string | null {
  if (tpEmis === "6") return "Contingência SVC-AN";
  if (tpEmis === "7") return "Contingência SVC-RS";
  if (tpEmis === "9") return "Contingência Offline NFC-e";
  return null;
}

function normalizeItems(payload: unknown): RejectedNfeItem[] {
  if (Array.isArray(payload)) return payload as RejectedNfeItem[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data as RejectedNfeItem[];
    if (Array.isArray(record.items)) return record.items as RejectedNfeItem[];
  }
  return [];
}

export function RejectionsView() {
  const [items, setItems] = useState<RejectedNfeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const [busyAction, setBusyAction] = useState<Record<string, "validate" | "auto-fix" | undefined>>({});

  const loadRejections = useCallback(async () => {
    const companyId = getCompanyId();
    if (!companyId) {
      setItems([]);
      setError("Selecione uma empresa para consultar as rejeições.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch<unknown>(`/companies/${companyId}/nfe?status=REJEITADA`);
      setItems(normalizeItems(response));
    } catch (err) {
      const message = formatApiErrorDetails(err, "Erro ao carregar NF-es rejeitadas.");
      setError(message);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRejections();
  }, [loadRejections]);

  const handleValidate = async (id: string) => {
    const companyId = getCompanyId();
    if (!companyId) {
      notify({ title: "Selecione uma empresa.", tone: "error" });
      return;
    }
    setBusyAction((prev) => ({ ...prev, [id]: "validate" }));
    try {
      await apiFetch(`/companies/${companyId}/nfe/${id}/validate`, { method: "POST" });
      notify({ title: "NF-e revalidada com sucesso." });
      await loadRejections();
    } catch (err) {
      const message = formatApiErrorDetails(err, "Falha ao revalidar NF-e.");
      notify({ title: "Erro ao revalidar", description: message, tone: "error" });
    } finally {
      setBusyAction((prev) => ({ ...prev, [id]: undefined }));
    }
  };

  const handleAutoFix = async (id: string) => {
    const companyId = getCompanyId();
    if (!companyId) {
      notify({ title: "Selecione uma empresa.", tone: "error" });
      return;
    }
    setBusyAction((prev) => ({ ...prev, [id]: "auto-fix" }));
    try {
      await apiFetch(`/companies/${companyId}/nfe/${id}/auto-fix`, { method: "POST" });
      notify({ title: "Autocorreção aplicada na NF-e." });
      await loadRejections();
    } catch (err) {
      const message = formatApiErrorDetails(err, "Falha ao corrigir NF-e.");
      notify({ title: "Erro ao corrigir", description: message, tone: "error" });
    } finally {
      setBusyAction((prev) => ({ ...prev, [id]: undefined }));
    }
  };

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) => {
      const numero = String(item.numero ?? item.number ?? "").toLowerCase();
      const chave = String(item.chaveAcesso ?? item.accessKey ?? "").toLowerCase();
      const cStat = String(item.cStat ?? item.codigoRejeicao ?? "").toLowerCase();
      const xMotivo = String(item.xMotivo ?? item.message ?? item.motivoRejeicao ?? "").toLowerCase();
      return (
        numero.includes(term) ||
        chave.includes(term) ||
        cStat.includes(term) ||
        xMotivo.includes(term)
      );
    });
  }, [items, search]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">Rejeições</h1>
          <p className="text-sm text-subtle">Notas fiscais rejeitadas pela SEFAZ</p>
        </div>
        <Button variant="lime" onClick={() => void loadRejections()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </Button>
      </div>

      <Card className="p-4">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por número, chave de acesso, cStat ou motivo..."
          className="max-w-md"
        />
      </Card>

      {error && (
        <Card className="flex items-center gap-2 border-red-300 bg-red-50/60 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-subtle">Carregando rejeições da SEFAZ...</div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-subtle">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            <p>Nenhuma NF-e rejeitada encontrada.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-muted/50 text-xs font-bold uppercase text-subtle">
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Chave de Acesso</th>
                  <th className="px-4 py-3">cStat</th>
                  <th className="px-4 py-3">Motivo (xMotivo)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Atualizado em</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredItems.map((item) => {
                  const numero = item.numero ?? item.number ?? "-";
                  const chave = item.chaveAcesso ?? item.accessKey ?? "-";
                  const cStat = item.cStat ?? item.codigoRejeicao ?? "-";
                  const xMotivo = item.xMotivo ?? item.message ?? item.motivoRejeicao ?? "Motivo não informado";
                  const status = item.status ?? "REJEITADA";
                  const contingencyLabel = getContingencyLabel(item.tpEmis);
                  const isBusy = Boolean(busyAction[item.id]);

                  return (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-sm">{String(numero)}</td>
                      <td className="px-4 py-3 font-mono text-xs">{String(chave)}</td>
                      <td className="px-4 py-3">
                        <Badge variant="destructive">{String(cStat)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm">{xMotivo}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{status}</Badge>
                          {item.selfHealed && (
                            <Badge variant="secondary">Autocorrigida</Badge>
                          )}
                          {contingencyLabel && (
                            <Badge variant="secondary">{contingencyLabel}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {item.updatedAt ? formatDate(item.updatedAt) : "-"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleValidate(item.id)}
                          >
                            <RefreshCw className="mr-1 h-3.5 w-3.5" />
                            Revalidar
                          </Button>
                          <Button
                            variant="lime"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleAutoFix(item.id)}
                          >
                            <Wrench className="mr-1 h-3.5 w-3.5" />
                            Corrigir
                          </Button>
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
