"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Handshake, Plus, RefreshCw, Save, X } from "lucide-react";
import { useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  createWorkshop,
  listShoeModels,
  listWorkshops,
  updateWorkshop,
  type ShoeWorkshop,
} from "@/lib/services/fabrica-service";
import { formatCurrency } from "@/lib/utils";

export function BancasView() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [telefone, setTelefone] = useState("");
  const [contato, setContato] = useState("");
  const [endereco, setEndereco] = useState("");
  const [modelosAtendidos, setModelosAtendidos] = useState<string[]>([]);
  const [precoSimples, setPrecoSimples] = useState("12");
  const [precoMedio, setPrecoMedio] = useState("18");
  const [precoComplexo, setPrecoComplexo] = useState("26");
  const [prazoDias, setPrazoDias] = useState("5");
  const [formaPagamento, setFormaPagamento] = useState("Pix");

  const workshopsQuery = useQuery({
    queryKey: ["fabrica", "bancas"],
    queryFn: () => listWorkshops(),
  });

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const resetForm = () => {
    setEditingId(null);
    setNome("");
    setCnpj("");
    setTelefone("");
    setContato("");
    setEndereco("");
    setModelosAtendidos([]);
    setPrecoSimples("12");
    setPrecoMedio("18");
    setPrecoComplexo("26");
    setPrazoDias("5");
    setFormaPagamento("Pix");
    setShowForm(false);
  };

  const startEdit = (w: ShoeWorkshop) => {
    setEditingId(w.id);
    setNome(w.nome);
    setCnpj(w.cnpj ?? "");
    setTelefone(w.telefone);
    setContato(w.contato ?? "");
    setEndereco(w.endereco);
    setModelosAtendidos(Array.isArray(w.modelosAtendidosJson) ? w.modelosAtendidosJson : []);
    setPrecoSimples(String(w.precosComplexidadeJson?.simples ?? 12));
    setPrecoMedio(String(w.precosComplexidadeJson?.medio ?? 18));
    setPrecoComplexo(String(w.precosComplexidadeJson?.complexo ?? 26));
    setPrazoDias(String(w.prazoDias ?? 5));
    setFormaPagamento(w.formaPagamento ?? "Pix");
    setShowForm(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        nome: nome.trim(),
        cnpj: cnpj.trim() || null,
        telefone: telefone.trim(),
        contato: contato.trim() || null,
        endereco: endereco.trim(),
        modelosAtendidosJson: modelosAtendidos,
        precosComplexidadeJson: {
          simples: Number(precoSimples) || 0,
          medio: Number(precoMedio) || 0,
          complexo: Number(precoComplexo) || 0,
        },
        prazoDias: Number(prazoDias) || 5,
        formaPagamento,
      };
      return editingId ? updateWorkshop(editingId, payload) : createWorkshop(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "bancas"] });
      notify({
        title: editingId ? "Banca atualizada" : "Banca cadastrada",
        tone: "success",
      });
      resetForm();
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar banca", description: err.message, tone: "error" });
    },
  });

  const ranked = useMemo(() => {
    return [...(workshopsQuery.data ?? [])].sort(
      (a, b) => (b.taxaAprovacao ?? 100) - (a.taxaAprovacao ?? 100),
    );
  }, [workshopsQuery.data]);

  const toggleModel = (modelId: string) => {
    setModelosAtendidos((prev) =>
      prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId],
    );
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Handshake className="h-4 w-4" />
            <span>Fábrica de Calçado · Terceirização</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Bancas de Pesponto
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Cadastro de bancas terceirizadas, modelos atendidos, tabela de preços por complexidade e ranking de qualidade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => workshopsQuery.refetch()}
            disabled={workshopsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${workshopsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showForm ? "Fechar Formulário" : "Nova Banca"}
          </Button>
        </div>
      </div>

      {showForm && (
        <Card className="p-5">
          <h2 className="mb-4 text-base font-extrabold text-ink">
            {editingId ? "Editar Banca de Pesponto" : "Cadastrar Banca de Pesponto"}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Nome da Banca *</label>
                <Input value={nome} onChange={(e) => setNome(e.target.value)} required placeholder="Ex.: Banca Pesponto São José" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">CNPJ (opcional)</label>
                <Input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0001-00" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Telefone *</label>
                <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} required placeholder="(16) 99999-0000" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Contato</label>
                <Input value={contato} onChange={(e) => setContato(e.target.value)} placeholder="Responsável" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Endereço *</label>
                <Input value={endereco} onChange={(e) => setEndereco(e.target.value)} required placeholder="Rua, número, bairro, cidade" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Simples (R$/par)</label>
                <Input type="number" step="0.01" min="0" value={precoSimples} onChange={(e) => setPrecoSimples(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Médio (R$/par)</label>
                <Input type="number" step="0.01" min="0" value={precoMedio} onChange={(e) => setPrecoMedio(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Complexo (R$/par)</label>
                <Input type="number" step="0.01" min="0" value={precoComplexo} onChange={(e) => setPrecoComplexo(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Prazo (dias)</label>
                <Input type="number" min="1" value={prazoDias} onChange={(e) => setPrazoDias(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-subtle">Pagamento</label>
                <select
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value)}
                  className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
                >
                  <option value="Pix">Pix</option>
                  <option value="Boleto">Boleto</option>
                  <option value="TED">TED / Transferência</option>
                  <option value="Dinheiro">Dinheiro</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase text-subtle">
                Modelos Atendidos ({modelosAtendidos.length} selecionado(s))
              </label>
              <div className="flex flex-wrap gap-2">
                {(modelsQuery.data ?? []).map((m) => {
                  const selected = modelosAtendidos.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleModel(m.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        selected
                          ? "border-ink bg-ink text-white"
                          : "border-line bg-white text-ink hover:bg-muted"
                      }`}
                    >
                      {m.code} · {m.nomeModelo}
                    </button>
                  );
                })}
                {(modelsQuery.data ?? []).length === 0 && (
                  <span className="text-xs text-subtle">Nenhum modelo cadastrado ainda.</span>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4" />
                {saveMutation.isPending ? "Salvando..." : "Salvar Banca"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-amber-600" />
          <h2 className="text-base font-extrabold text-ink">
            Bancas Cadastradas &amp; Ranking de Qualidade ({ranked.length})
          </h2>
        </div>

        {workshopsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando bancas...</div>
        ) : ranked.length === 0 ? (
          <div className="py-10 text-center text-sm text-subtle">
            Nenhuma banca cadastrada. Clique em &ldquo;Nova Banca&rdquo; para começar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Banca / Contato</th>
                  <th className="py-3 px-3">Preços (Simp / Méd / Comp)</th>
                  <th className="py-3 px-3">Prazo / Pgto</th>
                  <th className="py-3 px-3">Modelos</th>
                  <th className="py-3 px-3">Qualidade</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ranked.map((w, idx) => {
                  const qualidade = w.taxaAprovacao ?? 100;
                  return (
                    <tr key={w.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-3">
                        <p className="font-bold text-ink">
                          #{idx + 1} · {w.nome}
                        </p>
                        <p className="text-xs text-subtle">
                          {w.telefone} {w.contato ? `· ${w.contato}` : ""}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-ink">
                        {formatCurrency(Number(w.precosComplexidadeJson?.simples ?? 0))} /{" "}
                        {formatCurrency(Number(w.precosComplexidadeJson?.medio ?? 0))} /{" "}
                        {formatCurrency(Number(w.precosComplexidadeJson?.complexo ?? 0))}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <p className="font-bold text-ink">{w.prazoDias} dias</p>
                        <p className="text-subtle">{w.formaPagamento}</p>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-ink">
                        {Array.isArray(w.modelosAtendidosJson) && w.modelosAtendidosJson.length > 0
                          ? `${w.modelosAtendidosJson.length} modelo(s)`
                          : "Todos"}
                      </td>
                      <td className="py-3 px-3">
                        <Badge
                          variant={
                            qualidade >= 95 ? "success" : qualidade >= 85 ? "warning" : "danger"
                          }
                        >
                          {qualidade.toFixed(1)}% aprov.
                        </Badge>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            onEdit={() => startEdit(w)}
                            editTitle="Editar banca"
                            extraActions={[
                              {
                                label: "Ver Remessas",
                                href: `/fabrica/banca/remessas?bancaId=${w.id}`,
                              },
                            ]}
                          />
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
