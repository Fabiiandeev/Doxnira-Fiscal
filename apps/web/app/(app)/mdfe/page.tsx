"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, Route, ShieldAlert, Trash2 } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notify } from "@/components/toast-viewport";
import { ApiError } from "@/lib/api";
import { deleteMdfeDraft, listMdfeDrafts, type MdfeDraft } from "@/lib/services/mdfe-service";
import { formatDate } from "@/lib/utils";

export default function MdfePage() {
  const [drafts, setDrafts] = useState<MdfeDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
    setDeletingId(id);
    try {
      await deleteMdfeDraft(id);
      notify({ title: "Rascunho de MDF-e removido." });
      await loadDrafts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível remover o rascunho.";
      notify({ title: "Erro ao remover", description: msg, tone: "error" });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Documento de transporte (Mod. 58)"
        title="MDF-e"
        description="Gerencie os Manifestos Eletrônicos de Documentos Fiscais"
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
          <strong>Prevenção automática de cStat 663:</strong> ao vincular um veículo em um novo MDF-e para a mesma placa e UF de descarregamento, o sistema detecta e encerra automaticamente eventuais MDF-e anteriores ainda abertos.
        </div>
      </Card>

      {error && (
        <Card className="flex items-center gap-2 border-red-300 bg-red-50/60 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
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
                  <th className="px-4 py-3">Percurso (UF)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Atualizado em</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {drafts.map((draft) => (
                  <tr key={draft.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono">
                      {draft.series ?? 1} / {draft.number ?? "Rascunho"}
                    </td>
                    <td className="px-4 py-3">
                      {draft.loadingState || "—"} → {draft.unloadingState || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{draft.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      {draft.updatedAt ? formatDate(draft.updatedAt) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deletingId === draft.id}
                        onClick={() => void handleDelete(draft.id)}
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Remover
                      </Button>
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
