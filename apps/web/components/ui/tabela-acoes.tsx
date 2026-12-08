"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import {
  Copy,
  Edit,
  Eye,
  Loader2,
  MoreHorizontal,
  MoreVertical,
  Trash2,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface TabelaAcaoExtra {
  label: string;
  icon?: ComponentType<{ className?: string }>;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}

export interface TabelaAcoesProps {
  viewHref?: string;
  onView?: () => void;
  viewTitle?: string;
  editHref?: string;
  onEdit?: () => void;
  editTitle?: string;
  onDuplicate?: () => void;
  duplicateTitle?: string;
  onDelete?: () => void;
  deleteTitle?: string;
  extraActions?: TabelaAcaoExtra[];
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}

const iconButtonBase =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-ink transition hover:border-line hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 disabled:pointer-events-none disabled:opacity-50";

const menuItemBase =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-muted disabled:pointer-events-none disabled:opacity-50";

export function TabelaAcoes({
  viewHref,
  onView,
  viewTitle = "Ver detalhes",
  editHref,
  onEdit,
  editTitle = "Editar",
  onDuplicate,
  duplicateTitle = "Duplicar",
  onDelete,
  deleteTitle = "Excluir",
  extraActions = [],
  disabled = false,
  loading = false,
  className,
}: TabelaAcoesProps) {
  const hasView = Boolean(viewHref || onView);
  const hasEdit = Boolean(editHref || onEdit);
  const hasDuplicate = Boolean(onDuplicate);
  const hasDelete = Boolean(onDelete);
  const hasExtras = extraActions.length > 0;
  const isDisabled = disabled || loading;

  return (
    <div className={cn("w-10 shrink-0 whitespace-nowrap sm:w-[168px]", className)}>
      {/* Desktop: ordem fixa [Ver] [Editar] [Duplicar] [Excluir] [Menu ...] */}
      <div className="hidden items-center justify-end gap-2 sm:flex">
        {hasView &&
          (viewHref ? (
            <Link
              href={viewHref}
              title={viewTitle}
              aria-label={viewTitle}
              className={iconButtonBase}
            >
              <Eye className="h-4 w-4" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={onView}
              disabled={isDisabled}
              title={viewTitle}
              aria-label={viewTitle}
              className={iconButtonBase}
            >
              <Eye className="h-4 w-4" />
            </button>
          ))}

        {hasEdit &&
          (editHref ? (
            <Link
              href={editHref}
              title={editTitle}
              aria-label={editTitle}
              className={iconButtonBase}
            >
              <Edit className="h-4 w-4" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={onEdit}
              disabled={isDisabled}
              title={editTitle}
              aria-label={editTitle}
              className={iconButtonBase}
            >
              <Edit className="h-4 w-4" />
            </button>
          ))}

        {hasDuplicate && (
          <button
            type="button"
            onClick={onDuplicate}
            disabled={isDisabled}
            title={duplicateTitle}
            aria-label={duplicateTitle}
            className={iconButtonBase}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>
        )}

        {hasDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={isDisabled}
            title={deleteTitle}
            aria-label={deleteTitle}
            className={cn(
              iconButtonBase,
              "text-red-600 hover:border-red-200 hover:bg-red-50",
            )}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}

        {hasExtras && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={isDisabled}
                title="Mais ações"
                aria-label="Mais ações"
                className={iconButtonBase}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MoreHorizontal className="h-4 w-4" />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52 space-y-0.5 p-1.5">
              {extraActions.map((action, index) => {
                const Icon = action.icon;
                if (action.href) {
                  return (
                    <Link
                      key={`${action.label}-${index}`}
                      href={action.href}
                      className={cn(
                        menuItemBase,
                        action.danger && "text-red-600 hover:bg-red-50",
                      )}
                    >
                      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                      <span>{action.label}</span>
                    </Link>
                  );
                }
                return (
                  <button
                    key={`${action.label}-${index}`}
                    type="button"
                    onClick={action.onClick}
                    disabled={isDisabled || action.disabled}
                    className={cn(
                      menuItemBase,
                      action.danger && "text-red-600 hover:bg-red-50",
                    )}
                  >
                    {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Mobile: apenas botão 3 pontinhos com todas as ações */}
      <div className="flex items-center justify-end sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={isDisabled}
              title="Ações"
              aria-label="Abrir menu de ações"
              className={iconButtonBase}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MoreVertical className="h-4 w-4" />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52 space-y-0.5 p-1.5">
            {hasView &&
              (viewHref ? (
                <Link href={viewHref} className={menuItemBase}>
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>{viewTitle}</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onView}
                  disabled={isDisabled}
                  className={menuItemBase}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>{viewTitle}</span>
                </button>
              ))}

            {hasEdit &&
              (editHref ? (
                <Link href={editHref} className={menuItemBase}>
                  <Edit className="h-3.5 w-3.5 shrink-0" />
                  <span>{editTitle}</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onEdit}
                  disabled={isDisabled}
                  className={menuItemBase}
                >
                  <Edit className="h-3.5 w-3.5 shrink-0" />
                  <span>{editTitle}</span>
                </button>
              ))}

            {hasDuplicate && (
              <button
                type="button"
                onClick={onDuplicate}
                disabled={isDisabled}
                className={menuItemBase}
              >
                <Copy className="h-3.5 w-3.5 shrink-0" />
                <span>{duplicateTitle}</span>
              </button>
            )}

            {hasExtras && (
              <>
                {(hasView || hasEdit || hasDuplicate) && (
                  <DropdownMenuSeparator className="my-1 h-px bg-line" />
                )}
                {extraActions.map((action, index) => {
                  const Icon = action.icon;
                  if (action.href) {
                    return (
                      <Link
                        key={`mobile-${action.label}-${index}`}
                        href={action.href}
                        className={cn(
                          menuItemBase,
                          action.danger && "text-red-600 hover:bg-red-50",
                        )}
                      >
                        {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                        <span>{action.label}</span>
                      </Link>
                    );
                  }
                  return (
                    <button
                      key={`mobile-${action.label}-${index}`}
                      type="button"
                      onClick={action.onClick}
                      disabled={isDisabled || action.disabled}
                      className={cn(
                        menuItemBase,
                        action.danger && "text-red-600 hover:bg-red-50",
                      )}
                    >
                      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                      <span>{action.label}</span>
                    </button>
                  );
                })}
              </>
            )}

            {hasDelete && (
              <>
                <DropdownMenuSeparator className="my-1 h-px bg-line" />
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={isDisabled}
                  className={cn(menuItemBase, "text-red-600 hover:bg-red-50")}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{deleteTitle}</span>
                </button>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
