"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Route, ShieldAlert, Truck } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { notify } from "@/components/toast-viewport";
import { ApiError } from "@/lib/api";
import {
  addMdfeVehicle,
  createMdfeDraft,
  type MdfeAntiCstat663Result,
  type MdfeDraft,
} from "@/lib/services/mdfe-service";

export default function EmitirMdfePage() {
  const [loadingState, setLoadingState] = useState("SP");
  const [unloadingState, setUnloadingState] = useState("RJ");
  const [totalCargoValue, setTotalCargoValue] = useState("1000.00");
  const [totalGrossWeight, setTotalGrossWeight] = useState("500.00");
  const [plate, setPlate] = useState("");
  const [rntrc, setRntrc] = useState("");
  const [vehicleUf, setVehicleUf] = useState("SP");

  const [draft, setDraft] = useState<MdfeDraft | null>(null);
  const [antiCstat663, setAntiCstat663] = useState<MdfeAntiCstat663Result | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatIssues = (err: unknown): string => {
    if (err instanceof ApiError) {
      const list = Array.isArray(err.issues) ? err.issues : [];
      const details = list
        .map((item) => (typeof item === "string" ? item : String((item as Record<string, unknown>)?.message ?? "")))
        .filter(Boolean);
      return details.length > 0 ? `${err.message}: ${details.join("; ")}` : err.message;
    }
    return err instanceof Error ? err.message : "Erro ao processar MDF-e.";
  };

  const handleCreateDraft = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await createMdfeDraft({
        loadingState: loadingState.trim().toUpperCase(),
        unloadingState: unloadingState.trim().toUpperCase(),
        modal: "1",
        emitterType: "1",
        totalCargoValue: Number(totalCargoValue) || 0,
        totalGrossWeight: Number(totalGrossWeight) || 0,
      });
      setDraft(created);
      notify({ title: "Rascunho de MDF-e criado com sucesso." });
    } catch (err) {
      const msg = formatIssues(err);
      setError(msg);
      notify({ title: "Erro ao criar MDF-e", description: msg, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddVehicle = async () => {
    if (!draft) return;
    setSubmitting(true);
    setError(null);
    setAntiCstat663(null);
    try {
      const vehicle = await addMdfeVehicle(draft.id, {
        plate: plate.trim().toUpperCase(),
        rntrc: rntrc.trim() || undefined,
        uf: vehicleUf.trim().toUpperCase(),
      });
      if (vehicle.antiCstat663?.conflictDetected) {
        setAntiCstat663(vehicle.antiCstat663);
        notify({
          title: "Encerramento automático aplicado (prevenção cStat 663)",
          description:
            vehicle.antiCstat663.message ||
            "MDF-e anterior aberto para a mesma placa/UF foi encerrado automaticamente.",
        });
      } else {
        notify({ title: "Veículo vinculado ao MDF-e." });
      }
    } catch (err) {
      const msg = formatIssues(err);
      setError(msg);
      notify({ title: "Erro ao vincular veículo", description: msg, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Emissão (Mod. 58)"
        title="Emitir MDF-e"
        description="Crie o rascunho de MDF-e e vincule veículo com proteção automática contra cStat 663."
        icon={Route}
        action={
          <Button asChild variant="outline">
            <Link href="/mdfe">Voltar à listagem</Link>
          </Button>
        }
      />

      {error && (
        <Card className="flex items-center gap-2 border-red-300 bg-red-50/60 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {antiCstat663?.conflictDetected && (
        <Card className="flex items-start gap-3 border-amber-300 bg-amber-50/80 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-bold">Encerramento automático de MDF-e anterior (prevenção cStat 663)</div>
            <p className="mt-1">
              {antiCstat663.message ||
                `Detectamos MDF-e anterior aberto para a placa ${plate.toUpperCase()} / UF ${unloadingState.toUpperCase()}. O encerramento automático foi aplicado para evitar rejeição cStat 663.`}
            </p>
          </div>
        </Card>
      )}

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-bold">1. Dados do Manifesto</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-subtle">UF Carregamento</label>
            <Input value={loadingState} onChange={(e) => setLoadingState(e.target.value)} maxLength={2} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-subtle">UF Descarregamento</label>
            <Input value={unloadingState} onChange={(e) => setUnloadingState(e.target.value)} maxLength={2} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-subtle">Valor Total da Carga (R$)</label>
            <Input value={totalCargoValue} onChange={(e) => setTotalCargoValue(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-subtle">Peso Bruto Total (kg)</label>
            <Input value={totalGrossWeight} onChange={(e) => setTotalGrossWeight(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="lime" disabled={submitting} onClick={() => void handleCreateDraft()}>
            {submitting ? "Salvando..." : draft ? "Criar Novo Rascunho" : "Criar Rascunho de MDF-e"}
          </Button>
          {draft && (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Rascunho ativo: <code className="font-mono text-xs">{draft.id}</code>
            </span>
          )}
        </div>
      </Card>

      {draft && (
        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-subtle" />
            <h2 className="text-base font-bold">2. Vincular Veículo (com verificação anti-cStat 663)</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Placa</label>
              <Input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="ABC1D23" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">RNTRC (opcional)</label>
              <Input value={rntrc} onChange={(e) => setRntrc(e.target.value)} placeholder="8 dígitos" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">UF do Veículo</label>
              <Input value={vehicleUf} onChange={(e) => setVehicleUf(e.target.value)} maxLength={2} />
            </div>
          </div>
          <Button variant="lime" disabled={submitting || !plate.trim()} onClick={() => void handleAddVehicle()}>
            {submitting ? "Vinculando..." : "Vincular Veículo e Verificar MDF-e Aberto"}
          </Button>
        </Card>
      )}
    </div>
  );
}
