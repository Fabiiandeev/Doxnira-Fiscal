"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileText, Layers, Plus, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import { listShoeModels, type ShoeModel } from "@/lib/services/fabrica-service";
import { formatCurrency } from "@/lib/utils";

const STATUS_OPTIONS = ["TODOS", "Ativo", "Rascunho", "Inativo"] as const;

function statusBadgeVariant(status: string): "success" | "warning" | "neutral" {
  const normalized = status.toLowerCase();
  if (normalized === "ativo") return "success";
  if (normalized === "rascunho") return "warning";
  return "neutral";
}

function complexidadeLabel(value: string): string {
  if (value === "simples") return "Simples";
  if (value === "complexo") return "Complexo";
  return "Médio";
}

export function ModelosListView() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("TODOS");

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos", statusFilter],
    queryFn: () =>
      listShoeModels(statusFilter !== "TODOS" ? { status: statusFilter } : undefined),
  });

  const filtered = useMemo(() => {
    const list = modelsQuery.data ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((item) =>
      [item.code, item.nomeModelo, item.corNome, item.corPantone, item.formaId, item.construcao]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [modelsQuery.data, search]);

  const totalAtivos = useMemo(
    () => (modelsQuery.data ?? []).filter((m) => m.status.toLowerCase() === "ativo").length,
    [modelsQuery.data],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Layers className="h-4 w-4" />
            <span>Fábrica de Calçado · Engenharia</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Modelos, Grade &amp; Ficha Técnica
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Cadastro de modelos com Pantone, forma, grade de SKUs (1ª e 2ª linha), ficha técnica versionada e BOM.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => modelsQuery.refetch()}
            disabled={modelsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${modelsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/fabrica/modelos/novo">
              <Plus className="h-4 w-4" />
              Novo Modelo
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Total de Modelos</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{(modelsQuery.data ?? []).length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Modelos Ativos</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{totalAtivos}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Padrão Cor</p>
          <p className="mt-1 text-sm font-bold text-ink">Pantone TCX/TPG/TPX · ΔE00 ≤ 1,5</p>
        </Card>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, modelo, cor, Pantone ou forma..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === st
                    ? "bg-ink text-white"
                    : "border border-line bg-white text-ink hover:bg-muted"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {modelsQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando modelos...</div>
        ) : modelsQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(modelsQuery.error as Error)?.message || "Erro ao carregar modelos."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum modelo encontrado.</p>
            <p className="mt-1 text-xs text-subtle">
              Cadastre o primeiro modelo de calçado para gerar a grade de SKUs e a ficha técnica.
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/fabrica/modelos/novo">
                <Plus className="h-4 w-4" />
                Novo Modelo
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Código / Modelo</th>
                  <th className="py-3 px-3">Cor / Pantone</th>
                  <th className="py-3 px-3">Forma / Grade</th>
                  <th className="py-3 px-3">Construção</th>
                  <th className="py-3 px-3">Banca / Ficha</th>
                  <th className="py-3 px-3">Preço Sug.</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((model: ShoeModel) => (
                  <tr key={model.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        {model.goldenSampleFoto ? (
                          <img
                            src={model.goldenSampleFoto}
                            alt={model.nomeModelo}
                            className="h-10 w-10 shrink-0 rounded-lg border border-line object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-muted text-xs font-bold text-subtle">
                            {model.code.slice(0, 3)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <Link
                            href={`/fabrica/modelos/${model.id}`}
                            className="font-bold text-ink hover:underline"
                          >
                            {model.nomeModelo}
                          </Link>
                          <p className="text-xs text-subtle">{model.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-ink">{model.corNome}</p>
                      <p className="text-xs text-subtle">
                        {model.corPantone} · ΔE ≤ {Number(model.toleranciaDeltaE || 1.5).toFixed(1)}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-ink">Forma {model.formaId}</p>
                      <p className="text-xs text-subtle">
                        Grade {model.gradeInicio}–{model.gradeFim} (Base {model.baseTamanho})
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs font-medium text-ink">
                      {model.construcao}
                    </td>
                    <td className="py-3 px-3">
                      <p className="text-xs font-semibold text-ink">
                        {complexidadeLabel(model.complexidadeBanca)}
                      </p>
                      <p className="text-xs text-subtle">Ficha v{model.currentTechVersion || 1}</p>
                    </td>
                    <td className="py-3 px-3 font-semibold text-ink">
                      {model.precoVendaSugerido
                        ? formatCurrency(Number(model.precoVendaSugerido))
                        : "—"}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={statusBadgeVariant(model.status)}>{model.status}</Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/fabrica/modelos/${model.id}`}
                          viewTitle="Ver modelo e SKUs"
                          extraActions={[
                            {
                              label: "Ficha Técnica",
                              href: `/fabrica/modelos/${model.id}/ficha`,
                              icon: FileText,
                            },
                            {
                              label: "BOM por Grade",
                              href: `/fabrica/bom?modelId=${model.id}`,
                              icon: ClipboardList,
                            },
                          ]}
                        />
                      </div>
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
