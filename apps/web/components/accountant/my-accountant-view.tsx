"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Copy,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useState } from "react";

import { useCompanyContext } from "@/components/providers/company-provider";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ACCOUNTANT_PERMISSION_LABELS,
  DEFAULT_PORTAL_PERMISSIONS,
  inviteCompanyAccountant,
  listCompanyAccountantLinks,
  listCompanyAccountantMessages,
  revokeCompanyAccountantLink,
  sendCompanyAccountantMessage,
  updateCompanyAccountantPermissions,
  type AccountantPortalPermissions,
} from "@/lib/services/accountant-portal-service";
import { maskCnpj } from "@/lib/utils";

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MyAccountantView() {
  const { activeCompany } = useCompanyContext();
  const queryClient = useQueryClient();
  const companyId = activeCompany?.id;

  const [officeCnpj, setOfficeCnpj] = useState("");
  const [officeName, setOfficeName] = useState("");
  const [email, setEmail] = useState("");
  const [invitePerms, setInvitePerms] = useState<AccountantPortalPermissions>({
    ...DEFAULT_PORTAL_PERMISSIONS,
  });
  const [lastCreatedToken, setLastCreatedToken] = useState<string | null>(null);
  const [chatText, setChatText] = useState("");

  const linksQuery = useQuery({
    queryKey: ["company-accountant-links", companyId],
    queryFn: () => listCompanyAccountantLinks(companyId!),
    enabled: Boolean(companyId),
  });

  const activeLink = linksQuery.data?.links.find((l) => l.status === "ACTIVE");

  const messagesQuery = useQuery({
    queryKey: ["company-accountant-messages", companyId, activeLink?.officeId],
    queryFn: () => listCompanyAccountantMessages(companyId!, activeLink?.officeId),
    enabled: Boolean(companyId && activeLink?.officeId),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteCompanyAccountant(companyId!, {
        officeCnpj,
        officeName,
        email,
        permissions: invitePerms,
      }),
    onSuccess: (created) => {
      setLastCreatedToken(created.token);
      setOfficeCnpj("");
      setOfficeName("");
      setEmail("");
      queryClient.invalidateQueries({ queryKey: ["company-accountant-links", companyId] });
      notify({
        title: "Convite enviado",
        description: `Convite criado para ${created.officeName}. Compartilhe o token de aceite com o escritório.`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao convidar contador", description: err.message, tone: "error" });
    },
  });

  const updatePermsMutation = useMutation({
    mutationFn: ({ linkId, permissions }: { linkId: string; permissions: AccountantPortalPermissions }) =>
      updateCompanyAccountantPermissions(companyId!, linkId, permissions),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["company-accountant-links", companyId] });
      notify({ title: "Permissões atualizadas", description: "As permissões do contador foram aplicadas em tempo real.", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao atualizar permissões", description: err.message, tone: "error" });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (linkId: string) => revokeCompanyAccountantLink(companyId!, linkId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["company-accountant-links", companyId] });
      notify({ title: "Acesso revogado", description: "O acesso do escritório foi revogado imediatamente.", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao revogar acesso", description: err.message, tone: "error" });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: () =>
      sendCompanyAccountantMessage(companyId!, {
        officeId: activeLink?.officeId,
        body: chatText.trim(),
      }),
    onSuccess: () => {
      setChatText("");
      queryClient.invalidateQueries({ queryKey: ["company-accountant-messages", companyId, activeLink?.officeId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao enviar mensagem", description: err.message, tone: "error" });
    },
  });

  if (!companyId) {
    return (
      <Card className="p-6">
        <p className="text-sm text-muted-foreground">Selecione uma empresa para gerenciar seu contador.</p>
      </Card>
    );
  }

  const links = linksQuery.data?.links ?? [];
  const invitations = linksQuery.data?.invitations ?? [];
  const messages = messagesQuery.data?.data ?? [];

  function handleToggleInvitePerm(key: keyof AccountantPortalPermissions) {
    setInvitePerms((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function handleToggleExistingPerm(
    linkId: string,
    current: AccountantPortalPermissions,
    key: keyof AccountantPortalPermissions,
  ) {
    const next: AccountantPortalPermissions = { ...current, [key]: !current[key] };
    updatePermsMutation.mutate({ linkId, permissions: next });
  }

  function copyToken(token: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(token);
      notify({ title: "Token copiado", description: "Token de aceite copiado para a área de transferência.", tone: "success" });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Meu Contador</h1>
          <p className="text-sm text-muted-foreground">
            Convide seu escritório contábil, controle os 7 níveis de permissão em tempo real e revogue o acesso em 1 clique.
          </p>
        </div>
        <Badge variant="outline" className="w-fit gap-1.5 px-3 py-1">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Empresa ativa: {activeCompany?.tradeName || activeCompany?.legalName}
        </Badge>
      </div>

      {/* Formulário Convidar Contador */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Convidar Contador</h2>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            inviteMutation.mutate();
          }}
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">CNPJ do Escritório</label>
              <Input
                placeholder="00.000.000/0001-00"
                value={officeCnpj}
                onChange={(e) => setOfficeCnpj(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Nome do Escritório</label>
              <Input
                placeholder="Ex: Contabilidade Alfa Ltda"
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">E-mail do Contador</label>
              <Input
                type="email"
                placeholder="contador@escritorio.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Permissões iniciais (7 controles granulares)</p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {ACCOUNTANT_PERMISSION_LABELS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 rounded-lg border p-3 text-sm cursor-pointer hover:bg-muted/40"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-input"
                    checked={invitePerms[item.key]}
                    onChange={() => handleToggleInvitePerm(item.key)}
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium leading-tight">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">{item.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {lastCreatedToken ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Token de aceite:</span>
                <code className="font-mono font-semibold">{lastCreatedToken}</code>
                <Button type="button" size="sm" variant="ghost" onClick={() => copyToken(lastCreatedToken)}>
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                O contador nunca tem permissão de escrita no módulo financeiro nem acesso à senha do certificado.
              </span>
            )}
            <Button type="submit" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? "Enviando convite..." : "Enviar Convite"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Lista de Escritórios Vinculados */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Building2 className="h-5 w-5 text-primary" />
          Escritórios Vinculados ({links.length})
        </h2>

        {links.length === 0 ? (
          <Card className="p-6 text-sm text-muted-foreground">
            Nenhum escritório contábil vinculado ainda. Envie um convite acima para liberar o acesso ao Portal do Contador.
          </Card>
        ) : (
          <div className="space-y-4">
            {links.map((link) => {
              const isRevoked = link.status === "REVOKED";
              return (
                <Card key={link.id} className="p-5 space-y-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-base">{link.office.name}</h3>
                        <Badge variant={isRevoked ? "destructive" : "default"}>
                          {isRevoked ? "REVOGADO" : link.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        CNPJ: {maskCnpj(link.office.cnpj)}
                        {link.office.crc ? ` • CRC: ${link.office.crc}` : ""}
                        {link.office.email ? ` • ${link.office.email}` : ""}
                        {` • Vinculado em ${formatDateTime(link.linkedAt)}`}
                      </p>
                    </div>

                    {!isRevoked && (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={revokeMutation.isPending}
                        onClick={() => revokeMutation.mutate(link.id)}
                        className="gap-1.5"
                      >
                        <Trash2 className="h-4 w-4" />
                        Revogar acesso (1 clique)
                      </Button>
                    )}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {ACCOUNTANT_PERMISSION_LABELS.map((item) => (
                      <label
                        key={item.key}
                        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                          isRevoked ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-muted/40"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isRevoked || updatePermsMutation.isPending}
                          checked={link.permissions[item.key]}
                          onChange={() => handleToggleExistingPerm(link.id, link.permissions, item.key)}
                        />
                        <span className="font-medium">{item.label}</span>
                      </label>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Convites Pendentes */}
      {invitations.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Convites Enviados ({invitations.length})</h2>
          <div className="space-y-3">
            {invitations.map((inv) => {
              const isPending = inv.status === "PENDING";
              return (
                <Card key={inv.id} className="p-4 space-y-3">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{inv.officeName}</span>
                        <Badge variant={inv.status === "ACCEPTED" ? "default" : inv.status === "REVOKED" ? "destructive" : "secondary"}>
                          {inv.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        CNPJ: {maskCnpj(inv.officeCnpj)} • {inv.email} • Criado em {formatDateTime(inv.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isPending && (
                        <>
                          <Button type="button" size="sm" variant="outline" onClick={() => copyToken(inv.token)} className="gap-1.5">
                            <Copy className="h-3.5 w-3.5" />
                            Copiar Token
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={revokeMutation.isPending}
                            onClick={() => revokeMutation.mutate(inv.id)}
                          >
                            Revogar
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  {isPending && (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {ACCOUNTANT_PERMISSION_LABELS.map((item) => (
                        <label
                          key={item.key}
                          className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer hover:bg-muted/40"
                        >
                          <input
                            type="checkbox"
                            disabled={updatePermsMutation.isPending}
                            checked={inv.permissions[item.key]}
                            onChange={() => handleToggleExistingPerm(inv.id, inv.permissions, item.key)}
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Chat rápido com o contador */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Chat Rápido com o Contador</h2>
          </div>
          {activeLink && (
            <span className="text-xs text-muted-foreground">Escritório ativo: {activeLink.office.name}</span>
          )}
        </div>

        {!activeLink ? (
          <p className="text-sm text-muted-foreground">
            Vincule um escritório contábil ativo para iniciar a comunicação direta por aqui.
          </p>
        ) : (
          <>
            <div className="max-h-72 overflow-y-auto space-y-2.5 rounded-lg border bg-muted/20 p-3">
              {messages.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Nenhuma mensagem trocada ainda. Envie a primeira mensagem para o seu contador.
                </p>
              ) : (
                messages.map((msg) => {
                  const isClient = msg.senderRole === "CLIENT";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                        isClient ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-card border"
                      }`}
                    >
                      <span className="text-[11px] opacity-75 font-medium">
                        {msg.sender?.name || (isClient ? "Você" : "Contador")} • {formatDateTime(msg.createdAt)}
                      </span>
                      <span className="mt-0.5 whitespace-pre-wrap">{msg.body}</span>
                    </div>
                  );
                })
              )}
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                sendMessageMutation.mutate();
              }}
            >
              <Input
                placeholder="Escreva uma mensagem para seu contador..."
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
              />
              <Button type="submit" disabled={sendMessageMutation.isPending || !chatText.trim()} className="gap-1.5">
                <Send className="h-4 w-4" />
                Enviar
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
