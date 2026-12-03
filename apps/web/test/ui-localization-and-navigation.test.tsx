import { describe, expect, it } from "vitest";

import {
  BREADCRUMB_LABELS,
  isNavItemActive,
  resolveBreadcrumbLabel,
} from "@/components/app-shell";
import { pendingLabels } from "@/components/dashboard/dashboard-view";
import { alertSeverityLabels } from "@/components/modules/module-view";
import { normalizePtBrText } from "@/lib/utils";

describe("navegação lateral e breadcrumbs em pt-BR", () => {
  it("destaca apenas Fechamento Fiscal em /monthly-closing e seus aliases", () => {
    expect(isNavItemActive("/monthly-closing", "/monthly-closing")).toBe(true);
    expect(isNavItemActive("/reports/monthly-closing", "/monthly-closing")).toBe(true);
    expect(isNavItemActive("/fechamento-fiscal", "/monthly-closing")).toBe(true);
    expect(isNavItemActive("/monthly-closing", "/documents/incoming")).toBe(false);
    expect(isNavItemActive("/documents/incoming", "/documents/incoming")).toBe(true);
    expect(isNavItemActive("/documents/incoming", "/monthly-closing")).toBe(false);
  });

  it("traduz segmentos de breadcrumbs sem expor termos em inglês", () => {
    expect(BREADCRUMB_LABELS.documents).toBe("Documentos");
    expect(BREADCRUMB_LABELS.alerts).toBe("Alertas");
    expect(BREADCRUMB_LABELS.settings).toBe("Configurações");
    expect(resolveBreadcrumbLabel("documents", "/documents")).toBe("Documentos");
    expect(resolveBreadcrumbLabel("incoming", "/documents/incoming")).toBe("NF-e Entrada");
    expect(resolveBreadcrumbLabel("alerts", "/alerts")).toBe("Alertas");
    expect(resolveBreadcrumbLabel("settings", "/settings")).toBe("Configurações");
    expect(resolveBreadcrumbLabel("subscription", "/settings/subscription")).toBe("Planos e assinatura");
  });
});

describe("localização pt-BR no Dashboard e Alertas", () => {
  it("mapeia tipos de pendências retornados pela API/seed para pt-BR", () => {
    expect(pendingLabels.cancelled).toBe("NF-e canceladas");
    expect(pendingLabels.certificate).toBe("Certificado digital pendente");
    expect(pendingLabels.summary).toBe("XML completo pendente");
    expect(pendingLabels.new_supplier).toBe("Novos fornecedores");
    expect(pendingLabels["new supplier"]).toBe("Novos fornecedores");
    expect(pendingLabels.sync).toBe("Sincronização pendente");
  });

  it("mapeia severidade dos alertas para Alta, Média e Baixa", () => {
    expect(alertSeverityLabels.high).toBe("Alta");
    expect(alertSeverityLabels.medium).toBe("Média");
    expect(alertSeverityLabels.low).toBe("Baixa");
    expect(alertSeverityLabels.HIGH).toBe("Alta");
    expect(alertSeverityLabels.MEDIUM).toBe("Média");
    expect(alertSeverityLabels.LOW).toBe("Baixa");
  });

  it("normaliza acentuação de textos legados vindos do seed", () => {
    expect(normalizePtBrText("Certificado digital nao cadastrado")).toBe(
      "Certificado digital não cadastrado",
    );
    expect(normalizePtBrText("NF-e cancelada apos entrada")).toBe(
      "NF-e cancelada após entrada",
    );
    expect(normalizePtBrText("Janela de sincronizacao disponivel")).toBe(
      "Janela de sincronização disponível",
    );
    expect(
      normalizePtBrText(
        "Envie um certificado A1 para habilitar a sincronizacao simulada e preparar a integracao fiscal.",
      ),
    ).toBe(
      "Envie um certificado A1 para habilitar a sincronização simulada e preparar a integração fiscal.",
    );
  });
});
