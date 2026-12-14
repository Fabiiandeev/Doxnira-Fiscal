"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Plus,
  Route,
  Shield,
  ShieldAlert,
  Trash2,
  Truck,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { notify } from "@/components/toast-viewport";
import { ApiError } from "@/lib/api";
import {
  addMdfeDriver,
  addMdfeFiscalDocument,
  addMdfeInsurance,
  addMdfeVehicle,
  createMdfeDraft,
  runMdfePreflight,
  setMdfeRouteStates,
  updateMdfeDraft,
  type MdfeAntiCstat663Result,
  type MdfeDraft,
  type MdfePreflightResult,
} from "@/lib/services/mdfe-service";

const BR_UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

const BR_UF_NEIGHBORS: Record<string, string[]> = {
  AC: ["AM", "RO"], AL: ["BA", "PE", "SE"], AP: ["PA"], AM: ["AC", "MT", "PA", "RO", "RR"],
  BA: ["AL", "ES", "GO", "MG", "PE", "PI", "SE", "TO"], CE: ["PB", "PE", "PI", "RN"],
  DF: ["GO", "MG"], ES: ["BA", "MG", "RJ"], GO: ["BA", "DF", "MG", "MS", "MT", "TO"],
  MA: ["PA", "PI", "TO"], MT: ["AM", "GO", "MS", "PA", "RO", "TO"],
  MS: ["GO", "MG", "MT", "PR", "SP"], MG: ["BA", "DF", "ES", "GO", "MS", "RJ", "SP"],
  PA: ["AM", "AP", "MA", "MT", "RR", "TO"], PB: ["CE", "PE", "RN"], PR: ["MS", "SC", "SP"],
  PE: ["AL", "BA", "CE", "PB", "PI"], PI: ["BA", "CE", "MA", "PE", "TO"],
  RJ: ["ES", "MG", "SP"], RN: ["CE", "PB"], RS: ["SC"], RO: ["AC", "AM", "MT"],
  RR: ["AM", "PA"], SC: ["PR", "RS"], SP: ["MG", "MS", "PR", "RJ"],
  SE: ["AL", "BA"], TO: ["BA", "GO", "MA", "MT", "PA", "PI"],
};

function validateAccessKeyMod11(raw: string): { valid: boolean; key: string; model: string; reason?: string } {
  const key = raw.replace(/\D/g, "");
  if (key.length !== 44) return { valid: false, key, model: "", reason: "Chave deve conter exatamente 44 dígitos." };
  const model = key.slice(20, 22);
  if (!["55", "57"].includes(model)) return { valid: false, key, model, reason: `Modelo ${model} inválido (aceito: 55 NF-e ou 57 CT-e).` };
  let weight = 2;
  let sum = 0;
  for (let i = 42; i >= 0; i -= 1) {
    sum += Number(key[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  const dv = rem === 0 || rem === 1 ? "0" : String(11 - rem);
  if (key[43] !== dv) return { valid: false, key, model, reason: `DV Módulo 11 inválido (esperado ${dv}).` };
  return { valid: true, key, model };
}

type LocalDoc = { accessKey: string; documentType: "NFE" | "CTE"; documentValue: number; grossWeight: number };
type LocalTrailer = { plate: string; renavam: string; tareWeight: string; capacityKg: string; plateState: string };

export default function EmitirMdfePage() {
  const [activeTab, setActiveTab] = useState<1 | 2 | 3 | 4>(1);
  const [draft, setDraft] = useState<MdfeDraft | null>(null);
  const [antiCstat663, setAntiCstat663] = useState<MdfeAntiCstat663Result | null>(null);
  const [preflight, setPreflight] = useState<MdfePreflightResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Aba 1: Rota & Percurso
  const [loadingState, setLoadingState] = useState("SP");
  const [unloadingState, setUnloadingState] = useState("RJ");
  const [loadingCityCode, setLoadingCityCode] = useState("3550308");
  const [unloadingCityCode, setUnloadingCityCode] = useState("3304557");
  const [routeStates, setRouteStates] = useState<string[]>([]);
  const [cargoUnit, setCargoUnit] = useState<"01" | "02">("01");

  // Aba 2: Documentos Vinculados (infDoc)
  const [docs, setDocs] = useState<LocalDoc[]>([]);
  const [newKey, setNewKey] = useState("");
  const [newDocValue, setNewDocValue] = useState("1000.00");
  const [newDocWeight, setNewDocWeight] = useState("500.00");
  const [keyError, setKeyError] = useState<string | null>(null);

  // Aba 3: Modal Rodoviário & Condutor
  const [rntrc, setRntrc] = useState("");
  const [plate, setPlate] = useState("");
  const [renavam, setRenavam] = useState("");
  const [tareWeight, setTareWeight] = useState("7500");
  const [capacityKg, setCapacityKg] = useState("15000");
  const [vehicleUf, setVehicleUf] = useState("SP");
  const [driverCpf, setDriverCpf] = useState("");
  const [driverName, setDriverName] = useState("");
  const [trailers, setTrailers] = useState<LocalTrailer[]>([]);
  const [ciotCode, setCiotCode] = useState("");
  const [ciotDoc, setCiotDoc] = useState("");
  const [valePedSupplierCnpj, setValePedSupplierCnpj] = useState("");
  const [valePedPayerDoc, setValePedPayerDoc] = useState("");
  const [valePedValue, setValePedValue] = useState("");

  // Aba 4: Seguro & Produto Predominante
  const [respSeg, setRespSeg] = useState<"1" | "2">("1");
  const [insurerName, setInsurerName] = useState("");
  const [insurerCnpj, setInsurerCnpj] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [endorsementNumber, setEndorsementNumber] = useState("");
  const [tpCarga, setTpCarga] = useState("05");
  const [xProd, setXProd] = useState("");
  const [cEAN, setCEAN] = useState("SEM GTIN");
  const [ncm, setNcm] = useState("");
  const [cepCarrega, setCepCarrega] = useState("");
  const [cepDescarrega, setCepDescarrega] = useState("");

  const needsRouteStates = useMemo(() => {
    const a = loadingState.trim().toUpperCase();
    const b = unloadingState.trim().toUpperCase();
    if (!a || !b || a === b) return false;
    return !(BR_UF_NEIGHBORS[a] || []).includes(b);
  }, [loadingState, unloadingState]);

  const totals = useMemo(() => {
    const qNFe = docs.filter((d) => d.documentType === "NFE").length;
    const qCTe = docs.filter((d) => d.documentType === "CTE").length;
    const vCarga = docs.reduce((acc, d) => acc + d.documentValue, 0);
    const qCarga = docs.reduce((acc, d) => acc + d.grossWeight, 0);
    return { qNFe, qCTe, vCarga, qCarga };
  }, [docs]);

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

  const toggleRouteUf = (uf: string) => {
    if (uf === loadingState || uf === unloadingState) return;
    setRouteStates((prev) => (prev.includes(uf) ? prev.filter((item) => item !== uf) : [...prev, uf]));
  };

  const handleSaveRouteAndDraft = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        loadingState: loadingState.trim().toUpperCase(),
        unloadingState: unloadingState.trim().toUpperCase(),
        loadingCityCode: loadingCityCode.replace(/\D/g, "") || undefined,
        modal: "1",
        issuerType: "1",
        carrierType: "1",
        cargoUnit,
        totalCargoValue: totals.vCarga || 0,
        totalGrossWeight: totals.qCarga || 0,
      };
      const activeDraft = draft
        ? (await updateMdfeDraft(draft.id, payload), draft)
        : await createMdfeDraft(payload);
      setDraft(activeDraft);
      if (routeStates.length > 0) {
        await setMdfeRouteStates(activeDraft.id, routeStates);
      }
      notify({ title: draft ? "Rota e percurso atualizados." : "Rascunho de MDF-e criado com sucesso." });
      setActiveTab(2);
    } catch (err) {
      const msg = formatIssues(err);
      setError(msg);
      notify({ title: "Erro na rota/percurso", description: msg, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddLocalDoc = async () => {
    setKeyError(null);
    const check = validateAccessKeyMod11(newKey);
    if (!check.valid) {
      setKeyError(check.reason || "Chave inválida.");
      return;
    }
    if (docs.some((d) => d.accessKey === check.key)) {
      setKeyError("Chave já vinculada a este MDF-e (evita cStat 665).");
      return;
    }
    const newDoc: LocalDoc = {
      accessKey: check.key,
      documentType: check.model === "57" ? "CTE" : "NFE",
      documentValue: Number(newDocValue) || 0,
      grossWeight: Number(newDocWeight) || 0,
    };
    if (draft) {
      try {
        await addMdfeFiscalDocument(draft.id, {
          accessKey: newDoc.accessKey,
          documentType: newDoc.documentType,
          documentValue: newDoc.documentValue,
          grossWeight: newDoc.grossWeight,
          unloadingCityCode: unloadingCityCode.replace(/\D/g, "") || undefined,
        });
      } catch (err) {
        setKeyError(formatIssues(err));
        return;
      }
    }
    setDocs((prev) => [...prev, newDoc]);
    setNewKey("");
    notify({ title: `${newDoc.documentType} vinculada ao MDF-e.` });
  };

  const handleSaveRodo = async () => {
    if (!draft) {
      setError("Salve primeiro a Aba 1 (Rota & Percurso) para criar o rascunho.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setAntiCstat663(null);
    try {
      const vehicle = await addMdfeVehicle(draft.id, {
        vehicleRole: "TRACAO",
        plate: plate.trim().toUpperCase(),
        rntrc: rntrc.replace(/\D/g, "") || undefined,
        renavam: renavam.replace(/\D/g, "") || undefined,
        tareWeight: Number(tareWeight) || undefined,
        capacityKg: Number(capacityKg) || undefined,
        plateState: vehicleUf.trim().toUpperCase(),
      });
      if (vehicle.antiCstat663?.conflictDetected) {
        setAntiCstat663(vehicle.antiCstat663);
        notify({
          title: "Encerramento automático aplicado (prevenção cStat 663)",
          description: `${vehicle.antiCstat663.autoClosedCount ?? 1} MDF-e anterior aberto encerrado automaticamente.`,
        });
      }
      for (const t of trailers) {
        if (t.plate.trim()) {
          await addMdfeVehicle(draft.id, {
            vehicleRole: "REBOQUE",
            plate: t.plate.trim().toUpperCase(),
            renavam: t.renavam.replace(/\D/g, "") || undefined,
            tareWeight: Number(t.tareWeight) || undefined,
            capacityKg: Number(t.capacityKg) || undefined,
            plateState: t.plateState.trim().toUpperCase(),
          });
        }
      }
      if (driverCpf.trim() && driverName.trim()) {
        await addMdfeDriver(draft.id, { cpf: driverCpf.replace(/\D/g, ""), name: driverName.trim() });
      }
      if (ciotCode.trim() || valePedSupplierCnpj.trim()) {
        await updateMdfeDraft(draft.id, {
          ciotJson: ciotCode.trim() ? [{ CIOT: ciotCode.replace(/\D/g, ""), document: ciotDoc.replace(/\D/g, "") }] : undefined,
          valePedJson: valePedSupplierCnpj.trim()
            ? [{ CNPJForn: valePedSupplierCnpj.replace(/\D/g, ""), CNPJPg: valePedPayerDoc.replace(/\D/g, ""), vValePed: Number(valePedValue) || 0 }]
            : undefined,
        });
      }
      notify({ title: "Modal rodoviário e condutor salvos." });
      setActiveTab(4);
    } catch (err) {
      const msg = formatIssues(err);
      setError(msg);
      notify({ title: "Erro no modal rodoviário", description: msg, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSeguroAndPreflight = async () => {
    if (!draft) {
      setError("Salve primeiro a Aba 1 para criar o rascunho.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (insurerCnpj.trim() && policyNumber.trim()) {
        await addMdfeInsurance(draft.id, {
          responsibleType: respSeg,
          insurerName: insurerName.trim() || "Seguradora",
          insurerCnpj: insurerCnpj.replace(/\D/g, ""),
          policyNumber: policyNumber.trim(),
          nAver: endorsementNumber.trim(),
        });
      }
      await updateMdfeDraft(draft.id, {
        totalCargoValue: totals.vCarga || 0,
        totalGrossWeight: totals.qCarga || 0,
        prodPredJson: xProd.trim()
          ? {
              tpCarga,
              xProd: xProd.trim(),
              cEAN: cEAN.trim() || "SEM GTIN",
              NCM: ncm.replace(/\D/g, ""),
              infLotacao: { CEP: cepCarrega.replace(/\D/g, ""), CEPDescarrega: cepDescarrega.replace(/\D/g, "") },
            }
          : undefined,
      });
      const check = await runMdfePreflight(draft.id);
      setPreflight(check);
      notify({
        title: check.isValid ? "MDF-e validado no Pre-flight (0 bloqueios)!" : "Pre-flight encontrou pendências",
        tone: check.isValid ? "success" : "error",
      });
    } catch (err) {
      const msg = formatIssues(err);
      setError(msg);
      notify({ title: "Erro ao salvar seguro/preflight", description: msg, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Emissão (Mod. 58 — Leiaute 3.00a+)"
        title="Emitir MDF-e"
        description="Formulário completo em 4 abas com validação de fronteiras (cStat 662), Módulo 11, anti-cStat 663 e Pre-flight SEFAZ."
        icon={Route}
        action={
          <Button asChild variant="outline">
            <Link href="/mdfe">Voltar à listagem</Link>
          </Button>
        }
      />

      {/* Navegação das 4 Abas */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          { id: 1 as const, label: "1. Rota & Percurso", icon: Route },
          { id: 2 as const, label: `2. Documentos (${docs.length})`, icon: FileText },
          { id: 3 as const, label: "3. Rodoviário & Condutor", icon: Truck },
          { id: 4 as const, label: "4. Seguro & Prod. Pred.", icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                active ? "border-lime-600 bg-lime-50 text-lime-900" : "border-line bg-card text-subtle hover:bg-muted/40"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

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
              {antiCstat663.autoClosedCount ?? 1} MDF-e anterior aberto para a placa {plate.toUpperCase()} / UF {unloadingState.toUpperCase()} foi encerrado automaticamente.
            </p>
          </div>
        </Card>
      )}

      {/* ABA 1: ROTA & PERCURSO */}
      {activeTab === 1 && (
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-bold">1. Rota & Percurso (infPercurso)</h2>
          <div className="grid gap-3 md:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">UF Carregamento (UFIni)</label>
              <select className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm" value={loadingState} onChange={(e) => setLoadingState(e.target.value)}>
                {BR_UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">UF Descarregamento (UFFim)</label>
              <select className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm" value={unloadingState} onChange={(e) => setUnloadingState(e.target.value)}>
                {BR_UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Município Carreg. (IBGE 7)</label>
              <Input value={loadingCityCode} onChange={(e) => setLoadingCityCode(e.target.value)} maxLength={7} placeholder="3550308" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Município Descarreg. (IBGE 7)</label>
              <Input value={unloadingCityCode} onChange={(e) => setUnloadingCityCode(e.target.value)} maxLength={7} placeholder="3304557" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Unidade Peso (cUnid)</label>
              <select className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm" value={cargoUnit} onChange={(e) => setCargoUnit(e.target.value as "01" | "02")}>
                <option value="01">01 - KG</option>
                <option value="02">02 - TON</option>
              </select>
            </div>
          </div>

          {needsRouteStates && routeStates.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Alerta de Fronteira (cStat 662):</strong> {loadingState} e {unloadingState} não fazem divisa geográfica direta. Selecione abaixo as UFs intermediárias do percurso (sem incluir {loadingState} nem {unloadingState}).
              </span>
            </div>
          )}

          <div>
            <label className="mb-2 block text-xs font-semibold text-subtle">UFs de Percurso (infPercurso) — clique para selecionar na ordem</label>
            <div className="flex flex-wrap gap-1.5">
              {BR_UFS.map((uf) => {
                const disabled = uf === loadingState || uf === unloadingState;
                const selected = routeStates.includes(uf);
                return (
                  <button
                    key={uf}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleRouteUf(uf)}
                    className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                      disabled
                        ? "cursor-not-allowed border-line bg-muted/30 text-muted-foreground opacity-40"
                        : selected
                          ? "border-lime-600 bg-lime-600 text-white"
                          : "border-line bg-background hover:bg-muted/50"
                    }`}
                  >
                    {uf}
                  </button>
                );
              })}
            </div>
            {routeStates.length > 0 && (
              <p className="mt-2 text-xs text-subtle">
                Percurso selecionado: <strong>{loadingState} → {routeStates.join(" → ")} → {unloadingState}</strong>
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button variant="lime" disabled={submitting} onClick={() => void handleSaveRouteAndDraft()}>
              {submitting ? "Salvando..." : "Salvar Rota e Avançar"}
            </Button>
            {draft && (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Rascunho: <code className="font-mono">{draft.id}</code>
              </span>
            )}
          </div>
        </Card>
      )}

      {/* ABA 2: DOCUMENTOS VINCULADOS (infDoc) */}
      {activeTab === 2 && (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">2. Documentos Vinculados (infDoc — NF-e / CT-e)</h2>
            <div className="flex gap-2 text-xs">
              <Badge variant="outline">qNFe: {totals.qNFe}</Badge>
              <Badge variant="outline">qCTe: {totals.qCTe}</Badge>
              <Badge variant="outline">vCarga: R$ {totals.vCarga.toFixed(2)}</Badge>
              <Badge variant="outline">qCarga: {totals.qCarga.toFixed(3)} {cargoUnit === "02" ? "TON" : "KG"}</Badge>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-subtle">Chave de Acesso (44 dígitos — Módulo 11)</label>
              <Input value={newKey} onChange={(e) => setNewKey(e.target.value)} maxLength={44} placeholder="3526..." />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Valor do Doc (R$)</label>
              <Input value={newDocValue} onChange={(e) => setNewDocValue(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Peso Bruto</label>
              <Input value={newDocWeight} onChange={(e) => setNewDocWeight(e.target.value)} />
            </div>
          </div>
          {keyError && <p className="text-xs font-medium text-red-600">{keyError}</p>}

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void handleAddLocalDoc()}>
              <Plus className="mr-1 h-4 w-4" /> Adicionar Chave
            </Button>
            <Button variant="lime" onClick={() => setActiveTab(3)}>
              Avançar para Rodoviário
            </Button>
          </div>

          {docs.length > 0 && (
            <div className="divide-y divide-line rounded-lg border border-line text-xs">
              {docs.map((d) => (
                <div key={d.accessKey} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <Badge variant="outline" className="mr-2">{d.documentType}</Badge>
                    <span className="font-mono">{d.accessKey}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>R$ {d.documentValue.toFixed(2)}</span>
                    <span>{d.grossWeight.toFixed(2)}</span>
                    <button type="button" onClick={() => setDocs((prev) => prev.filter((x) => x.accessKey !== d.accessKey))} className="text-red-600 hover:underline">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* ABA 3: MODAL RODOVIÁRIO & CONDUTOR */}
      {activeTab === 3 && (
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-bold">3. Modal Rodoviário, Condutor, Reboques, CIOT e Vale-Pedágio</h2>
          <div className="grid gap-3 md:grid-cols-6">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">RNTRC (8 dígitos)</label>
              <Input value={rntrc} onChange={(e) => setRntrc(e.target.value)} maxLength={8} placeholder="12345678" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Placa Tração</label>
              <Input value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={7} placeholder="ABC1D23" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">RENAVAM</label>
              <Input value={renavam} onChange={(e) => setRenavam(e.target.value)} maxLength={11} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Tara (kg)</label>
              <Input value={tareWeight} onChange={(e) => setTareWeight(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Cap. (kg)</label>
              <Input value={capacityKg} onChange={(e) => setCapacityKg(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">UF Veículo</label>
              <Input value={vehicleUf} onChange={(e) => setVehicleUf(e.target.value)} maxLength={2} />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CPF do Condutor</label>
              <Input value={driverCpf} onChange={(e) => setDriverCpf(e.target.value)} maxLength={14} placeholder="000.000.000-00" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Nome Completo do Condutor</label>
              <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="João da Silva" />
            </div>
          </div>

          {/* Reboques (até 3) */}
          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-subtle">Reboques (máx. 3 — veicReboque)</span>
              <Button
                variant="outline"
                size="sm"
                disabled={trailers.length >= 3}
                onClick={() => setTrailers((prev) => [...prev, { plate: "", renavam: "", tareWeight: "3500", capacityKg: "12000", plateState: vehicleUf }])}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar Reboque
              </Button>
            </div>
            {trailers.map((t, idx) => (
              <div key={idx} className="grid gap-2 md:grid-cols-6">
                <Input placeholder="Placa" value={t.plate} onChange={(e) => setTrailers((prev) => prev.map((x, i) => i === idx ? { ...x, plate: e.target.value } : x))} />
                <Input placeholder="RENAVAM" value={t.renavam} onChange={(e) => setTrailers((prev) => prev.map((x, i) => i === idx ? { ...x, renavam: e.target.value } : x))} />
                <Input placeholder="Tara" value={t.tareWeight} onChange={(e) => setTrailers((prev) => prev.map((x, i) => i === idx ? { ...x, tareWeight: e.target.value } : x))} />
                <Input placeholder="Cap KG" value={t.capacityKg} onChange={(e) => setTrailers((prev) => prev.map((x, i) => i === idx ? { ...x, capacityKg: e.target.value } : x))} />
                <Input placeholder="UF" maxLength={2} value={t.plateState} onChange={(e) => setTrailers((prev) => prev.map((x, i) => i === idx ? { ...x, plateState: e.target.value } : x))} />
                <Button variant="outline" size="sm" onClick={() => setTrailers((prev) => prev.filter((_, i) => i !== idx))}>Remover</Button>
              </div>
            ))}
          </div>

          {/* CIOT & Vale-Pedágio */}
          <div className="grid gap-3 border-t border-line pt-3 md:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CIOT (12 dígitos)</label>
              <Input value={ciotCode} onChange={(e) => setCiotCode(e.target.value)} maxLength={12} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CPF/CNPJ CIOT</label>
              <Input value={ciotDoc} onChange={(e) => setCiotDoc(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CNPJ Forn. Vale-Ped.</label>
              <Input value={valePedSupplierCnpj} onChange={(e) => setValePedSupplierCnpj(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Doc. Pagador Vale-Ped.</label>
              <Input value={valePedPayerDoc} onChange={(e) => setValePedPayerDoc(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Valor Vale-Ped. (R$)</label>
              <Input value={valePedValue} onChange={(e) => setValePedValue(e.target.value)} />
            </div>
          </div>

          <Button variant="lime" disabled={submitting || !plate.trim()} onClick={() => void handleSaveRodo()}>
            {submitting ? "Salvando..." : "Salvar Modal Rodoviário (Anti-cStat 663) e Avançar"}
          </Button>
        </Card>
      )}

      {/* ABA 4: SEGURO & PRODUTO PREDOMINANTE */}
      {activeTab === 4 && (
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-bold">4. Seguro de Carga (&lt;seg&gt;) & Produto Predominante (&lt;prodPred&gt;)</h2>
          <div className="grid gap-3 md:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Resp. Seguro (respSeg)</label>
              <select className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm" value={respSeg} onChange={(e) => setRespSeg(e.target.value as "1" | "2")}>
                <option value="1">1 - Emitente</option>
                <option value="2">2 - Contratante</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Nome Seguradora</label>
              <Input value={insurerName} onChange={(e) => setInsurerName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CNPJ Seguradora</label>
              <Input value={insurerCnpj} onChange={(e) => setInsurerCnpj(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Apólice (nApol)</label>
              <Input value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Averbação (nAver)</label>
              <Input value={endorsementNumber} onChange={(e) => setEndorsementNumber(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 border-t border-line pt-3 md:grid-cols-6">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Tipo Carga (tpCarga)</label>
              <select className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm" value={tpCarga} onChange={(e) => setTpCarga(e.target.value)}>
                <option value="01">01 - Granel sólido</option>
                <option value="02">02 - Granel líquido</option>
                <option value="03">03 - Frigorificada</option>
                <option value="04">04 - Conteinerizada</option>
                <option value="05">05 - Carga Geral</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-subtle">Produto Predominante (xProd)</label>
              <Input value={xProd} onChange={(e) => setXProd(e.target.value)} placeholder="Mercadoria geral" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">GTIN (cEAN)</label>
              <Input value={cEAN} onChange={(e) => setCEAN(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">NCM (8 dígitos)</label>
              <Input value={ncm} onChange={(e) => setNcm(e.target.value)} maxLength={8} />
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">CEP Orig.</label>
                <Input value={cepCarrega} onChange={(e) => setCepCarrega(e.target.value)} maxLength={8} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-subtle">CEP Dest.</label>
                <Input value={cepDescarrega} onChange={(e) => setCepDescarrega(e.target.value)} maxLength={8} />
              </div>
            </div>
          </div>

          <Button variant="lime" disabled={submitting} onClick={() => void handleSaveSeguroAndPreflight()}>
            {submitting ? "Validando..." : "Salvar e Executar Pre-flight SEFAZ"}
          </Button>

          {preflight && (
            <div className={`rounded-lg border p-4 text-xs ${preflight.isValid ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
              <div className="font-bold">
                {preflight.isValid ? "Pre-flight aprovado! Pronto para transmissão SEFAZ." : `Pre-flight encontrou ${preflight.issues.length} pendência(s):`}
              </div>
              {preflight.issues.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {preflight.issues.map((issue, i) => (
                    <li key={i}><strong>[{issue.code}]</strong> {issue.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
