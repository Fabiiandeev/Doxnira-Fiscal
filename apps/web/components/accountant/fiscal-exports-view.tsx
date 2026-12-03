"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  autoFixAndRegenerateSped,
  createFiscalExport,
  createSpedAdjustment,
  createSpedRetOperation,
  deleteSpedAdjustment,
  deleteSpedRetOperation,
  downloadFiscalExport,
  listAccountantCompanies,
  listFiscalBookPreparations,
  listFiscalExports,
  listSpedAdjustments,
  listSpedRetOperations,
  validateFiscalExport,
  type AccountantCompany,
  type FiscalBookPreparationSummary,
  type FiscalExport,
  type SpedAdjustmentItem,
  type SpedValidationIssue,
  type SpedValidationSummary,
} from "@/lib/services/accountant-documents-service";

const can = (company: AccountantCompany | null, action: "read" | "generate" | "download") =>
  company?.accessLevel === "FULL" || !!company?.permissions.includes(`fiscal.export.${action}`);

function formatSpedIssue(issue: SpedValidationIssue | string): string {
  if (typeof issue === "string") return issue;
  const prefix = [issue.register, issue.code, issue.line ? `linha ${issue.line}` : null].filter(Boolean).join(" · ");
  const text = issue.message || issue.description || "Inconsistência detectada no arquivo SPED.";
  return prefix ? `[${prefix}] ${text}` : text;
}

export function FiscalExportsView() {
  const queryClient = useQueryClient();
  const [selectedCompany, setSelectedCompany] = useState<AccountantCompany | null>(null);
  const [selectedPreparationId, setSelectedPreparationId] = useState("");
  const [validation, setValidation] = useState<string | null>(null);
  const [spedValidation, setSpedValidation] = useState<SpedValidationSummary | null>(null);

  // Form Ajustes SPED
  const [adjRegister, setAdjRegister] = useState<SpedAdjustmentItem["register"]>("E111");
  const [adjCode, setAdjCode] = useState("SP000001");
  const [adjUf, setAdjUf] = useState("SP");
  const [adjDesc, setAdjDesc] = useState("");
  const [adjAmount, setAdjAmount] = useState("");

  // Form Operações RET
  const [retIndOper, setRetIndOper] = useState("01");
  const [retUnidImob, setRetUnidImob] = useState("01");
  const [retIdentEmp, setRetIdentEmp] = useState("");
  const [retRate, setRetRate] = useState("4");
  const [retVlTotRec, setRetVlTotRec] = useState("");
  const [retSubUf, setRetSubUf] = useState("SP");

  const companies = useQuery({ queryKey: ["accountant", "companies"], queryFn: listAccountantCompanies });
  const company = selectedCompany ?? companies.data?.data[0] ?? null;
  const preparations = useQuery({
    queryKey: ["fiscal-exports", "preparations", company?.company.id],
    queryFn: () => listFiscalBookPreparations({ companyId: company!.company.id, officeId: company!.office.id }),
    enabled: !!company,
  });
  const exports = useQuery({
    queryKey: ["fiscal-exports", company?.company.id],
    queryFn: () => listFiscalExports({ companyId: company!.company.id, officeId: company!.office.id }),
    enabled: !!company && can(company, "read"),
  });
  const readyPreparations =
    (preparations.data?.data as FiscalBookPreparationSummary[] | undefined)?.filter((item) => item.status === "READY") ?? [];
  const activePrep = readyPreparations.find((p) => p.id === selectedPreparationId) ?? readyPreparations[0] ?? null;
  const periodYear = activePrep?.periodYear ?? new Date().getFullYear();
  const periodMonth = activePrep?.periodMonth ?? new Date().getMonth() + 1;

  const adjustments = useQuery({
    queryKey: ["sped-adjustments", company?.company.id, periodYear, periodMonth],
    queryFn: () =>
      listSpedAdjustments({
        companyId: company!.company.id,
        officeId: company!.office.id,
        periodYear,
        periodMonth,
      }),
    enabled: !!company && can(company, "read"),
  });

  const retOps = useQuery({
    queryKey: ["sped-ret-operations", company?.company.id, periodYear, periodMonth],
    queryFn: () =>
      listSpedRetOperations({
        companyId: company!.company.id,
        officeId: company!.office.id,
        periodYear,
        periodMonth,
      }),
    enabled: !!company && can(company, "read"),
  });

  const validate = useMutation({
    mutationFn: () =>
      validateFiscalExport({
        companyId: company!.company.id,
        officeId: company!.office.id,
        preparationId: selectedPreparationId,
      }),
    onSuccess: (data) => {
      setSpedValidation(data.spedValidation ?? null);
      setValidation(
        data.spedValidation && !data.spedValidation.valid
          ? `Validador PVA Local encontrou ${data.spedValidation.errors.length} erro(s) bloqueante(s).`
          : "Pré-escrituração pronta para conferência.",
      );
    },
    onError: (error: Error) => {
      setSpedValidation(null);
      setValidation(error.message);
    },
  });

  const autoFix = useMutation({
    mutationFn: () =>
      autoFixAndRegenerateSped({
        companyId: company!.company.id,
        officeId: company!.office.id,
        preparationId: selectedPreparationId,
      }),
    onSuccess: (data) => {
      setSpedValidation(data.validation);
      setValidation(
        `Autocorreção concluída (${data.fixesApplied.length} ajuste(s) aplicado(s)) e novo SPED regenerado.`,
      );
      queryClient.invalidateQueries({ queryKey: ["fiscal-exports"] });
    },
    onError: (error: Error) => setValidation(error.message),
  });

  const generate = useMutation({
    mutationFn: (type: FiscalExport["type"]) =>
      createFiscalExport({
        companyId: company!.company.id,
        officeId: company!.office.id,
        preparationId: selectedPreparationId,
        type,
      }),
    onSuccess: () => {
      setValidation("Arquivo local gerado com sucesso.");
      queryClient.invalidateQueries({ queryKey: ["fiscal-exports"] });
    },
    onError: (error: Error) => setValidation(error.message),
  });

  const addAdjustment = useMutation({
    mutationFn: () =>
      createSpedAdjustment({
        companyId: company!.company.id,
        officeId: company!.office.id,
        periodYear,
        periodMonth,
        register: adjRegister,
        code: adjCode,
        uf: adjUf,
        description: adjDesc,
        amount: Number(adjAmount || 0),
        ...(adjRegister.startsWith("M") ? { indAj: "0" as const } : {}),
      }),
    onSuccess: () => {
      setAdjDesc("");
      setAdjAmount("");
      queryClient.invalidateQueries({ queryKey: ["sped-adjustments"] });
    },
  });

  const removeAdjustment = useMutation({
    mutationFn: (adjustmentId: string) =>
      deleteSpedAdjustment({ companyId: company!.company.id, officeId: company!.office.id, adjustmentId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sped-adjustments"] }),
  });

  const addRet = useMutation({
    mutationFn: () =>
      createSpedRetOperation({
        companyId: company!.company.id,
        officeId: company!.office.id,
        periodYear,
        periodMonth,
        indOper: retIndOper,
        unidImob: retUnidImob,
        identEmp: retIdentEmp,
        retRate: Number(retRate),
        vlTotRec: Number(retVlTotRec || 0),
        subApuracaoUf: retSubUf || undefined,
      }),
    onSuccess: () => {
      setRetIdentEmp("");
      setRetVlTotRec("");
      queryClient.invalidateQueries({ queryKey: ["sped-ret-operations"] });
    },
  });

  const removeRet = useMutation({
    mutationFn: (operationId: string) =>
      deleteSpedRetOperation({ companyId: company!.company.id, officeId: company!.office.id, operationId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sped-ret-operations"] }),
  });

  return (
    <>
      <PageHeader
        eyebrow="Contabilidade · EFD ICMS/IPI · EFD-Contribuições · RET"
        title="Exportações fiscais (SPED / PVA)"
        description="Arquivo gerado para conferência, ajustes de apuração, operações RET e validação PVA local."
      />

      <Card className="mb-4 space-y-3 p-4">
        {!company ? (
          "Nenhuma empresa liberada."
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <select
                value={`${company.office.id}:${company.company.id}`}
                onChange={(event) => {
                  setSelectedCompany(
                    companies.data?.data.find(
                      (item) => `${item.office.id}:${item.company.id}` === event.target.value,
                    ) ?? null,
                  );
                  setSelectedPreparationId("");
                }}
              >
                {companies.data?.data.map((item) => (
                  <option key={item.company.id} value={`${item.office.id}:${item.company.id}`}>
                    {item.company.tradeName || item.company.legalName}
                  </option>
                ))}
              </select>
              <select
                value={selectedPreparationId}
                onChange={(event) => setSelectedPreparationId(event.target.value)}
              >
                <option value="">Selecione pré-escrituração READY</option>
                {readyPreparations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.periodMonth}/{item.periodYear} · {item.documentsCount} documentos
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!selectedPreparationId || !can(company, "generate")} onClick={() => validate.mutate()}>
                Validar
              </Button>
              <Button
                disabled={!selectedPreparationId || !can(company, "generate")}
                onClick={() => generate.mutate("SPED_FISCAL")}
              >
                Gerar SPED Fiscal
              </Button>
              <Button
                disabled={!selectedPreparationId || !can(company, "generate")}
                variant="outline"
                onClick={() => generate.mutate("SINTEGRA")}
              >
                Gerar SINTEGRA
              </Button>
            </div>
            {validation && <p role="status">{validation}</p>}
            {spedValidation && (
              <div className="space-y-2 rounded-lg border border-line bg-muted/20 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">Validador PVA Local</strong>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={spedValidation.valid ? "default" : "destructive"}>
                      {spedValidation.valid
                        ? "Apto para PVA"
                        : `${spedValidation.errors.length} erro(s) bloqueante(s)`}
                    </Badge>
                    <Badge variant="outline">{spedValidation.lineCount} linhas</Badge>
                    <Badge variant="secondary">{spedValidation.warnings.length} alerta(s)</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!selectedPreparationId || !can(company, "generate") || autoFix.isPending}
                      onClick={() => autoFix.mutate()}
                    >
                      {autoFix.isPending
                        ? "Corrigindo..."
                        : "Corrigir Automaticamente & Regenerar SPED"}
                    </Button>
                  </div>
                </div>
                <p className="text-subtle">
                  Verificação local de Bloco 0, COD_SIT (02/04/05), RET (F200/F205/F210) e Códigos de Ajuste (E111..E116, C197, M220/M620) antes do download do arquivo .txt.
                </p>
                {spedValidation.errors.length > 0 && (
                  <div className="rounded border border-red-300 bg-red-50/70 p-2 text-red-800">
                    <div className="mb-1 font-semibold">Erros bloqueantes</div>
                    <ul className="list-disc space-y-1 pl-4">
                      {spedValidation.errors.map((err, idx) => (
                        <li key={idx}>{formatSpedIssue(err)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {spedValidation.warnings.length > 0 && (
                  <div className="rounded border border-amber-300 bg-amber-50/70 p-2 text-amber-900">
                    <div className="mb-1 font-semibold">Alertas PVA</div>
                    <ul className="list-disc space-y-1 pl-4">
                      {spedValidation.warnings.map((warn, idx) => (
                        <li key={idx}>{formatSpedIssue(warn)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {company && (
        <Card className="mb-4 p-4">
          <Tabs defaultValue="adjustments">
            <TabsList>
              <TabsTrigger value="adjustments">Ajustes de Apuração (E111 / C197 / M220)</TabsTrigger>
              <TabsTrigger value="ret">Operações RET (F200 / F205)</TabsTrigger>
            </TabsList>
            <TabsContent value="adjustments" className="space-y-3 pt-3">
              <div className="grid gap-2 md:grid-cols-6">
                <select
                  value={adjRegister}
                  onChange={(e) => setAdjRegister(e.target.value as SpedAdjustmentItem["register"])}
                  className="rounded border px-2 py-1 text-xs"
                >
                  <option value="E111">E111</option>
                  <option value="C197">C197</option>
                  <option value="D197">D197</option>
                  <option value="M110">M110</option>
                  <option value="M220">M220</option>
                  <option value="M510">M510</option>
                  <option value="M620">M620</option>
                </select>
                <Input value={adjCode} onChange={(e) => setAdjCode(e.target.value)} placeholder="Código (ex: SP000001)" />
                <Input value={adjUf} onChange={(e) => setAdjUf(e.target.value.toUpperCase())} maxLength={2} placeholder="UF" />
                <Input value={adjDesc} onChange={(e) => setAdjDesc(e.target.value)} placeholder="Descrição do ajuste" />
                <Input type="number" step="0.01" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} placeholder="Valor (R$)" />
                <Button
                  disabled={!can(company, "generate") || !adjDesc || addAdjustment.isPending}
                  onClick={() => addAdjustment.mutate()}
                >
                  Adicionar Ajuste
                </Button>
              </div>
              <div className="space-y-1 text-xs">
                {(adjustments.data?.data || []).map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded border p-2">
                    <span>
                      <strong>{item.register}</strong> · {item.code} ({item.uf}) — {item.description} · R$ {Number(item.amount).toFixed(2)}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => removeAdjustment.mutate(item.id)}>
                      Remover
                    </Button>
                  </div>
                ))}
              </div>
            </TabsContent>
            <TabsContent value="ret" className="space-y-3 pt-3">
              <div className="grid gap-2 md:grid-cols-6">
                <Input value={retIndOper} onChange={(e) => setRetIndOper(e.target.value)} placeholder="IND_OPER (01)" />
                <Input value={retUnidImob} onChange={(e) => setRetUnidImob(e.target.value)} placeholder="UNID_IMOB (01)" />
                <Input value={retIdentEmp} onChange={(e) => setRetIdentEmp(e.target.value)} placeholder="Empreendimento" />
                <select value={retRate} onChange={(e) => setRetRate(e.target.value)} className="rounded border px-2 py-1 text-xs">
                  <option value="4">RET 4% (Padrão)</option>
                  <option value="1">RET 1% (PMCMV)</option>
                </select>
                <Input type="number" step="0.01" value={retVlTotRec} onChange={(e) => setRetVlTotRec(e.target.value)} placeholder="Receita RET (R$)" />
                <Button
                  disabled={!can(company, "generate") || !retIdentEmp || addRet.isPending}
                  onClick={() => addRet.mutate()}
                >
                  Adicionar RET
                </Button>
              </div>
              <div className="space-y-1 text-xs">
                {(retOps.data?.data || []).map((op) => (
                  <div key={op.id} className="flex items-center justify-between rounded border p-2">
                    <span>
                      <strong>F200</strong> · {op.identEmp} · RET {op.retRate}% · Receita R$ {Number(op.vlTotRec).toFixed(2)}
                      {op.subApuracaoUf ? ` · Sub-apuração ${op.subApuracaoUf}` : ""}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => removeRet.mutate(op.id)}>
                      Remover
                    </Button>
                  </div>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        </Card>
      )}

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">Histórico</h2>
        {exports.isLoading ? (
          "Carregando…"
        ) : exports.isError ? (
          <Button onClick={() => exports.refetch()}>Tentar novamente</Button>
        ) : !exports.data?.data.length ? (
          "Nenhuma geração local."
        ) : (
          <div className="space-y-2">
            {exports.data.data.map((item) => (
              <div className="flex flex-wrap items-center gap-2 border-b py-2" key={item.id}>
                <Badge>{item.type}</Badge>
                <span>
                  {item.periodMonth}/{item.periodYear}
                </span>
                <span className="text-xs">{item.contentHash}</span>
                <span>{new Date(item.generatedAt).toLocaleString("pt-BR")}</span>
                <Badge>{item.status}</Badge>
                <Button
                  size="sm"
                  disabled={!can(company, "download")}
                  onClick={() =>
                    downloadFiscalExport({
                      companyId: company!.company.id,
                      officeId: company!.office.id,
                      exportId: item.id,
                      fileName: item.fileName,
                    })
                  }
                >
                  Download
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
