"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  CheckCircle2,
  Play,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getCompanyId } from "@/lib/api";
import {
  listAutomationRules,
  runAutomationRules,
  saveAutomationRules,
  type AutomationRuleRecord,
} from "@/lib/services/fase2-service";
import { formatDate } from "@/lib/utils";

const RULE_DESCRIPTIONS: Record<
  string,
  { description: string; thresholdLabel: string; unit: string }
> = {
  LOW_STOCK: {
    description:
      "Dispara alertas internos quando produtos atingem saldo igual ou inferior ao estoque mínimo configurado.",
    thresholdLabel: "Limite padrão (unidades)",
    unit: "un.",
  },
  OVERDUE_BOLETO: {
    description:
      "Monitora boletos e títulos vencidos e gera avisos de cobrança no sino de alertas.",
    thresholdLabel: "Dias de atraso",
    unit: "dia(s)",
  },
  CERT_EXPIRING: {
    description:
      "Avisa antecipadamente quando o Certificado Digital A1 está próximo da data de vencimento.",
    thresholdLabel: "Antecedência (dias)",
    unit: "dia(s)",
  },
  DEFAULTING_CLIENT: {
    description:
      "Identifica clientes com contas a receber vencidas acumuladas acima do limite definido.",
    thresholdLabel: "Títulos vencidos",
    unit: "título(s)",
  },
};

export function AutomationRealView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();
  const [draftRules, setDraftRules] = useState<AutomationRuleRecord[]>([]);

  const rulesQuery = useQuery({
    queryKey: ["operations-automation-rules", companyId],
    queryFn: () => listAutomationRules(companyId!),
    enabled: Boolean(companyId),
  });

  useEffect(() => {
    if (rulesQuery.data) {
      setDraftRules(rulesQuery.data);
    }
  }, [rulesQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      saveAutomationRules(
        draftRules.map((r) => ({
          ruleType: r.ruleType,
          name: r.name,
          enabled: r.enabled,
          thresholdNumber: r.thresholdNumber ?? 0,
        })),
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Regras salvas",
        description: res.message || "Configurações de automação atualizadas.",
      });
      queryClient.invalidateQueries({ queryKey: ["operations-automation-rules", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar regras", description: err.message, tone: "error" });
    },
  });

  const runMutation = useMutation({
    mutationFn: () => runAutomationRules(companyId!),
    onSuccess: (res) => {
      const count = res.totalAlertsCreated ?? res.alertsCreated ?? 0;
      notify({
        title: "Execução concluída",
        description:
          res.message ||
          (count > 0
            ? `${count} novo(s) alerta(s) criado(s) no sino de notificações.`
            : "Nenhuma nova pendência encontrada nas regras ativas."),
      });
      queryClient.invalidateQueries({ queryKey: ["operations-automation-rules", companyId] });
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao executar regras", description: err.message, tone: "error" });
    },
  });

  const toggleRule = (ruleType: string) => {
    setDraftRules((prev) =>
      prev.map((r) => (r.ruleType === ruleType ? { ...r, enabled: !r.enabled } : r)),
    );
  };

  const updateThreshold = (ruleType: string, value: string) => {
    const parsed = value === "" ? 0 : Math.max(0, Number(value));
    setDraftRules((prev) =>
      prev.map((r) => (r.ruleType === ruleType ? { ...r, thresholdNumber: parsed } : r)),
    );
  };

  const activeCount = draftRules.filter((r) => r.enabled).length;

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Operações • Monitoramento Automático"
        title="Automação & Alertas Inteligentes"
        description="Ative regras operacionais para Estoque Mínimo, Boleto Vencido, Certificado Vencendo e Cliente Inadimplente com disparo direto no sino de alertas."
        icon={Sparkles}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/alerts">
                <BellRing className="h-4 w-4" />
                Abrir Central de Alertas
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? "Salvando..." : "Salvar Regras"}
            </Button>
            <Button
              variant="lime"
              size="sm"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate()}
            >
              <Play className="h-4 w-4" />
              {runMutation.isPending ? "Executando..." : "Executar Regras Agora"}
            </Button>
          </div>
        }
      />

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <p className="text-xs font-bold text-ink">
            {activeCount} de {draftRules.length} regra(s) ativa(s). Os alertas gerados aparecem no
            sino do topo e em{" "}
            <Link href="/alerts" className="underline">
              /alerts
            </Link>
            .
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => rulesQuery.refetch()}
          disabled={rulesQuery.isFetching}
        >
          <RefreshCw className="h-4 w-4" />
          Recarregar
        </Button>
      </Card>

      {rulesQuery.isLoading ? (
        <Card className="p-10 text-center text-xs text-subtle">
          Carregando regras de automação...
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {draftRules.map((rule) => {
            const meta = RULE_DESCRIPTIONS[rule.ruleType] ?? {
              description: "Regra operacional automatizada.",
              thresholdLabel: "Parâmetro",
              unit: "",
            };

            return (
              <Card key={rule.ruleType} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-extrabold text-ink">{rule.name}</h2>
                        <Badge variant={rule.enabled ? "success" : "neutral"}>
                          {rule.enabled ? "Ativa" : "Inativa"}
                        </Badge>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-subtle">{meta.description}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={rule.enabled ? "default" : "outline"}
                      onClick={() => toggleRule(rule.ruleType)}
                    >
                      {rule.enabled ? "Desativar" : "Ativar"}
                    </Button>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-extrabold text-ink">
                        {meta.thresholdLabel}
                      </span>
                      <Input
                        type="number"
                        min="0"
                        value={rule.thresholdNumber ?? 0}
                        onChange={(e) => updateThreshold(rule.ruleType, e.target.value)}
                        className="h-9 text-xs"
                      />
                    </label>
                    <div className="rounded-xl bg-muted/60 px-3 py-2 text-[11px]">
                      <p className="font-bold text-subtle">Última execução</p>
                      <p className="mt-0.5 font-extrabold text-ink">
                        {rule.lastRunAt ? formatDate(rule.lastRunAt, true) : "Nunca executada"}
                      </p>
                      <p className="text-[10px] text-subtle">
                        {rule.lastAlertsCount} alerta(s) na última rodada
                      </p>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
