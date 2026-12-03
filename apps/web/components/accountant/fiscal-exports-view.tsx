"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createFiscalExport, downloadFiscalExport, listAccountantCompanies, listFiscalBookPreparations, listFiscalExports, validateFiscalExport, type AccountantCompany, type FiscalBookPreparationSummary, type FiscalExport, type SpedValidationIssue, type SpedValidationSummary } from "@/lib/services/accountant-documents-service";

const can = (company: AccountantCompany | null, action: "read" | "generate" | "download") => company?.accessLevel === "FULL" || !!company?.permissions.includes(`fiscal.export.${action}`);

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
  const companies = useQuery({ queryKey: ["accountant", "companies"], queryFn: listAccountantCompanies });
  const company = selectedCompany ?? companies.data?.data[0] ?? null;
  const preparations = useQuery({ queryKey: ["fiscal-exports", "preparations", company?.company.id], queryFn: () => listFiscalBookPreparations({ companyId: company!.company.id, officeId: company!.office.id }), enabled: !!company });
  const exports = useQuery({ queryKey: ["fiscal-exports", company?.company.id], queryFn: () => listFiscalExports({ companyId: company!.company.id, officeId: company!.office.id }), enabled: !!company && can(company, "read") });
  const validate = useMutation({
    mutationFn: () => validateFiscalExport({ companyId: company!.company.id, officeId: company!.office.id, preparationId: selectedPreparationId }),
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
  const generate = useMutation({ mutationFn: (type: FiscalExport["type"]) => createFiscalExport({ companyId: company!.company.id, officeId: company!.office.id, preparationId: selectedPreparationId, type }), onSuccess: () => { setValidation("Arquivo local gerado com sucesso."); queryClient.invalidateQueries({ queryKey: ["fiscal-exports"] }); }, onError: (error: Error) => setValidation(error.message) });
  const readyPreparations = (preparations.data?.data as FiscalBookPreparationSummary[] | undefined)?.filter((item) => item.status === "READY") ?? [];

  return <>
    <PageHeader eyebrow="Contabilidade" title="Exportações fiscais" description="Arquivo gerado para conferência. Não há transmissão automática à SEFAZ." />
    <Card className="mb-4 space-y-3 p-4">
      {!company ? "Nenhuma empresa liberada." : <>
        <select value={`${company.office.id}:${company.company.id}`} onChange={(event) => { setSelectedCompany(companies.data?.data.find((item) => `${item.office.id}:${item.company.id}` === event.target.value) ?? null); setSelectedPreparationId(""); }}>
          {companies.data?.data.map((item) => <option key={item.company.id} value={`${item.office.id}:${item.company.id}`}>{item.company.tradeName || item.company.legalName}</option>)}
        </select>
        <select value={selectedPreparationId} onChange={(event) => setSelectedPreparationId(event.target.value)}><option value="">Selecione pré-escrituração READY</option>{readyPreparations.map((item) => <option key={item.id} value={item.id}>{item.periodMonth}/{item.periodYear} · {item.documentsCount} documentos</option>)}</select>
        <div className="flex flex-wrap gap-2"><Button disabled={!selectedPreparationId || !can(company, "generate")} onClick={() => validate.mutate()}>Validar</Button><Button disabled={!selectedPreparationId || !can(company, "generate")} onClick={() => generate.mutate("SPED_FISCAL")}>Gerar SPED Fiscal</Button><Button disabled={!selectedPreparationId || !can(company, "generate")} variant="outline" onClick={() => generate.mutate("SINTEGRA")}>Gerar SINTEGRA</Button></div>
        {validation && <p role="status">{validation}</p>}
        {spedValidation && (
          <div className="space-y-2 rounded-lg border border-line bg-muted/20 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">Validador PVA Local</strong>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={spedValidation.valid ? "default" : "destructive"}>
                  {spedValidation.valid ? "Apto para PVA" : `${spedValidation.errors.length} erro(s) bloqueante(s)`}
                </Badge>
                <Badge variant="outline">{spedValidation.lineCount} linhas</Badge>
                <Badge variant="secondary">{spedValidation.warnings.length} alerta(s)</Badge>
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
      </>}
    </Card>
    <Card className="p-4"><h2 className="mb-3 font-semibold">Histórico</h2>{exports.isLoading ? "Carregando…" : exports.isError ? <Button onClick={() => exports.refetch()}>Tentar novamente</Button> : !exports.data?.data.length ? "Nenhuma geração local." : <div className="space-y-2">{exports.data.data.map((item) => <div className="flex flex-wrap items-center gap-2 border-b py-2" key={item.id}><Badge>{item.type}</Badge><span>{item.periodMonth}/{item.periodYear}</span><span className="text-xs">{item.contentHash}</span><span>{new Date(item.generatedAt).toLocaleString("pt-BR")}</span><Badge>{item.status}</Badge><Button size="sm" disabled={!can(company, "download")} onClick={() => downloadFiscalExport({ companyId: company!.company.id, officeId: company!.office.id, exportId: item.id, fileName: item.fileName })}>Download</Button></div>)}</div>}</Card>
  </>;
}
