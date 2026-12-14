"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ClipboardList,
  FileText,
  Layers,
  Plus,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  createSecondLineSkus,
  getShoeModel,
  type ShoeModelSku,
} from "@/lib/services/fabrica-service";
import { formatCurrency } from "@/lib/utils";

export function ModeloDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();

  const modelQuery = useQuery({
    queryKey: ["fabrica", "modelos", id],
    queryFn: () => getShoeModel(id),
    enabled: Boolean(id),
  });

  const secondLineMutation = useMutation({
    mutationFn: () => createSecondLineSkus(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "modelos", id] });
      notify({
        title: "SKUs de Segunda Linha gerados",
        description: "A grade separada de 2ª linha foi criada para este modelo.",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao gerar Segunda Linha",
        description: err.message,
        tone: "error",
      });
    },
  });

  const model = modelQuery.data;

  const { primeiraLinha, segundaLinha } = useMemo(() => {
    const all = model?.skus ?? [];
    return {
      primeiraLinha: all
        .filter((s) => s.linha !== "SEGUNDA")
        .sort((a, b) => a.tamanho - b.tamanho),
      segundaLinha: all
        .filter((s) => s.linha === "SEGUNDA")
        .sort((a, b) => a.tamanho - b.tamanho),
    };
  }, [model?.skus]);

  if (modelQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando modelo...</div>;
  }

  if (modelQuery.isError || !model) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(modelQuery.error as Error)?.message || "Modelo não encontrado."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/fabrica/modelos">Voltar para Modelos</Link>
        </Button>
      </Card>
    );
  }

  const totalLeadTime =
    model.leadTimeCorteDias +
    model.leadTimePespontoDias +
    model.leadTimeMontagemDias +
    model.leadTimeAcabamentoDias;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/modelos"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Modelos
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              {model.nomeModelo}
            </h1>
            <Badge variant={model.status.toLowerCase() === "ativo" ? "success" : "neutral"}>
              {model.status}
            </Badge>
            <Badge variant="info">Ficha v{model.currentTechVersion || 1}</Badge>
          </div>
          <p className="mt-1 text-sm text-subtle">
            {model.code} · {model.corNome} ({model.corPantone}, ΔE ≤ {Number(model.toleranciaDeltaE).toFixed(1)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/fabrica/modelos/${model.id}/ficha`}>
              <FileText className="h-4 w-4" />
              Ficha Técnica (10 itens)
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href={`/fabrica/bom?modelId=${model.id}`}>
              <ClipboardList className="h-4 w-4" />
              BOM por Grade
            </Link>
          </Button>
          <Button asChild variant="lime" size="sm">
            <Link href={`/vendas/pedidos-representante/novo?modeloId=${model.id}`}>
              <ShoppingCart className="h-4 w-4" />
              Novo Pedido Representante
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
            Especificação do Modelo
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 text-sm">
            <div>
              <p className="text-xs text-subtle">Forma</p>
              <p className="font-bold text-ink">{model.formaId}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Grade / Base</p>
              <p className="font-bold text-ink">
                {model.gradeInicio}–{model.gradeFim} (Base {model.baseTamanho})
              </p>
            </div>
            <div>
              <p className="text-xs text-subtle">Construção</p>
              <p className="font-bold text-ink">{model.construcao}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Complexidade Banca</p>
              <p className="font-bold capitalize text-ink">{model.complexidadeBanca}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Lead Time Total</p>
              <p className="font-bold text-ink">
                {totalLeadTime}d ({model.leadTimeCorteDias}/{model.leadTimePespontoDias}/
                {model.leadTimeMontagemDias}/{model.leadTimeAcabamentoDias})
              </p>
            </div>
            <div>
              <p className="text-xs text-subtle">Preço Sugerido</p>
              <p className="font-bold text-ink">
                {model.precoVendaSugerido ? formatCurrency(Number(model.precoVendaSugerido)) : "—"}
              </p>
            </div>
          </div>

          {model.detectorMetalObrig && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800">
              <ShieldCheck className="h-4 w-4" />
              Detector de metal obrigatório no acabamento
            </div>
          )}
        </Card>

        <Card className="flex flex-col items-center justify-center p-5 text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">
            Golden Sample
          </p>
          {model.goldenSampleFoto ? (
            <img
              src={model.goldenSampleFoto}
              alt={model.nomeModelo}
              className="max-h-44 w-full rounded-xl border border-line object-contain"
            />
          ) : (
            <div className="flex h-36 w-full flex-col items-center justify-center rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-xs text-amber-800">
              <Layers className="mb-2 h-6 w-6" />
              Sem foto Golden Sample cadastrada.
              <br />
              Impressão de talão ficará bloqueada até incluir foto.
            </div>
          )}
        </Card>
      </div>

      {/* Grade SKUs - Primeira Linha */}
      <Card className="min-w-0 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              SKUs por Par — Primeira Linha ({primeiraLinha.length})
            </h2>
            <p className="text-xs text-subtle">
              Unidade canônica: par. Saldo e reserva controlados por numeração.
            </p>
          </div>
          <Badge variant="success">1ª Linha</Badge>
        </div>

        <SkuTable skus={primeiraLinha} />
      </Card>

      {/* Grade SKUs - Segunda Linha */}
      <Card className="min-w-0 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              SKUs por Par — Segunda Linha ({segundaLinha.length})
            </h2>
            <p className="text-xs text-subtle">
              Pares com pequenos defeitos estéticos são segregados em SKUs próprios de 2ª linha.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => secondLineMutation.mutate()}
            disabled={secondLineMutation.isPending || segundaLinha.length > 0}
          >
            <Plus className="h-4 w-4" />
            {segundaLinha.length > 0
              ? "Segunda Linha já gerada"
              : secondLineMutation.isPending
                ? "Gerando..."
                : "Gerar SKUs Segunda Linha"}
          </Button>
        </div>

        {segundaLinha.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-subtle">
            Nenhum SKU de Segunda Linha gerado ainda. Clique em &ldquo;Gerar SKUs Segunda Linha&rdquo; para criar a grade separada.
          </div>
        ) : (
          <SkuTable skus={segundaLinha} />
        )}
      </Card>
    </div>
  );
}

function SkuTable({ skus }: { skus: ShoeModelSku[] }) {
  if (skus.length === 0) {
    return <p className="text-xs text-subtle">Nenhum SKU cadastrado.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
            <th className="py-2.5 pr-3">Tam.</th>
            <th className="py-2.5 px-3">SKU</th>
            <th className="py-2.5 px-3">Linha</th>
            <th className="py-2.5 px-3">Código Barras</th>
            <th className="py-2.5 px-3 text-right">Saldo (pares)</th>
            <th className="py-2.5 px-3 text-right">Reservado</th>
            <th className="py-2.5 pl-3 text-right">Preço</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {skus.map((sku) => (
            <tr key={sku.id} className="hover:bg-muted/30">
              <td className="py-2.5 pr-3 font-extrabold text-ink">{sku.tamanho}</td>
              <td className="py-2.5 px-3 font-mono text-xs font-semibold text-ink">{sku.sku}</td>
              <td className="py-2.5 px-3">
                <Badge variant={sku.linha === "SEGUNDA" ? "warning" : "success"}>
                  {sku.linha}
                </Badge>
              </td>
              <td className="py-2.5 px-3 font-mono text-xs text-subtle">{sku.barcode || "—"}</td>
              <td className="py-2.5 px-3 text-right font-bold text-ink">{sku.saldoPares}</td>
              <td className="py-2.5 px-3 text-right text-subtle">{sku.reservado}</td>
              <td className="py-2.5 pl-3 text-right font-semibold text-ink">
                {sku.precoVenda ? formatCurrency(Number(sku.precoVenda)) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
