"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FilePlus2, Search, Truck, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { generateCteFromNfe, importCteXmlFile, searchCte } from "@/lib/services/cte-service";
import { formatCurrency, formatDate, maskCnpj } from "@/lib/utils";

export default function CtePage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [showImport, setShowImport] = useState(false);
  const [showFromNfe, setShowFromNfe] = useState(false);
  const [xmlText, setXmlText] = useState("");
  const [nfeXmlText, setNfeXmlText] = useState("");
  const [freightAmount, setFreightAmount] = useState("");
  const [rntrc, setRntrc] = useState("12345678");
  const [feedback, setFeedback] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["cte-search", query, page],
    queryFn: () => searchCte({ query: query.trim() || undefined, page, pageSize: 15 }),
  });

  const importMutation = useMutation({
    mutationFn: () => importCteXmlFile(xmlText),
    onSuccess: (res) => {
      setFeedback(`CT-e ${res.cte.number || res.cte.accessKey} importado com sucesso.`);
      setXmlText("");
      setShowImport(false);
      queryClient.invalidateQueries({ queryKey: ["cte-search"] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao importar XML de CT-e."),
  });

  const fromNfeMutation = useMutation({
    mutationFn: () =>
      generateCteFromNfe({
        nfeXml: nfeXmlText,
        freightAmount: freightAmount ? Number(freightAmount) : undefined,
        rntrc: rntrc.trim() || undefined,
      }),
    onSuccess: (res) => {
      setFeedback(`CT-e ${res.cte.number || res.cte.accessKey} gerado a partir da NF-e.`);
      setNfeXmlText("");
      setFreightAmount("");
      setShowFromNfe(false);
      queryClient.invalidateQueries({ queryKey: ["cte-search"] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao gerar CT-e a partir de NF-e."),
  });

  const items = list.data?.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Documento de transporte · Mod. 57 / OS 67 · v4.00"
        title="CT-e"
        description="Listagem operacional, importação de XML, geração de CT-e a partir de NF-e, DACTE e eventos fiscais."
        icon={Truck}
      />

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por chave de acesso, número ou emitente..."
              className="pl-9"
            />
          </div>
          <Button variant="outline" onClick={() => { setShowImport((v) => !v); setShowFromNfe(false); }}>
            <Upload className="mr-2 h-4 w-4" />
            Importar XML CT-e
          </Button>
          <Button onClick={() => { setShowFromNfe((v) => !v); setShowImport(false); }}>
            <FilePlus2 className="mr-2 h-4 w-4" />
            Gerar CT-e a partir de XML de NF-e
          </Button>
        </div>

        {feedback && <p role="status" className="text-xs font-semibold text-subtle">{feedback}</p>}

        {showImport && (
          <div className="rounded-2xl border border-line bg-muted/40 p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase text-subtle">Importar XML de CT-e (v4.00)</p>
            <textarea
              value={xmlText}
              onChange={(e) => setXmlText(e.target.value)}
              rows={5}
              placeholder="Cole aqui o conteúdo XML do CT-e..."
              className="w-full rounded-xl border border-line bg-white p-3 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowImport(false)}>Cancelar</Button>
              <Button disabled={importMutation.isPending || xmlText.trim().length < 50} onClick={() => importMutation.mutate()}>
                {importMutation.isPending ? "Importando..." : "Confirmar Importação"}
              </Button>
            </div>
          </div>
        )}

        {showFromNfe && (
          <div className="rounded-2xl border border-line bg-muted/40 p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase text-subtle">Gerar CT-e a partir de XML de NF-e</p>
            <textarea
              value={nfeXmlText}
              onChange={(e) => setNfeXmlText(e.target.value)}
              rows={5}
              placeholder="Cole aqui o conteúdo XML da NF-e..."
              className="w-full rounded-xl border border-line bg-white p-3 font-mono text-xs"
            />
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                type="number"
                step="0.01"
                value={freightAmount}
                onChange={(e) => setFreightAmount(e.target.value)}
                placeholder="Valor do frete (opcional — padrão 5% da NF-e)"
              />
              <Input
                value={rntrc}
                onChange={(e) => setRntrc(e.target.value)}
                placeholder="RNTRC (8 dígitos)"
                maxLength={8}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowFromNfe(false)}>Cancelar</Button>
              <Button disabled={fromNfeMutation.isPending || nfeXmlText.trim().length < 50} onClick={() => fromNfeMutation.mutate()}>
                {fromNfeMutation.isPending ? "Gerando..." : "Gerar CT-e"}
              </Button>
            </div>
          </div>
        )}

        <div className="divide-y divide-line rounded-2xl border border-line bg-white">
          {list.isLoading ? (
            <div className="p-8 text-center text-xs text-subtle">Carregando CT-es...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-xs text-subtle">Nenhum CT-e encontrado para esta empresa.</div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-extrabold">CT-e {item.number || "—"} / Série {item.series || "—"}</p>
                    <Badge variant={item.status === "CANCELLED" ? "destructive" : "success"}>
                      {item.status || "AUTHORIZED"}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-subtle">{item.accessKey}</p>
                  <p className="mt-1 text-xs text-subtle">
                    {item.issuerName || "Emitente não informado"}
                    {item.issuerCnpj ? ` · ${maskCnpj(item.issuerCnpj)}` : ""}
                    {item.emissionDate ? ` · ${formatDate(item.emissionDate, true)}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold">{formatCurrency(item.totalAmount)}</p>
                  <Link href={`/cte/${item.id}`} className="mt-1 inline-block text-xs font-extrabold text-primary underline">
                    Abrir detalhe / DACTE / Eventos
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
