"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  History,
  Lock,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getShoeModel,
  getTechSpec,
  saveTechSpec,
  type SaveTechSpecPayload,
  type ShoeTechSpec,
} from "@/lib/services/fabrica-service";
import { formatDate } from "@/lib/utils";

const VECTOR_LOGO_EXT = /\.(ai|eps|svg)(\?.*)?$/i;

function buildEmptySpec(baseTamanho = 42, corNome = "", corPantone = ""): SaveTechSpecPayload {
  return {
    desenhosJson: {
      lateralExterno: "",
      lateralInterno: "",
      superior: "",
      sola: "",
      traseiro: "",
      observacoes: "",
    },
    bomSummaryRef: "",
    coresPantoneJson: [
      {
        componente: "Cabedal principal",
        corNome: corNome || "Padrão",
        pantone: corPantone || "19-4005 TCX",
        deltaEMax: 1.5,
      },
    ],
    medidasJson: {
      baseTamanho,
      alturaSaltoMm: 28,
      alturaCanoMm: 75,
      biqueiraMm: 18,
      espessuraSolaMm: 12,
      observacoes: "",
    },
    construcaoDetalhe: "Cimentada/Strobel com colagem PU bicomponente",
    montagemJson: {
      temperaturaPrensaC: 65,
      tempoPrensaSeg: 18,
      pressaoBar: 4.5,
      adesivo: "PU Bicomponente",
      secagemMin: 20,
      observacoes: "",
    },
    logoJson: {
      arquivoUrl: "",
      formato: "SVG",
      posicao: "Palmilha e lingueta",
      dimensoesMm: "45x12 mm",
      tecnica: "Transfer / Serigrafia",
    },
    gradingJson: {
      incrementoComprimentoMm: 6.67,
      incrementoLarguraMm: 1.5,
      regraGrade: "Escala francesa padrão",
      observacoes: "",
    },
    embalagemJson: {
      caixaIndividual: "Caixa Kraft 32x20x12 cm",
      papelSeda: "Papel seda branco 20g",
      enchimento: "Buchas de papel reciclado",
      etiquetaCaixa: "Etiqueta térmica SKU + Barcode + Cor + Grade",
      paresPorCaixaColetiva: 12,
    },
    testesJson: {
      descolagemMinNmm: 3.5,
      abrasaoSola: "DIN <= 150 mm3",
      flexaoCiclos: 50000,
      detectorMetal: false,
      observacoes: "",
    },
    changeNote: "",
    frozen: false,
  };
}

export function FichaTecnicaView({ modelId }: { modelId: string }) {
  const queryClient = useQueryClient();

  const modelQuery = useQuery({
    queryKey: ["fabrica", "modelos", modelId],
    queryFn: () => getShoeModel(modelId),
    enabled: Boolean(modelId),
  });

  const specQuery = useQuery({
    queryKey: ["fabrica", "modelos", modelId, "ficha"],
    queryFn: () => getTechSpec(modelId),
    enabled: Boolean(modelId),
  });

  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [form, setForm] = useState<SaveTechSpecPayload>(() => buildEmptySpec());

  const currentSpec = specQuery.data?.current ?? null;
  const versions = specQuery.data?.versions ?? [];

  const viewingSpec: ShoeTechSpec | null = useMemo(() => {
    if (selectedVersion === null) return currentSpec;
    return versions.find((v) => v.version === selectedVersion) ?? currentSpec;
  }, [selectedVersion, versions, currentSpec]);

  useEffect(() => {
    if (viewingSpec) {
      setForm({
        desenhosJson: viewingSpec.desenhosJson ?? {},
        bomSummaryRef: viewingSpec.bomSummaryRef ?? "",
        coresPantoneJson:
          Array.isArray(viewingSpec.coresPantoneJson) && viewingSpec.coresPantoneJson.length > 0
            ? viewingSpec.coresPantoneJson
            : buildEmptySpec().coresPantoneJson,
        medidasJson: viewingSpec.medidasJson ?? {},
        construcaoDetalhe: viewingSpec.construcaoDetalhe ?? "",
        montagemJson: viewingSpec.montagemJson ?? {},
        logoJson: viewingSpec.logoJson ?? {},
        gradingJson: viewingSpec.gradingJson ?? {},
        embalagemJson: viewingSpec.embalagemJson ?? {},
        testesJson: viewingSpec.testesJson ?? {},
        changeNote: "",
        frozen: viewingSpec.frozen,
      });
    } else if (modelQuery.data) {
      setForm(
        buildEmptySpec(
          modelQuery.data.baseTamanho,
          modelQuery.data.corNome,
          modelQuery.data.corPantone,
        ),
      );
    }
  }, [viewingSpec, modelQuery.data]);

  const logoWarning = useMemo(() => {
    const url = (form.logoJson.arquivoUrl || "").trim();
    const formato = (form.logoJson.formato || "").trim().toUpperCase();
    if (url && !VECTOR_LOGO_EXT.test(url)) {
      return "O arquivo de logo deve ser vetorial (.AI, .EPS ou .SVG). JPG/PNG não são aceitos para matriz.";
    }
    if (formato && !["AI", "EPS", "SVG"].includes(formato)) {
      return "Formato de logo inválido: utilize apenas AI, EPS ou SVG.";
    }
    return null;
  }, [form.logoJson.arquivoUrl, form.logoJson.formato]);

  const saveMutation = useMutation({
    mutationFn: () => saveTechSpec(modelId, form),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "modelos", modelId, "ficha"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "modelos", modelId] });
      setSelectedVersion(saved.version);
      notify({
        title: `Ficha Técnica v${saved.version} salva`,
        description: currentSpec?.frozen
          ? `Nova versão v${saved.version} criada preservando v${currentSpec.version} imutável.`
          : "Os 10 itens obrigatórios foram salvos com sucesso.",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao salvar Ficha Técnica",
        description: err.message,
        tone: "error",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (logoWarning) {
      notify({ title: "Logo inválido", description: logoWarning, tone: "error" });
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href={`/fabrica/modelos/${modelId}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para {modelQuery.data?.nomeModelo || "Modelo"}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-ink">
              <FileText className="h-6 w-6" />
              Ficha Técnica — 10 Itens Obrigatórios
            </h1>
            {viewingSpec && (
              <Badge variant={viewingSpec.frozen ? "dark" : "info"}>
                v{viewingSpec.version} {viewingSpec.frozen ? "· Congelada" : "· Editável"}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Avisos de regra de negócio */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-extrabold">Versionamento Imutável</p>
            <p className="mt-0.5">
              Editar uma ficha congelada cria automaticamente uma nova versão (ex.:{" "}
              <strong>v{(currentSpec?.version ?? 1) + 1}</strong>), mantendo{" "}
              <strong>v{currentSpec?.version ?? 1}</strong> imutável para rastreabilidade de talões já emitidos.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-xs text-indigo-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-extrabold">Exigência de Logo Vetorial</p>
            <p className="mt-0.5">
              O item 7 (Logo &amp; Marca) exige obrigatoriamente arquivo vetorial nos formatos{" "}
              <strong>AI, EPS ou SVG</strong>. Imagens rasterizadas (PNG/JPG) são rejeitadas.
            </p>
          </div>
        </div>
      </div>

      {/* Histórico de Versões */}
      {versions.length > 0 && (
        <Card className="p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-subtle">
            <History className="h-4 w-4" />
            Histórico de Versões ({versions.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {versions.map((v) => {
              const active = (viewingSpec?.version ?? null) === v.version;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVersion(v.version)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink hover:bg-muted"
                  }`}
                >
                  <div className="font-extrabold">
                    v{v.version} {v.frozen ? "🔒" : ""}
                  </div>
                  <div className={active ? "text-white/80" : "text-subtle"}>
                    {formatDate(v.createdAt)}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Item 1: Desenhos */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">1. Desenhos / Vistas Técnicas</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Lateral Externo (URL)</label>
              <Input
                value={form.desenhosJson.lateralExterno ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    desenhosJson: { ...p.desenhosJson, lateralExterno: e.target.value },
                  }))
                }
                placeholder="https://..."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Lateral Interno (URL)</label>
              <Input
                value={form.desenhosJson.lateralInterno ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    desenhosJson: { ...p.desenhosJson, lateralInterno: e.target.value },
                  }))
                }
                placeholder="https://..."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Vista Superior / Sola (URL)</label>
              <Input
                value={form.desenhosJson.sola ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    desenhosJson: { ...p.desenhosJson, sola: e.target.value },
                  }))
                }
                placeholder="https://..."
              />
            </div>
          </div>
        </Card>

        {/* Item 2: BOM Summary Ref */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">2. Referência de BOM / Materiais</h2>
          <Input
            value={form.bomSummaryRef ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, bomSummaryRef: e.target.value }))}
            placeholder="Ex.: BOM-MOD001-V1 (Couro Nobuck 1.8mm + Sola TR + Palmilha EVA)"
          />
        </Card>

        {/* Item 3: Cores Pantone */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-ink">3. Tabela de Cores &amp; Pantone (ΔE00 ≤ 1,5)</h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  coresPantoneJson: [
                    ...p.coresPantoneJson,
                    { componente: "", corNome: "", pantone: "", deltaEMax: 1.5 },
                  ],
                }))
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar Cor
            </Button>
          </div>
          <div className="space-y-2">
            {form.coresPantoneJson.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <Input
                  value={row.componente}
                  onChange={(e) => {
                    const next = [...form.coresPantoneJson];
                    next[idx] = { ...next[idx], componente: e.target.value };
                    setForm((p) => ({ ...p, coresPantoneJson: next }));
                  }}
                  placeholder="Componente (ex.: Cabedal)"
                />
                <Input
                  value={row.corNome}
                  onChange={(e) => {
                    const next = [...form.coresPantoneJson];
                    next[idx] = { ...next[idx], corNome: e.target.value };
                    setForm((p) => ({ ...p, coresPantoneJson: next }));
                  }}
                  placeholder="Nome da cor"
                />
                <Input
                  value={row.pantone}
                  onChange={(e) => {
                    const next = [...form.coresPantoneJson];
                    next[idx] = { ...next[idx], pantone: e.target.value };
                    setForm((p) => ({ ...p, coresPantoneJson: next }));
                  }}
                  placeholder="Ex.: 19-4005 TCX"
                />
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.1"
                    max="1.5"
                    value={row.deltaEMax ?? 1.5}
                    onChange={(e) => {
                      const next = [...form.coresPantoneJson];
                      next[idx] = { ...next[idx], deltaEMax: Number(e.target.value) };
                      setForm((p) => ({ ...p, coresPantoneJson: next }));
                    }}
                    placeholder="ΔE00"
                  />
                  {form.coresPantoneJson.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          coresPantoneJson: p.coresPantoneJson.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Item 4: Medidas */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">4. Medidas &amp; Dimensões (mm)</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Altura Salto (mm)</label>
              <Input
                type="number"
                value={form.medidasJson.alturaSaltoMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    medidasJson: { ...p.medidasJson, alturaSaltoMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Altura Cano (mm)</label>
              <Input
                type="number"
                value={form.medidasJson.alturaCanoMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    medidasJson: { ...p.medidasJson, alturaCanoMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Biqueira (mm)</label>
              <Input
                type="number"
                value={form.medidasJson.biqueiraMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    medidasJson: { ...p.medidasJson, biqueiraMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Espessura Sola (mm)</label>
              <Input
                type="number"
                value={form.medidasJson.espessuraSolaMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    medidasJson: { ...p.medidasJson, espessuraSolaMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
          </div>
        </Card>

        {/* Item 5: Construção */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">5. Detalhe da Construção</h2>
          <textarea
            rows={3}
            value={form.construcaoDetalhe}
            onChange={(e) => setForm((p) => ({ ...p, construcaoDetalhe: e.target.value }))}
            className="w-full rounded-xl border border-line bg-white p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-ink/20"
            placeholder="Descreva construção, costuras, reforços de contraforte e couraça..."
            required
          />
        </Card>

        {/* Item 6: Montagem */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">6. Parâmetros de Montagem &amp; Colagem</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Temp. Prensa (°C)</label>
              <Input
                type="number"
                value={form.montagemJson.temperaturaPrensaC ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    montagemJson: { ...p.montagemJson, temperaturaPrensaC: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Tempo Prensa (seg)</label>
              <Input
                type="number"
                value={form.montagemJson.tempoPrensaSeg ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    montagemJson: { ...p.montagemJson, tempoPrensaSeg: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Pressão (bar)</label>
              <Input
                type="number"
                step="0.1"
                value={form.montagemJson.pressaoBar ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    montagemJson: { ...p.montagemJson, pressaoBar: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Adesivo</label>
              <Input
                value={form.montagemJson.adesivo ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    montagemJson: { ...p.montagemJson, adesivo: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </Card>

        {/* Item 7: Logo */}
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-ink">7. Logo &amp; Marca (Exige AI / EPS / SVG)</h2>
            <Badge variant={logoWarning ? "danger" : "success"}>
              {logoWarning ? "Formato inválido" : "Vetor OK"}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-subtle">
                Arquivo Vetorial (.ai / .eps / .svg)
              </label>
              <Input
                value={form.logoJson.arquivoUrl ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    logoJson: { ...p.logoJson, arquivoUrl: e.target.value },
                  }))
                }
                placeholder="https://.../logo-marca.svg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Formato</label>
              <select
                value={form.logoJson.formato ?? "SVG"}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    logoJson: { ...p.logoJson, formato: e.target.value },
                  }))
                }
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              >
                <option value="SVG">SVG</option>
                <option value="AI">AI (Adobe Illustrator)</option>
                <option value="EPS">EPS</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Posição / Dimensão</label>
              <Input
                value={form.logoJson.posicao ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    logoJson: { ...p.logoJson, posicao: e.target.value },
                  }))
                }
                placeholder="Palmilha / Lingueta"
              />
            </div>
          </div>
          {logoWarning && (
            <p className="text-xs font-bold text-red-600">{logoWarning}</p>
          )}
        </Card>

        {/* Item 8: Grading */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">8. Grading / Escala de Numeração</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Inc. Comprimento (mm)</label>
              <Input
                type="number"
                step="0.01"
                value={form.gradingJson.incrementoComprimentoMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    gradingJson: { ...p.gradingJson, incrementoComprimentoMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Inc. Largura (mm)</label>
              <Input
                type="number"
                step="0.01"
                value={form.gradingJson.incrementoLarguraMm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    gradingJson: { ...p.gradingJson, incrementoLarguraMm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Regra da Grade</label>
              <Input
                value={form.gradingJson.regraGrade ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    gradingJson: { ...p.gradingJson, regraGrade: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </Card>

        {/* Item 9: Embalagem */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">9. Embalagem &amp; Etiquetagem</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Caixa Individual</label>
              <Input
                value={form.embalagemJson.caixaIndividual ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    embalagemJson: { ...p.embalagemJson, caixaIndividual: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Papel Seda</label>
              <Input
                value={form.embalagemJson.papelSeda ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    embalagemJson: { ...p.embalagemJson, papelSeda: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Etiqueta Caixa</label>
              <Input
                value={form.embalagemJson.etiquetaCaixa ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    embalagemJson: { ...p.embalagemJson, etiquetaCaixa: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Pares / Caixa Coletiva</label>
              <Input
                type="number"
                value={form.embalagemJson.paresPorCaixaColetiva ?? 12}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    embalagemJson: {
                      ...p.embalagemJson,
                      paresPorCaixaColetiva: Number(e.target.value),
                    },
                  }))
                }
              />
            </div>
          </div>
        </Card>

        {/* Item 10: Testes */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-ink">10. Testes de Qualidade &amp; Segurança</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Descolagem Mín. (N/mm)</label>
              <Input
                type="number"
                step="0.1"
                value={form.testesJson.descolagemMinNmm ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    testesJson: { ...p.testesJson, descolagemMinNmm: Number(e.target.value) },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Abrasão Sola</label>
              <Input
                value={form.testesJson.abrasaoSola ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    testesJson: { ...p.testesJson, abrasaoSola: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-subtle">Flexão (ciclos)</label>
              <Input
                type="number"
                value={form.testesJson.flexaoCiclos ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    testesJson: { ...p.testesJson, flexaoCiclos: Number(e.target.value) },
                  }))
                }
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
            <input
              type="checkbox"
              checked={Boolean(form.testesJson.detectorMetal)}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  testesJson: { ...p.testesJson, detectorMetal: e.target.checked },
                }))
              }
            />
            Detector de Metal obrigatório nos testes finais
          </label>
        </Card>

        <Card className="p-5 space-y-3">
          <label className="block text-xs font-bold uppercase text-subtle">
            Nota de Revisão / Motivo da Alteração
          </label>
          <Input
            value={form.changeNote ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, changeNote: e.target.value }))}
            placeholder="Ex.: Ajuste de adesivo PU e atualização do logo SVG"
          />
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href={`/fabrica/modelos/${modelId}`}>Voltar</Link>
          </Button>
          <Button type="submit" disabled={saveMutation.isPending || Boolean(logoWarning)}>
            <Save className="h-4 w-4" />
            {saveMutation.isPending
              ? "Salvando..."
              : currentSpec?.frozen
                ? `Salvar como Nova Versão (v${currentSpec.version + 1})`
                : "Salvar Ficha Técnica"}
          </Button>
        </div>
      </form>
    </div>
  );
}
