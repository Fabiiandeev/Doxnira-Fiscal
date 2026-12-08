"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search, Shield, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { notify } from "@/components/toast-viewport";
import {
  createFiscalRule,
  deleteFiscalRule,
  getFiscalRules,
  type FiscalRuleRecord,
} from "@/lib/services/fiscal/fiscal-ai-overview-service";

export function FiscalRulesView() {
  const [rules, setRules] = useState<FiscalRuleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [taxRegime, setTaxRegime] = useState("SIMPLES_NACIONAL");
  const [taxType, setTaxType] = useState("ICMS");
  const [uf, setUf] = useState("");
  const [cfop, setCfop] = useState("");
  const [ncm, setNcm] = useState("");
  const [cst, setCst] = useState("");
  const [rate, setRate] = useState("0");
  const [operationDirection, setOperationDirection] = useState("OUTBOUND");
  const [creditAllowed, setCreditAllowed] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getFiscalRules();
      setRules(data);
    } catch (error) {
      notify({
        title: "Erro ao carregar regras fiscais",
        description: error instanceof Error ? error.message : "Tente novamente.",
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((r) =>
      [r.taxType, r.taxRegime, r.cfop || "", r.ncm || "", r.uf || "", r.cst || "", r.csosn || ""]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [rules, search]);

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createFiscalRule({
        taxRegime,
        taxType,
        uf: uf.trim() || undefined,
        cfop: cfop.trim() || undefined,
        ncm: ncm.trim() || undefined,
        cst: cst.trim() || undefined,
        operationDirection,
        rate: Number(rate) || 0,
        creditAllowed,
      });
      notify({ title: "Regra fiscal criada com sucesso", tone: "success" });
      setShowForm(false);
      setUf("");
      setCfop("");
      setNcm("");
      setCst("");
      setRate("0");
      setCreditAllowed(false);
      await loadRules();
    } catch (error) {
      notify({
        title: "Erro ao criar regra fiscal",
        description: error instanceof Error ? error.message : "Verifique os dados informados.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    try {
      await deleteFiscalRule(ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      notify({ title: "Regra fiscal removida", tone: "success" });
    } catch (error) {
      notify({
        title: "Erro ao excluir regra",
        description: error instanceof Error ? error.message : "Tente novamente.",
        tone: "error",
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Regras Fiscais</h1>
          <p className="text-sm text-subtle">
            Motor de regras tributárias por regime, CFOP, NCM, UF e alíquota conectado ao banco de dados.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => void loadRules()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button variant="lime" onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nova regra
          </Button>
        </div>
      </div>

      {showForm ? (
        <Card className="p-4">
          <form onSubmit={handleCreateRule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Imposto</label>
              <Input value={taxType} onChange={(e) => setTaxType(e.target.value)} placeholder="ICMS, PIS, COFINS, IPI" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Regime Tributário</label>
              <Input value={taxRegime} onChange={(e) => setTaxRegime(e.target.value)} placeholder="SIMPLES_NACIONAL" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CFOP</label>
              <Input value={cfop} onChange={(e) => setCfop(e.target.value)} placeholder="Ex.: 5102" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">NCM</label>
              <Input value={ncm} onChange={(e) => setNcm(e.target.value)} placeholder="Ex.: 85171231" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">UF</label>
              <Input value={uf} onChange={(e) => setUf(e.target.value)} placeholder="Ex.: SP" maxLength={2} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">CST / CSOSN</label>
              <Input value={cst} onChange={(e) => setCst(e.target.value)} placeholder="Ex.: 00 ou 102" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Alíquota (%)</label>
              <Input type="number" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-subtle">Operação</label>
              <Input value={operationDirection} onChange={(e) => setOperationDirection(e.target.value)} placeholder="OUTBOUND ou INBOUND" />
            </div>
            <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
              <input
                id="credit-allowed"
                type="checkbox"
                checked={creditAllowed}
                onChange={(e) => setCreditAllowed(e.target.checked)}
                className="h-4 w-4 rounded border-line"
              />
              <label htmlFor="credit-allowed" className="text-sm">
                Permite aproveitamento de crédito tributário
              </label>
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="lime" disabled={saving}>
                  {saving ? "Salvando..." : "Salvar regra"}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      ) : null}

      <Card className="p-4">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por imposto, CFOP, NCM, UF..."
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-subtle">Carregando regras fiscais...</div>
        ) : filteredRules.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <Shield className="h-8 w-8 text-subtle" />
            <p className="font-semibold">Nenhuma regra fiscal cadastrada</p>
            <p className="text-sm text-subtle">
              Clique em &ldquo;Nova regra&rdquo; para cadastrar regras personalizadas por CFOP, NCM ou UF.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-muted/50 text-xs font-bold uppercase text-subtle">
                <th className="px-4 py-3">Imposto</th>
                <th className="px-4 py-3">Regime</th>
                <th className="px-4 py-3">CFOP</th>
                <th className="px-4 py-3">NCM</th>
                <th className="px-4 py-3">UF</th>
                <th className="px-4 py-3">Alíquota</th>
                <th className="px-4 py-3">Crédito</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredRules.map((rule) => (
                <tr key={rule.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-semibold">{rule.taxType}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{rule.taxRegime}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono">{rule.cfop || "—"}</td>
                  <td className="px-4 py-3 font-mono">{rule.ncm || "—"}</td>
                  <td className="px-4 py-3">{rule.uf || "Todas"}</td>
                  <td className="px-4 py-3 font-semibold">{rule.rate.toFixed(2)}%</td>
                  <td className="px-4 py-3">
                    <Badge variant={rule.creditAllowed ? "success" : "secondary"}>
                      {rule.creditAllowed ? "Sim" : "Não"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleDeleteRule(rule.id)}
                      title="Excluir regra"
                    >
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
