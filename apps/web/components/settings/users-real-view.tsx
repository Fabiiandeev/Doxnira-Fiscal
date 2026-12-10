"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Plus,
  RefreshCw,
  Shield,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TabelaAcoes, type TabelaAcaoExtra } from "@/components/ui/tabela-acoes";
import { getCompanyId } from "@/lib/api";
import {
  createCompanyUser,
  deactivateCompanyUser,
  getMyPermissions,
  listCompanyUsers,
  updateCompanyUser,
  type CompanyRole,
  type CompanyUserRecord,
} from "@/lib/services/fase2-service";
import { formatDate } from "@/lib/utils";

const ROLES: CompanyRole[] = ["OWNER", "ADMIN", "CONTADOR", "OPERADOR", "VENDEDOR"];

const ROLE_BADGE_VARIANT: Record<string, "lime" | "default" | "info" | "warning" | "neutral"> = {
  OWNER: "lime",
  ADMIN: "default",
  CONTADOR: "info",
  OPERADOR: "warning",
  VENDEDOR: "neutral",
};

const PERMISSION_MATRIX: Array<{
  role: CompanyRole;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canDownloadZip: boolean;
  canPayFinance: boolean;
  canEmitFiscal: boolean;
  canManageUsers: boolean;
}> = [
  {
    role: "OWNER",
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canDownloadZip: true,
    canPayFinance: true,
    canEmitFiscal: true,
    canManageUsers: true,
  },
  {
    role: "ADMIN",
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canDownloadZip: true,
    canPayFinance: true,
    canEmitFiscal: true,
    canManageUsers: true,
  },
  {
    role: "CONTADOR",
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canDownloadZip: true,
    canPayFinance: false,
    canEmitFiscal: false,
    canManageUsers: false,
  },
  {
    role: "OPERADOR",
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canDownloadZip: true,
    canPayFinance: false,
    canEmitFiscal: true,
    canManageUsers: false,
  },
  {
    role: "VENDEDOR",
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canDownloadZip: false,
    canPayFinance: false,
    canEmitFiscal: false,
    canManageUsers: false,
  },
];

export function UsersRealView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editMember, setEditMember] = useState<CompanyUserRecord | null>(null);
  const [editRole, setEditRole] = useState<CompanyRole>("OPERADOR");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<CompanyRole>("OPERADOR");

  const usersQuery = useQuery({
    queryKey: ["company-users", companyId],
    queryFn: () => listCompanyUsers(companyId!),
    enabled: Boolean(companyId),
  });

  const myPermQuery = useQuery({
    queryKey: ["my-permissions", companyId],
    queryFn: () => getMyPermissions(companyId!),
    enabled: Boolean(companyId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createCompanyUser(
        {
          name: name.trim(),
          email: email.trim(),
          password: password.trim() || undefined,
          role,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Usuário adicionado",
        description: res.message || "Acesso vinculado à empresa.",
      });
      setCreateOpen(false);
      setName("");
      setEmail("");
      setPassword("");
      setRole("OPERADOR");
      queryClient.invalidateQueries({ queryKey: ["company-users", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao criar usuário", description: err.message, tone: "error" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      memberId,
      payload,
    }: {
      memberId: string;
      payload: { role?: CompanyRole; active?: boolean };
    }) => updateCompanyUser(memberId, payload, companyId!),
    onSuccess: (res) => {
      notify({
        title: "Usuário atualizado",
        description: res.message || "Papel / status atualizado com sucesso.",
      });
      setEditMember(null);
      queryClient.invalidateQueries({ queryKey: ["company-users", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao atualizar usuário", description: err.message, tone: "error" });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (memberId: string) => deactivateCompanyUser(memberId, companyId!),
    onSuccess: (res) => {
      notify({
        title: "Usuário desativado",
        description: res.message || "Acesso removido para esta empresa.",
      });
      queryClient.invalidateQueries({ queryKey: ["company-users", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao desativar usuário", description: err.message, tone: "error" });
    },
  });

  const members = usersQuery.data?.members ?? [];
  const myRole = myPermQuery.data?.role ?? "OWNER";

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Configurações • Controle de Acesso"
        title="Usuários & Permissões"
        description="Gerencie os membros da empresa com papéis OWNER, ADMIN, CONTADOR, OPERADOR e VENDEDOR e consulte a Matriz de Permissões da Seção 9."
        icon={Users}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={ROLE_BADGE_VARIANT[myRole] ?? "neutral"}>
              Seu papel: {myRole}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => usersQuery.refetch()}
              disabled={usersQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Button variant="lime" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Novo Usuário
            </Button>
          </div>
        }
      />

      {/* Members Table */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-extrabold text-ink">
            Membros da Empresa ({members.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Papel</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Criado em</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {usersQuery.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-subtle">
                    Carregando usuários...
                  </td>
                </tr>
              )}
              {!usersQuery.isLoading && members.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-subtle">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              )}
              {members.map((member) => {
                const extraActions: TabelaAcaoExtra[] = [];
                if (!member.isOwner) {
                  if (member.active) {
                    extraActions.push({
                      label: "Desativar acesso",
                      icon: UserMinus,
                      danger: true,
                      onClick: () => deactivateMutation.mutate(member.id),
                    });
                  } else {
                    extraActions.push({
                      label: "Reativar acesso",
                      icon: UserCheck,
                      onClick: () =>
                        updateMutation.mutate({
                          memberId: member.id,
                          payload: { active: true },
                        }),
                    });
                  }
                }

                return (
                  <tr key={member.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-extrabold text-ink">
                      {member.name}
                      {member.isOwner && (
                        <span className="ml-1.5 text-[10px] font-bold text-subtle">
                          (Proprietário)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-subtle">{member.email}</td>
                    <td className="px-4 py-3">
                      <Badge variant={ROLE_BADGE_VARIANT[member.role] ?? "neutral"}>
                        {member.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={member.active ? "success" : "danger"}>
                        {member.active ? "Ativo" : "Inativo"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-subtle">
                      {member.createdAt ? formatDate(member.createdAt) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {member.isOwner ? (
                        <span className="text-[11px] font-semibold text-subtle">Protegido</span>
                      ) : (
                        <div className="flex justify-end">
                          <TabelaAcoes
                            onEdit={() => {
                              setEditMember(member);
                              setEditRole((member.role as CompanyRole) || "OPERADOR");
                            }}
                            editTitle="Alterar papel"
                            extraActions={extraActions}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Matriz de Permissões da Seção 9 */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Shield className="h-4 w-4 text-ink" />
          <div>
            <h2 className="text-sm font-extrabold text-ink">
              Matriz de Permissões (Seção 9)
            </h2>
            <p className="text-[11px] text-subtle">
              Permissões aplicadas automaticamente pelo backend para cada papel na empresa.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-center text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3 text-left">Papel</th>
                <th className="px-3 py-3">Visualizar</th>
                <th className="px-3 py-3">Criar</th>
                <th className="px-3 py-3">Editar</th>
                <th className="px-3 py-3">Excluir</th>
                <th className="px-3 py-3">Baixar ZIP</th>
                <th className="px-3 py-3">Pagar Financ.</th>
                <th className="px-3 py-3">Emitir Fiscal</th>
                <th className="px-3 py-3">Gerir Usuários</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.role} className="hover:bg-muted/30">
                  <td className="px-4 py-3 text-left">
                    <Badge variant={ROLE_BADGE_VARIANT[row.role] ?? "neutral"}>{row.role}</Badge>
                  </td>
                  {[
                    row.canView,
                    row.canCreate,
                    row.canEdit,
                    row.canDelete,
                    row.canDownloadZip,
                    row.canPayFinance,
                    row.canEmitFiscal,
                    row.canManageUsers,
                  ].map((allowed, idx) => (
                    <td key={idx} className="px-3 py-3">
                      {allowed ? (
                        <Check className="mx-auto h-4 w-4 text-emerald-600" />
                      ) : (
                        <X className="mx-auto h-4 w-4 text-subtle/40" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Novo Usuário */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogTitle>Novo Usuário da Empresa</DialogTitle>
          <DialogDescription>
            Cadastre ou vincule um usuário existente pelo e-mail com o papel desejado.
          </DialogDescription>
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Nome Completo *</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Maria Oliveira"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">E-mail *</span>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="maria@empresa.com.br"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">
                Senha Inicial (opcional se já possui conta)
              </span>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Papel *</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as CompanyRole)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
              >
                {ROLES.filter((r) => r !== "OWNER").map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={createMutation.isPending || !name.trim() || !email.trim()}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? "Adicionando..." : "Adicionar Usuário"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Editar Papel */}
      <Dialog open={Boolean(editMember)} onOpenChange={(open) => !open && setEditMember(null)}>
        <DialogContent>
          <DialogTitle>Alterar Papel — {editMember?.name}</DialogTitle>
          <DialogDescription>{editMember?.email}</DialogDescription>
          <div className="mt-5">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Novo Papel</span>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as CompanyRole)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
              >
                {ROLES.filter((r) => r !== "OWNER").map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditMember(null)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={updateMutation.isPending}
              onClick={() =>
                editMember &&
                updateMutation.mutate({
                  memberId: editMember.id,
                  payload: { role: editRole },
                })
              }
            >
              {updateMutation.isPending ? "Salvando..." : "Salvar Papel"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
