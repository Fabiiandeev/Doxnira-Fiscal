"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, FileArchive, Link2, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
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
import { formatCurrency, formatDate, maskCnpj } from "@/lib/utils";

export function CteDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const cte = useQuery({ queryKey: ["cte", id], queryFn: () => getCte(id) });
  const links = useQuery({ queryKey: ["cte-linked-nfe", id], queryFn: () => getLinkedNfe(id) });
  const xml = useQuery({ queryKey: ["cte-xml", id], queryFn: () => getCteXml(id), enabled: false });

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
