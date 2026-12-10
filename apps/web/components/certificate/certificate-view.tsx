"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  FileKey2,
  LockKeyhole,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { RemoveCompanyDialog } from "@/components/companies/remove-company-dialog";
import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, getCompanyId } from "@/lib/api";
import { getCompany } from "@/lib/services/company-service";
import {
  deleteCertificate,
  getCertificate,
  uploadCertificate,
} from "@/lib/services/certificate-service";
import { formatDate, maskCnpj } from "@/lib/utils";

export function CertificateView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [cnpjMismatch, setCnpjMismatch] = useState<{
    companyCnpjMasked: string;
    certificateCnpjMasked: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const company = useQuery({
    queryKey: ["company", companyId],
    queryFn: () => getCompany(companyId!),
    enabled: Boolean(companyId),
  });
  const certificate = useQuery({
    queryKey: ["certificate", companyId],
    queryFn: () => getCertificate(companyId!),
    enabled: Boolean(companyId),
  });
  const upload = useMutation({
    mutationFn: async () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error("Selecione um arquivo PFX ou P12.");
      if (!/\.(pfx|p12)$/i.test(file.name)) {
        throw new Error("Envie um certificado digital A1 .pfx ou .p12.");
      }
      if (!password) throw new Error("Informe a senha do certificado digital.");
      return uploadCertificate(companyId!, file, password);
    },
    onSuccess: () => {
      setCnpjMismatch(null);
      notify({ title: "Certificado validado", description: "A1 criptografado e compatível com a empresa." });
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["certificate"] });
      queryClient.invalidateQueries({ queryKey: ["sync-readiness"] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "CERTIFICATE_CNPJ_MISMATCH") {
        const details = error.details as Partial<{
          companyCnpjMasked: string;
          certificateCnpjMasked: string;
        }>;
        if (details.companyCnpjMasked && details.certificateCnpjMasked) {
          setCnpjMismatch({
            companyCnpjMasked: details.companyCnpjMasked,
            certificateCnpjMasked: details.certificateCnpjMasked,
          });
        }
      }
      notify({ title: "Upload não concluído", description: error.message, tone: "error" });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteCertificate(companyId!),
    onSuccess: () => {
      notify({ title: "Certificado removido", description: "A sincronização foi bloqueada novamente." });
      queryClient.invalidateQueries({ queryKey: ["certificate"] });
      queryClient.invalidateQueries({ queryKey: ["sync-readiness"] });
    },
    onError: (error) => notify({ title: "Exclusão não concluída", description: error.message, tone: "error" }),
  });

  const data = certificate.data?.certificate;
  const uploader = (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="lime"><Upload className="h-4 w-4" />{data ? "Substituir certificado" : "Enviar certificado"}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Enviar certificado A1</DialogTitle>
        <DialogDescription>O arquivo será validado em memória e armazenado com criptografia.</DialogDescription>
        <div className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-2 block text-[11px] font-extrabold">Arquivo PFX ou P12</span>
            <Input ref={fileRef} type="file" accept=".pfx,.p12" className="h-12 p-3" />
          </label>
          <label className="block">
            <span className="mb-2 block text-[11px] font-extrabold">Senha do certificado</span>
            <Input value={password} onChange={(event) => setPassword(event.target.value)} type="password" placeholder="Senha protegida" />
          </label>
        </div>
        <div className="mt-7 flex justify-end gap-2">
          <DialogClose asChild><Button variant="ghost">Cancelar</Button></DialogClose>
          <Button variant="lime" onClick={() => upload.mutate()} disabled={upload.isPending}>
            {upload.isPending ? "Validando..." : "Criptografar e salvar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  return (
    <>
      <PageHeader
        eyebrow="Identidade eletrônica"
        title="Certificado digital"
        description="Credencial A1 protegida e preparada para autenticação fiscal futura."
        icon={FileKey2}
        action={<div className="flex gap-2">{data && <Button variant="outline" onClick={() => window.confirm("Excluir o certificado atual?") && remove.mutate()}><Trash2 className="h-4 w-4" />Excluir</Button>}{uploader}</div>}
      />

      <Card className="mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-extrabold">
            O certificado digital agora é gerenciado dentro do cadastro da empresa.
          </h2>
          <p className="mt-1 text-xs text-subtle">
            Esta tela continua disponível como atalho e consulta secundária.
          </p>
        </div>
        {companyId && (
          <Button asChild variant="lime">
            <Link href={`/companies/${companyId}/edit`}>Gerenciar na empresa</Link>
          </Button>
        )}
      </Card>

      {cnpjMismatch && company.data && (
        <Card className="mb-5 border-red-200 bg-red-50 p-5">
          <h2 className="text-sm font-extrabold text-red-800">
            O certificado pertence a outro CNPJ.
          </h2>
          <div className="mt-3 space-y-1 text-xs text-red-700">
            <p>CNPJ da empresa: {cnpjMismatch.companyCnpjMasked}</p>
            <p>CNPJ do certificado: {cnpjMismatch.certificateCnpjMasked}</p>
          </div>
          <p className="mt-3 text-xs text-red-700">
            Corrija o CNPJ da empresa ou remova esta empresa e cadastre a empresa correta.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/companies/${companyId}/edit`}>Editar empresa</Link>
            </Button>
            <RemoveCompanyDialog company={company.data} onRemoved={() => setCnpjMismatch(null)} />
            <Button asChild variant="lime" size="sm">
              <Link href="/companies/new">Cadastrar nova empresa</Link>
            </Button>
          </div>
        </Card>
      )}

      {!data ? (
        <Card className="grid min-h-[420px] place-items-center p-8 text-center">
          <div className="max-w-md">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-pastel-yellow"><FileKey2 className="h-7 w-7 text-amber-700" /></div>
            <h2 className="mt-6 text-2xl font-extrabold">Aguardando certificado</h2>
            <p className="mt-3 text-sm leading-6 text-subtle">Cadastre um A1 válido. A sincronização real permanece condicionada às flags de ambiente.</p>
            <div className="mt-6 flex justify-center">{uploader}</div>
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1.15fr_1.85fr]">
          <Card className="overflow-hidden">
            <div className="bg-ink p-6 text-white">
              <div className="flex items-start justify-between">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-lime text-ink"><FileKey2 className="h-5 w-5" /></div>
                <Badge className={data.valid ? "bg-emerald-400/15 text-emerald-300" : "bg-red-400/15 text-red-200"}>{data.valid ? "Válido" : "Inválido"}</Badge>
              </div>
              <p className="mt-8 text-[10px] font-extrabold uppercase tracking-wider text-white/45">Certificado digital A1</p>
              <h2 className="mt-2 text-xl font-extrabold">Certificado validado</h2>
              <p className="mt-2 text-[11px] leading-5 text-white/50">Arquivo e senha permanecem criptografados e nunca são retornados pela API.</p>
            </div>
            <div className="grid gap-px bg-line sm:grid-cols-3">
              <Metric icon={CalendarClock} label="Validade" value={data.validUntil ? formatDate(data.validUntil) : "—"} />
              <Metric icon={ShieldCheck} label="Restante" value={`${data.daysRemaining ?? 0} dias`} />
              <Metric icon={LockKeyhole} label="Titular" value={data.holderCnpj ? maskCnpj(data.holderCnpj) : "—"} />
            </div>
          </Card>
          <Card className="p-5 md:p-6">
            <div className="flex items-start justify-between"><div><h2 className="text-[15px] font-extrabold">Informações do certificado</h2><p className="mt-1 text-[11px] text-subtle">Somente metadados públicos são exibidos.</p></div><Badge variant="success">Compatível</Badge></div>
            <dl className="mt-6 grid gap-x-8 md:grid-cols-2">
              <Row label="Titular" value={data.subject || "—"} />
              <Row label="CNPJ" value={data.holderCnpj ? maskCnpj(data.holderCnpj) : "—"} />
              <Row label="Emissor" value={data.issuer || "—"} />
              <Row label="Número de série" value={data.serialNumber || "—"} />
              <Row label="Início da validade" value={data.validFrom ? formatDate(data.validFrom) : "—"} />
              <Row label="Fim da validade" value={data.validUntil ? formatDate(data.validUntil) : "—"} />
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-muted/40 p-3 text-[11px]">
              <span className="font-extrabold text-ink">Monitoramento de validade:</span>
              {[
                { days: 30, label: "30 dias" },
                { days: 15, label: "15 dias" },
                { days: 7, label: "7 dias" },
              ].map((tier) => {
                const remaining = data.daysRemaining ?? 999;
                const triggered = remaining <= tier.days;
                return (
                  <Badge
                    key={tier.days}
                    variant={
                      !triggered
                        ? "neutral"
                        : tier.days === 7
                          ? "danger"
                          : tier.days === 15
                            ? "warning"
                            : "info"
                    }
                  >
                    Alerta {tier.label}: {triggered ? "Ativo" : "OK"}
                  </Badge>
                );
              })}
            </div>
            {(data.daysRemaining ?? 999) <= 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                <p className="text-xs font-bold text-red-900">
                  Certificado vencido. Substitua o arquivo A1 imediatamente para restabelecer emissões fiscais.
                </p>
              </div>
            ) : (data.daysRemaining ?? 999) <= 7 ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                <p className="text-xs font-bold text-red-900">
                  Alerta crítico (7 dias): restam {data.daysRemaining} dia(s) para o vencimento do certificado digital.
                </p>
              </div>
            ) : (data.daysRemaining ?? 999) <= 15 ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p className="text-xs font-bold text-amber-900">
                  Alerta de 15 dias: restam {data.daysRemaining} dia(s) para o vencimento. Providencie a renovação.
                </p>
              </div>
            ) : (data.daysRemaining ?? 999) <= 30 ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-pastel-yellow p-4">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p className="text-xs font-bold text-amber-900">
                  Alerta de 30 dias: o certificado vence em {data.daysRemaining} dia(s).
                </p>
              </div>
            ) : null}
          </Card>
        </div>
      )}
    </>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof CalendarClock; label: string; value: string }) {
  return <div className="bg-white p-4"><Icon className="mb-3 h-4 w-4 text-subtle" /><p className="text-[9px] font-bold text-subtle">{label}</p><p className="mt-1 text-[10px] font-extrabold">{value}</p></div>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="border-t border-line py-3 first:border-0"><dt className="text-[9px] font-bold uppercase tracking-wider text-subtle">{label}</dt><dd className="mt-1 break-words text-[11px] font-extrabold">{value}</dd></div>;
}
