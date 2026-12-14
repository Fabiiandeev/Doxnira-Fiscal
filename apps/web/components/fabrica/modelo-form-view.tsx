"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Layers, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createShoeModel, type ComplexidadeBanca } from "@/lib/services/fabrica-service";

const PANTONE_REGEX = /(TCX|TPG|TPX)$/i;

export function ModeloFormView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [code, setCode] = useState("");
  const [nomeModelo, setNomeModelo] = useState("");
  const [corNome, setCorNome] = useState("");
  const [corPantone, setCorPantone] = useState("19-4005 TCX");
  const [toleranciaDeltaE, setToleranciaDeltaE] = useState("1.5");
  const [formaId, setFormaId] = useState("");
  const [baseTamanho, setBaseTamanho] = useState<number>(42);
  const [gradeInicio, setGradeInicio] = useState("37");
  const [gradeFim, setGradeFim] = useState("44");
  const [construcao, setConstrucao] = useState("Cimentada/Strobel");
  const [goldenSampleFoto, setGoldenSampleFoto] = useState("");
  const [complexidadeBanca, setComplexidadeBanca] = useState<ComplexidadeBanca>("medio");
  const [leadTimeCorteDias, setLeadTimeCorteDias] = useState("1");
  const [leadTimePespontoDias, setLeadTimePespontoDias] = useState("3");
  const [leadTimeMontagemDias, setLeadTimeMontagemDias] = useState("2");
  const [leadTimeAcabamentoDias, setLeadTimeAcabamentoDias] = useState("1");
  const [detectorMetalObrig, setDetectorMetalObrig] = useState(false);
  const [precoVendaSugerido, setPrecoVendaSugerido] = useState("");

  const validation = useMemo(() => {
    const errors: string[] = [];
    const delta = Number(toleranciaDeltaE);
    const inicio = Number(gradeInicio);
    const fim = Number(gradeFim);

    if (!nomeModelo.trim()) errors.push("Informe o nome do modelo.");
    if (!corNome.trim()) errors.push("Informe o nome da cor.");
    if (!corPantone.trim() || !PANTONE_REGEX.test(corPantone.trim())) {
      errors.push("Cor Pantone deve terminar com TCX, TPG ou TPX (ex.: 19-4005 TCX).");
    }
    if (!Number.isFinite(delta) || delta <= 0 || delta > 1.5) {
      errors.push("Tolerância ΔE00 deve ser maior que 0 e no máximo 1.5.");
    }
    if (!formaId.trim()) errors.push("Informe o código da forma.");
    if (!Number.isInteger(inicio) || !Number.isInteger(fim) || inicio >= fim) {
      errors.push("Grade início deve ser menor que grade fim.");
    }
    if (baseTamanho < inicio || baseTamanho > fim) {
      errors.push(`Tamanho base (${baseTamanho}) deve estar dentro da grade ${inicio}–${fim}.`);
    }
    return errors;
  }, [nomeModelo, corNome, corPantone, toleranciaDeltaE, formaId, gradeInicio, gradeFim, baseTamanho]);

  const gradePreview = useMemo(() => {
    const inicio = Number(gradeInicio);
    const fim = Number(gradeFim);
    if (!Number.isInteger(inicio) || !Number.isInteger(fim) || inicio > fim || fim - inicio > 30) {
      return [];
    }
    const list: number[] = [];
    for (let s = inicio; s <= fim; s += 1) list.push(s);
    return list;
  }, [gradeInicio, gradeFim]);

  const totalLeadTime =
    (Number(leadTimeCorteDias) || 0) +
    (Number(leadTimePespontoDias) || 0) +
    (Number(leadTimeMontagemDias) || 0) +
    (Number(leadTimeAcabamentoDias) || 0);

  const mutation = useMutation({
    mutationFn: () =>
      createShoeModel({
        code: code.trim() || undefined,
        nomeModelo: nomeModelo.trim(),
        corNome: corNome.trim(),
        corPantone: corPantone.trim().toUpperCase(),
        toleranciaDeltaE: Number(toleranciaDeltaE),
        formaId: formaId.trim(),
        baseTamanho,
        gradeInicio: Number(gradeInicio),
        gradeFim: Number(gradeFim),
        construcao: construcao.trim() || "Cimentada/Strobel",
        goldenSampleFoto: goldenSampleFoto.trim() || null,
        complexidadeBanca,
        leadTimeCorteDias: Number(leadTimeCorteDias) || 1,
        leadTimePespontoDias: Number(leadTimePespontoDias) || 3,
        leadTimeMontagemDias: Number(leadTimeMontagemDias) || 2,
        leadTimeAcabamentoDias: Number(leadTimeAcabamentoDias) || 1,
        detectorMetalObrig,
        precoVendaSugerido: precoVendaSugerido ? Number(precoVendaSugerido) : null,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "modelos"] });
      notify({
        title: "Modelo criado com sucesso",
        description: `Grade ${created.gradeInicio}–${created.gradeFim} e SKUs de 1ª linha gerados automaticamente.`,
        tone: "success",
      });
      router.push(`/fabrica/modelos/${created.id}`);
    },
    onError: (err: Error) => {
      notify({
        title: "Não foi possível salvar o modelo",
        description: err.message,
        tone: "error",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validation.length > 0) {
      notify({ title: "Revise os campos obrigatórios", description: validation[0], tone: "error" });
      return;
    }
    mutation.mutate();
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/modelos"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Modelos
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight text-ink">
            <Layers className="h-6 w-6" />
            Novo Modelo de Calçado
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Ao salvar, o sistema gera automaticamente os SKUs por par da grade (1ª linha) e inicia a Ficha Técnica v1.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-base font-extrabold text-ink">1. Identificação &amp; Padrão de Cor</h2>
            <Badge variant={PANTONE_REGEX.test(corPantone.trim()) && Number(toleranciaDeltaE) <= 1.5 ? "success" : "warning"}>
              {PANTONE_REGEX.test(corPantone.trim()) && Number(toleranciaDeltaE) <= 1.5
                ? "Pantone & ΔE00 válidos"
                : "Validar Pantone / ΔE00"}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Nome do Modelo *
              </label>
              <Input
                value={nomeModelo}
                onChange={(e) => setNomeModelo(e.target.value)}
                placeholder="Ex.: Tênis Runner Pro Masculino"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Código (opcional)
              </label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Gerado auto se vazio (ex.: MOD-001)"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Cor (Nome) *
              </label>
              <Input
                value={corNome}
                onChange={(e) => setCorNome(e.target.value)}
                placeholder="Ex.: Preto Ônix"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Pantone (TCX / TPG / TPX) *
              </label>
              <Input
                value={corPantone}
                onChange={(e) => setCorPantone(e.target.value)}
                placeholder="Ex.: 19-4005 TCX"
                required
              />
              {!PANTONE_REGEX.test(corPantone.trim()) && (
                <p className="mt-1 text-xs font-semibold text-red-600">
                  Deve conter sufixo TCX, TPG ou TPX.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Tolerância ΔE00 (máx. 1,5) *
              </label>
              <Input
                type="number"
                step="0.1"
                min="0.1"
                max="1.5"
                value={toleranciaDeltaE}
                onChange={(e) => setToleranciaDeltaE(e.target.value)}
                required
              />
              {Number(toleranciaDeltaE) > 1.5 && (
                <p className="mt-1 text-xs font-semibold text-red-600">
                  Regra de fábrica: ΔE00 não pode ultrapassar 1,5.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Preço de Venda Sugerido (R$)
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={precoVendaSugerido}
                onChange={(e) => setPrecoVendaSugerido(e.target.value)}
                placeholder="Ex.: 249.90"
              />
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-5">
          <h2 className="border-b border-line pb-3 text-base font-extrabold text-ink">
            2. Forma, Grade &amp; Construção
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Código da Forma *
              </label>
              <Input
                value={formaId}
                onChange={(e) => setFormaId(e.target.value)}
                placeholder="Ex.: F-204-MASC"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Tamanho Base *
              </label>
              <select
                value={baseTamanho}
                onChange={(e) => setBaseTamanho(Number(e.target.value))}
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                <option value={37}>37 (Feminino / Base 37)</option>
                <option value={42}>42 (Masculino / Base 42)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Grade Início *
              </label>
              <Input
                type="number"
                min="16"
                max="50"
                value={gradeInicio}
                onChange={(e) => setGradeInicio(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Grade Fim *
              </label>
              <Input
                type="number"
                min="16"
                max="50"
                value={gradeFim}
                onChange={(e) => setGradeFim(e.target.value)}
                required
              />
            </div>
          </div>

          {gradePreview.length > 0 && (
            <div className="rounded-xl border border-line bg-muted/40 p-3">
              <p className="text-xs font-bold uppercase text-subtle">
                Prévia da Grade ({gradePreview.length} SKUs de 1ª linha serão gerados)
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {gradePreview.map((size) => (
                  <span
                    key={size}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                      size === baseTamanho
                        ? "bg-ink text-white"
                        : "border border-line bg-white text-ink"
                    }`}
                  >
                    {size}
                    {size === baseTamanho ? " (base)" : ""}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Construção *
              </label>
              <select
                value={construcao}
                onChange={(e) => setConstrucao(e.target.value)}
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                <option value="Cimentada/Strobel">Cimentada/Strobel (Padrão)</option>
                <option value="Cimentada">Cimentada</option>
                <option value="Strobel">Strobel</option>
                <option value="Blake/Costurada">Blake/Costurada</option>
                <option value="Vulcanizada">Vulcanizada</option>
                <option value="Injetada Direta">Injetada Direta</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Foto Golden Sample (URL)
              </label>
              <Input
                value={goldenSampleFoto}
                onChange={(e) => setGoldenSampleFoto(e.target.value)}
                placeholder="https://... (obrigatória para imprimir talão)"
              />
              {!goldenSampleFoto.trim() && (
                <p className="mt-1 text-xs text-amber-700">
                  Atenção: sem foto Golden Sample, a impressão de talão ficará bloqueada no PCP.
                </p>
              )}
            </div>
          </div>

          {goldenSampleFoto.trim() && (
            <div className="flex items-center gap-3 rounded-xl border border-line p-3">
              <img
                src={goldenSampleFoto}
                alt="Preview Golden Sample"
                className="h-16 w-16 rounded-lg border border-line object-cover"
              />
              <div className="text-xs text-subtle">
                <p className="font-bold text-ink">Prévia Golden Sample</p>
                <p>Esta imagem será congelada nos talões de produção.</p>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <h2 className="text-base font-extrabold text-ink">
              3. Complexidade Banca, Lead Times &amp; Qualidade
            </h2>
            <Badge variant="info">Lead time total: {totalLeadTime} dias</Badge>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Complexidade Banca
              </label>
              <select
                value={complexidadeBanca}
                onChange={(e) => setComplexidadeBanca(e.target.value as ComplexidadeBanca)}
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                <option value="simples">Simples</option>
                <option value="medio">Médio</option>
                <option value="complexo">Complexo</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Corte (dias)
              </label>
              <Input
                type="number"
                min="0"
                value={leadTimeCorteDias}
                onChange={(e) => setLeadTimeCorteDias(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Pesponto / Banca (dias)
              </label>
              <Input
                type="number"
                min="0"
                value={leadTimePespontoDias}
                onChange={(e) => setLeadTimePespontoDias(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Montagem (dias)
              </label>
              <Input
                type="number"
                min="0"
                value={leadTimeMontagemDias}
                onChange={(e) => setLeadTimeMontagemDias(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Acabamento (dias)
              </label>
              <Input
                type="number"
                min="0"
                value={leadTimeAcabamentoDias}
                onChange={(e) => setLeadTimeAcabamentoDias(e.target.value)}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-muted/30 p-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              checked={detectorMetalObrig}
              onChange={(e) => setDetectorMetalObrig(e.target.checked)}
              className="h-4 w-4 rounded border-line"
            />
            Exigir passagem obrigatória no Detector de Metal na etapa de Acabamento
          </label>
        </Card>

        {validation.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Pendências de validação:
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {validation.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/fabrica/modelos">Cancelar</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending || validation.length > 0}>
            {mutation.isPending ? (
              "Salvando..."
            ) : (
              <>
                <Save className="h-4 w-4" />
                Salvar Modelo e Gerar SKUs
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
