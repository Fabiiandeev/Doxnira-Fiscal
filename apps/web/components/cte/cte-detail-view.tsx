"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, Barcode, CreditCard, Download, FileArchive, Link2, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getCte,
  getCteDacteHtml,
  getCteXml,
  getLinkedNfe,
  registerCteEvent,
} from "@/lib/services/cte-service";
import {
  generateBoletoFromReceivable,
  listPayables,
  listReceivables,
} from "@/lib/services/finance-service";
import { formatCurrency, formatDate, maskCnpj } from "@/lib/utils";

export function CteDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const cte = useQuery({ queryKey: ["cte", id], queryFn: () => getCte(id) });
  const links = useQuery({ queryKey: ["cte-linked-nfe", id], queryFn: () => getLinkedNfe(id) });
  const xml = useQuery({ queryKey: ["cte-xml", id], queryFn: () => getCteXml(id), enabled: false });
  const linkedReceivables = useQuery({
    queryKey: ["cte-receivables", id],
    queryFn: () => listReceivables({ cteEntryId: id }),
    retry: false,
  });
  const linkedPayables = useQuery({
    queryKey: ["cte-payables", id],
    queryFn: () => listPayables({ cteEntryId: id }),
    retry: false,
  });

  const generateBoletoMutation = useMutation({
    mutationFn: (receivableId: string) => generateBoletoFromReceivable(receivableId),
    onSuccess: () => {
      setFeedback("Boleto gerado com sucesso para a conta a receber do CT-e.");
      queryClient.invalidateQueries({ queryKey: ["cte-receivables", id] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao gerar boleto do CT-e."),
  });

  const [eventType, setEventType] = useState<"110111" | "110110" | "610110">("110111");
  const [justification, setJustification] = useState("");
  const [xObs, setXObs] = useState("");
  const [grupoAlterado, setGrupoAlterado] = useState("ide");
  const [campoAlterado, setCampoAlterado] = useState("xObs");
  const [valorAlterado, setValorAlterado] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const dacteMutation = useMutation({
    mutationFn: () => getCteDacteHtml(id),
    onSuccess: (res) => {
      const blob = new Blob([res.html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dacte-${cte.data?.number || id}.html`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback("DACTE baixado com sucesso.");
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao baixar DACTE."),
  });

  const eventMutation = useMutation({
    mutationFn: () =>
      registerCteEvent(id, {
        eventType,
        ...(eventType === "110111" ? { justification } : {}),
        ...(eventType === "610110" ? { xObs } : {}),
        ...(eventType === "110110"
          ? { corrections: [{ grupoAlterado, campoAlterado, valorAlterado }] }
          : {}),
      }),
    onSuccess: (res) => {
      setFeedback(`Evento ${res.eventType} (${res.eventName}) registrado. Protocolo: ${res.protocol}`);
      setJustification("");
      setXObs("");
      setValorAlterado("");
      queryClient.invalidateQueries({ queryKey: ["cte", id] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao registrar evento do CT-e."),
  });

  if (!cte.data) return <div className="h-96 animate-pulse rounded-3xl bg-white/50" />;
  return (
    <>
      <Link href="/cte" className="mb-5 inline-flex items-center gap-2 text-[11px] font-extrabold text-subtle">
        <ArrowLeft className="h-4 w-4" />Voltar para CT-e
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          eyebrow="Documento de transporte"
          title={`CT-e ${cte.data.number || "sem número"}`}
          description={cte.data.issuerName || "Emitente não informado"}
          icon={FileArchive}
        />
        <Button variant="outline" disabled={dacteMutation.isPending} onClick={() => dacteMutation.mutate()}>
          <Download className="mr-2 h-4 w-4" />
          {dacteMutation.isPending ? "Gerando DACTE..." : "Baixar DACTE"}
        </Button>
      </div>
      {feedback && <p role="status" className="mb-3 text-xs font-semibold text-subtle">{feedback}</p>}
      {(() => {
        const recList = linkedReceivables.data?.data ?? [];
        const payList = linkedPayables.data?.data ?? [];
        if (recList.length === 0 && payList.length === 0) return null;
        return (
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            {recList.length > 0 && (() => {
              const firstRec = recList[0];
              const totalRec = recList.reduce((acc, r) => acc + Number(r.amount || 0), 0);
              const isPaid = firstRec.status === "SETTLED" || firstRec.status === "PAID";
              return (
                <Card className="p-4 border-emerald-200 bg-emerald-50/40">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href="/financeiro/contas-receber" className="group flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                        <Banknote className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-extrabold text-ink group-hover:underline">
                            A Receber
                          </p>
                          <Badge variant={isPaid ? "success" : "info"}>
                            {isPaid ? "Pago" : firstRec.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-base font-extrabold text-emerald-800">
                          {formatCurrency(totalRec)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-subtle">
                          Vencimento: {formatDate(firstRec.dueDate)}
                          {recList.length > 1 ? ` · ${recList.length} títulos` : ""}
                        </p>
                      </div>
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href="/financeiro/contas-receber">
                        <Button size="sm" variant="outline">Ver conta</Button>
                      </Link>
                      {!isPaid && !firstRec.boletoId && (
                        <Button
                          size="sm"
                          variant="lime"
                          disabled={generateBoletoMutation.isPending}
                          onClick={() => generateBoletoMutation.mutate(firstRec.id)}
                        >
                          <Barcode className="mr-1.5 h-3.5 w-3.5" />
                          {generateBoletoMutation.isPending ? "Gerando..." : "Gerar Boleto"}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })()}

            {payList.length > 0 && (() => {
              const firstPay = payList[0];
              const totalPay = payList.reduce((acc, p) => acc + Number(p.amount || 0), 0);
              const isPaid = firstPay.status === "PAID";
              return (
                <Link href="/financeiro/contas-pagar" className="block">
                  <Card className="p-4 border-amber-200 bg-amber-50/40 transition hover:border-amber-300">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                          <CreditCard className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-extrabold text-ink">A Pagar</p>
                            <Badge variant={isPaid ? "success" : "warning"}>
                              {isPaid ? "Pago" : firstPay.status}
                            </Badge>
                          </div>
                          <p className="mt-1 text-base font-extrabold text-amber-900">
                            {formatCurrency(totalPay)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-subtle">
                            Vencimento: {formatDate(firstPay.dueDate)}
                            {payList.length > 1 ? ` · ${payList.length} títulos` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-extrabold text-amber-800 underline">
                        Ver em Contas a Pagar →
                      </span>
                    </div>
                  </Card>
                </Link>
              );
            })()}
          </div>
        );
      })()}
      <Card className="p-5">
        <Tabs defaultValue="data">
          <TabsList>
            <TabsTrigger value="data">Dados do CT-e</TabsTrigger>
            <TabsTrigger value="links">NF-es vinculadas</TabsTrigger>
            <TabsTrigger value="events">Eventos (110111 / 110110 / 610110)</TabsTrigger>
            <TabsTrigger value="xml" onClick={() => xml.refetch()}>XML</TabsTrigger>
          </TabsList>
          <TabsContent value="data">
            <div className="grid gap-4 md:grid-cols-2">
              <Item label="Chave" value={cte.data.accessKey} />
              <Item label="Série" value={cte.data.series || "—"} />
              <Item label="Emissão" value={cte.data.emissionDate ? formatDate(cte.data.emissionDate, true) : "—"} />
              <Item label="Valor" value={formatCurrency(cte.data.totalAmount)} />
              <Item label="Emitente" value={`${cte.data.issuerName || "—"} · ${cte.data.issuerCnpj ? maskCnpj(cte.data.issuerCnpj) : "—"}`} />
              <Item label="Status" value={cte.data.status || "—"} />
            </div>
          </TabsContent>
          <TabsContent value="links">
            <div className="space-y-2">{(links.data?.data || []).map((link) => (
              <div key={link.id} className="flex items-center gap-3 rounded-xl bg-muted p-4">
                <Link2 className="h-4 w-4" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[10px]">{link.nfeAccessKey}</p>
                  <p className="mt-1 text-xs font-extrabold">{link.nfeDocument ? `NF-e ${link.nfeDocument.invoiceNumber}` : "NF-e ainda não sincronizada"}</p>
                </div>
                {link.nfeDocument && <Link href={`/documents/${link.nfeDocument.id}`} className="text-[10px] font-extrabold underline">Ver NF-e</Link>}
              </div>
            ))}</div>
          </TabsContent>
          <TabsContent value="events">
            <div className="space-y-4 rounded-2xl border border-line bg-muted/30 p-4">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={eventType === "110111" ? "default" : "outline"} onClick={() => setEventType("110111")}>
                  110111 · Cancelamento
                </Button>
                <Button size="sm" variant={eventType === "110110" ? "default" : "outline"} onClick={() => setEventType("110110")}>
                  110110 · Carta de Correção (CC-e)
                </Button>
                <Button size="sm" variant={eventType === "610110" ? "default" : "outline"} onClick={() => setEventType("610110")}>
                  610110 · Prestação em Desacordo
                </Button>
              </div>

              {eventType === "110111" && (
                <Input
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Justificativa do cancelamento (mínimo 15 caracteres)"
                />
              )}
              {eventType === "610110" && (
                <Input
                  value={xObs}
                  onChange={(e) => setXObs(e.target.value)}
                  placeholder="Observação da prestação em desacordo (mínimo 15 caracteres)"
                />
              )}
              {eventType === "110110" && (
                <div className="grid gap-3 md:grid-cols-3">
                  <Input value={grupoAlterado} onChange={(e) => setGrupoAlterado(e.target.value)} placeholder="Grupo alterado (ex: ide)" />
                  <Input value={campoAlterado} onChange={(e) => setCampoAlterado(e.target.value)} placeholder="Campo alterado (ex: xObs)" />
                  <Input value={valorAlterado} onChange={(e) => setValorAlterado(e.target.value)} placeholder="Novo valor" />
                </div>
              )}

              <Button disabled={eventMutation.isPending} onClick={() => eventMutation.mutate()}>
                <Send className="mr-2 h-4 w-4" />
                {eventMutation.isPending ? "Registrando evento..." : "Registrar Evento"}
              </Button>
            </div>
          </TabsContent>
          <TabsContent value="xml">
            <pre className="max-h-[480px] overflow-auto rounded-2xl bg-ink p-5 font-mono text-[10px] leading-5 text-emerald-200">{xml.data?.xml || "Carregando XML..."}</pre>
          </TabsContent>
        </Tabs>
      </Card>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-muted p-4"><p className="text-[9px] font-bold uppercase text-subtle">{label}</p><p className="mt-2 break-all text-xs font-extrabold">{value}</p></div>;
}
