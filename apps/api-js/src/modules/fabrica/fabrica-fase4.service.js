import { AppError } from "../../utils/app-error.js";
import { digitsOnly, round2, round4 } from "./fabrica.service.js";
import { detectBrokenSizeRun } from "./fabrica-fase2.service.js";
import { MARKETPLACE_CANALS } from "./fabrica-fase3.service.js";

export const DASHBOARD_PERIODS = Object.freeze(["hoje", "7d", "30d", "mes", "custom"]);
export const CONTADOR_ZIP_TYPES = Object.freeze(["FISCAL", "FABRICA", "COMPLETO"]);

const REP_SOLD_STATUSES = new Set(["APROVADO", "GEROU_OP"]);
const MKT_SOLD_STATUSES = new Set(["FATURADO", "EXPEDIDO", "DEVOLVIDO_PARCIAL", "DEVOLVIDO"]);
const MES_ANO_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function parseIsoDateBoundary(raw, isEnd = false) {
  const str = String(raw || "").trim();
  if (!str) return null;
  if (DATE_ONLY_RE.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    const dt = new Date(y, m - 1, d, isEnd ? 23 : 0, isEnd ? 59 : 0, isEnd ? 59 : 0, isEnd ? 999 : 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return dt;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

/**
 * Resolves dashboard period query parameters into [startDate, endDate] and previous comparison window.
 */
export function resolveDashboardPeriod({ periodo = "30d", inicio, fim, now = new Date() } = {}) {
  const normalized = String(periodo || "30d").trim().toLowerCase();
  if (!DASHBOARD_PERIODS.includes(normalized)) {
    throw new AppError(
      `Período inválido "${periodo}". Valores aceitos: ${DASHBOARD_PERIODS.join(", ")}.`,
      "INVALID_PERIOD",
      422,
      [],
      { field: "periodo" },
    );
  }

  const refNow = now instanceof Date && !Number.isNaN(now.getTime()) ? new Date(now) : new Date();
  let startDate;
  let endDate;

  if (normalized === "hoje") {
    startDate = startOfDay(refNow);
    endDate = endOfDay(refNow);
  } else if (normalized === "7d") {
    endDate = endOfDay(refNow);
    const s = new Date(refNow);
    s.setDate(s.getDate() - 6);
    startDate = startOfDay(s);
  } else if (normalized === "30d") {
    endDate = endOfDay(refNow);
    const s = new Date(refNow);
    s.setDate(s.getDate() - 29);
    startDate = startOfDay(s);
  } else if (normalized === "mes") {
    startDate = new Date(refNow.getFullYear(), refNow.getMonth(), 1, 0, 0, 0, 0);
    endDate = endOfDay(refNow);
  } else {
    // custom
    startDate = parseIsoDateBoundary(inicio, false);
    endDate = parseIsoDateBoundary(fim, true);
    if (!startDate || !endDate) {
      throw new AppError(
        "Período custom exige parâmetros 'inicio' e 'fim' em formato ISO válido (ex.: YYYY-MM-DD).",
        "INVALID_PERIOD",
        422,
        [],
        { field: "inicio" },
      );
    }
    if (startDate.getTime() > endDate.getTime()) {
      throw new AppError(
        "Data 'inicio' não pode ser posterior à data 'fim'.",
        "INVALID_PERIOD",
        422,
        [],
        { field: "inicio" },
      );
    }
  }

  const spanMs = Math.max(1, endDate.getTime() - startDate.getTime() + 1);
  const prevEndDate = new Date(startDate.getTime() - 1);
  const prevStartDate = new Date(prevEndDate.getTime() - spanMs + 1);

  return {
    periodo: normalized,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
  };
}

export function isOpConcluida(op) {
  const norm = normalizeText(op?.statusPcp);
  return norm === "CONCLUIDO" || norm === "FINALIZADO" || norm === "CANCELADO";
}

export function isOpAtrasada(op, now = new Date()) {
  if (!op || !op.dataPrevistaEntrega) return false;
  if (isOpConcluida(op)) return false;
  const due = op.dataPrevistaEntrega instanceof Date
    ? op.dataPrevistaEntrega
    : new Date(op.dataPrevistaEntrega);
  if (Number.isNaN(due.getTime())) return false;
  const ref = now instanceof Date ? now : new Date(now);
  return due.getTime() < ref.getTime();
}

function emptyPorCanal() {
  const out = {};
  for (const canal of MARKETPLACE_CANALS) {
    out[canal] = { pares: 0, valor: 0, pedidos: 0 };
  }
  return out;
}

/**
 * Pure aggregator for the 7 Factory Dashboard cards.
 * Never returns null fields, never throws on empty datasets.
 */
export function aggregateDashboardCards({
  models = [],
  skus = [],
  orders = [],
  prevOrders = [],
  stageLogs = [],
  prevStageLogs = [],
  inspections = [],
  defects = [],
  costings = [],
  repOrders = [],
  repOrderItems = [],
  salesReps = [],
  mktOrders = [],
  mktItems = [],
  mktReturns = [],
  receivables = [],
  payables = [],
  filterByModelOrColor = false,
  allowedSkuIds = null,
  now = new Date(),
} = {}) {
  const refNow = now instanceof Date ? now : new Date(now);
  const skuSet = allowedSkuIds instanceof Set ? allowedSkuIds : null;

  // ------------------------------------------------------------------
  // 1. PRODUCAO
  // ------------------------------------------------------------------
  let programadoPares = 0;
  let produzidoFromOrders = 0;
  let opsAtivas = 0;
  let opsAtrasadas = 0;
  const orderIdSet = new Set();
  const orderById = new Map();

  for (const op of orders) {
    orderIdSet.add(op.id);
    orderById.set(op.id, op);
    programadoPares += Number(op.qtdTotalPares || 0);
    produzidoFromOrders += Math.max(Number(op.acabados || 0), Number(op.expedidos || 0));
    if (!isOpConcluida(op)) opsAtivas += 1;
    if (isOpAtrasada(op, refNow)) opsAtrasadas += 1;
  }

  let extraStageProduzido = 0;
  for (const log of stageLogs) {
    const etapa = normalizeText(log.etapa);
    if ((etapa === "ACABAMENTO" || etapa === "EXPEDICAO") && !orderIdSet.has(log.talaoId)) {
      extraStageProduzido += Number(log.qtdApontada || 0);
    }
  }
  const produzidoPares = produzidoFromOrders + extraStageProduzido;
  const aProduzirPares = Math.max(0, programadoPares - produzidoPares);
  const pctConclusao = programadoPares > 0 ? round2((produzidoPares / programadoPares) * 100) : 0;

  const prevOrderIdSet = new Set();
  let prevProduzido = 0;
  for (const op of prevOrders) {
    prevOrderIdSet.add(op.id);
    prevProduzido += Math.max(Number(op.acabados || 0), Number(op.expedidos || 0));
  }
  for (const log of prevStageLogs) {
    const etapa = normalizeText(log.etapa);
    if ((etapa === "ACABAMENTO" || etapa === "EXPEDICAO") && !prevOrderIdSet.has(log.talaoId)) {
      prevProduzido += Number(log.qtdApontada || 0);
    }
  }

  let variacaoPct = 0;
  if (prevProduzido > 0) {
    variacaoPct = round2(((produzidoPares - prevProduzido) / prevProduzido) * 100);
  } else if (produzidoPares > 0) {
    variacaoPct = 100;
  }

  const producao = {
    programado_pares: programadoPares,
    produzido_pares: produzidoPares,
    a_produzir_pares: aProduzirPares,
    pct_conclusao: pctConclusao,
    ops_ativas: opsAtivas,
    ops_atrasadas: opsAtrasadas,
    variacao_pct: variacaoPct,
  };

  // ------------------------------------------------------------------
  // 2. ESTOQUE
  // ------------------------------------------------------------------
  let totalParesEstoque = 0;
  let totalParesReservado = 0;
  let totalParesDisponivel = 0;

  for (const sku of skus) {
    if (sku.active === false) continue;
    const saldo = Number(sku.saldoPares || 0);
    const reservado = Math.max(0, Number(sku.reservado || 0));
    totalParesEstoque += saldo;
    totalParesReservado += reservado;
    totalParesDisponivel += Math.max(0, saldo - reservado);
  }

  const brokenReport = detectBrokenSizeRun(models, skus);
  const estoque = {
    total_pares_estoque: totalParesEstoque,
    total_pares_reservado: totalParesReservado,
    total_pares_disponivel: totalParesDisponivel,
    modelos_com_grade_furada: brokenReport.modelos.length,
    lista_grade_furada: brokenReport.modelos,
  };

  // ------------------------------------------------------------------
  // 3. QUALIDADE
  // ------------------------------------------------------------------
  let aprovados = 0;
  let retrabalho = 0;
  let segundaLinha = 0;
  let sucata = 0;

  for (const insp of inspections) {
    const dec = normalizeText(insp.decisao);
    if (dec === "APROVADO") aprovados += 1;
    else if (dec === "RETRABALHO") retrabalho += 1;
    else if (dec === "SEGUNDA_LINHA") segundaLinha += 1;
    else if (dec === "SUCATA") sucata += 1;
  }

  const totalInspecoes = inspections.length;
  const defectCounts = new Map();
  for (const def of defects) {
    const tipo = String(def.tipoDefeito || "").trim();
    if (!tipo) continue;
    defectCounts.set(tipo, (defectCounts.get(tipo) || 0) + 1);
  }
  let defeitoMaisComum = "";
  let maxDefCount = 0;
  for (const [tipo, count] of defectCounts.entries()) {
    if (count > maxDefCount || (count === maxDefCount && tipo.localeCompare(defeitoMaisComum) < 0)) {
      maxDefCount = count;
      defeitoMaisComum = tipo;
    }
  }

  const qualidade = {
    total_inspecoes: totalInspecoes,
    aprovados,
    retrabalho,
    segunda_linha: segundaLinha,
    sucata,
    pct_aprovacao: totalInspecoes > 0 ? round2((aprovados / totalInspecoes) * 100) : 0,
    pct_retrabalho: totalInspecoes > 0 ? round2((retrabalho / totalInspecoes) * 100) : 0,
    defeito_mais_comum: defeitoMaisComum,
  };

  // ------------------------------------------------------------------
  // 4. CUSTEIO
  // ------------------------------------------------------------------
  let sumTeoricoPar = 0;
  let sumRealPar = 0;
  let sumDesvioPct = 0;
  let totalAlertasEstouro = 0;
  let worstCosting = null;
  let custoProducaoTotalPeriodo = 0;

  for (const c of costings) {
    const teorico = Number(c.custoTeoricoPar || 0);
    const real = Number(c.custoRealPar || 0);
    const desvio = Number(c.desvioPct || 0);
    sumTeoricoPar += teorico;
    sumRealPar += real;
    sumDesvioPct += desvio;
    if (c.alertaEstouro) totalAlertasEstouro += 1;

    if (!worstCosting || desvio > Number(worstCosting.desvioPct || 0)) {
      worstCosting = c;
    }

    const op = orderById.get(c.productionOrderId);
    const custoTotalComponentes =
      Number(c.custoMaterialReal || 0) +
      Number(c.custoMaoObra || 0) +
      Number(c.custoBanca || 0) +
      Number(c.custoPerdaCorte || 0) +
      Number(c.custoOverhead || 0) +
      Number(c.custoTooling || 0);
    if (custoTotalComponentes > 0) {
      custoProducaoTotalPeriodo += custoTotalComponentes;
    } else if (op) {
      custoProducaoTotalPeriodo += real * Number(op.qtdTotalPares || 0);
    }
  }

  if (costings.length === 0 && orders.length > 0) {
    for (const op of orders) {
      custoProducaoTotalPeriodo += Number(op.custoTeoricoTotal || 0);
    }
  }

  const costCount = costings.length;
  const worstOp = worstCosting ? orderById.get(worstCosting.productionOrderId) : null;
  const custeio = {
    custo_teorico_medio_par: costCount > 0 ? round2(sumTeoricoPar / costCount) : 0,
    custo_real_medio_par: costCount > 0 ? round2(sumRealPar / costCount) : 0,
    desvio_medio_pct: costCount > 0 ? round2(sumDesvioPct / costCount) : 0,
    total_alertas_estouro: totalAlertasEstouro,
    lote_com_maior_desvio: worstCosting
      ? {
          talaoNumero: worstOp?.talaoNumero || worstCosting.talaoNumero || "",
          desvioPct: round2(worstCosting.desvioPct),
        }
      : { talaoNumero: "", desvioPct: 0 },
  };

  // ------------------------------------------------------------------
  // 5. VENDAS REPRESENTANTE (APROVADO & GEROU_OP ONLY)
  // ------------------------------------------------------------------
  const repNameById = new Map(salesReps.map((r) => [r.id, r.nome || ""]));
  const repItemsByOrder = new Map();
  for (const item of repOrderItems) {
    if (filterByModelOrColor && skuSet && !skuSet.has(item.skuId)) continue;
    const list = repItemsByOrder.get(item.orderId) || [];
    list.push(item);
    repItemsByOrder.set(item.orderId, list);
  }

  let pedidosRepTotal = 0;
  let paresVendidosRep = 0;
  let valorVendidoRep = 0;
  const repAgg = new Map();

  for (const order of repOrders) {
    if (!REP_SOLD_STATUSES.has(normalizeText(order.status))) continue;
    const items = repItemsByOrder.get(order.id) || [];
    let pares = 0;
    let valor = 0;
    if (filterByModelOrColor) {
      if (items.length === 0) continue;
      for (const it of items) {
        pares += Number(it.qtdPares || 0);
        valor += Number(it.totalItem || 0);
      }
    } else if (items.length > 0) {
      for (const it of items) {
        pares += Number(it.qtdPares || 0);
        valor += Number(it.totalItem || 0);
      }
    } else {
      pares = Number(order.totalPares || 0);
      valor = Number(order.totalValor || 0);
    }

    pedidosRepTotal += 1;
    paresVendidosRep += pares;
    valorVendidoRep += valor;

    const entry = repAgg.get(order.repId) || {
      repId: order.repId || "",
      nome: repNameById.get(order.repId) || "Representante",
      pedidos: 0,
      pares: 0,
      valor: 0,
    };
    entry.pedidos += 1;
    entry.pares += pares;
    entry.valor = round2(entry.valor + valor);
    repAgg.set(order.repId, entry);
  }

  const repTop3 = [...repAgg.values()]
    .sort((a, b) => b.valor - a.valor || b.pares - a.pares)
    .slice(0, 3);

  const vendas_representante = {
    pedidos_rep_total: pedidosRepTotal,
    pares_vendidos_rep: paresVendidosRep,
    valor_vendido_rep: round2(valorVendidoRep),
    ticket_medio_par: paresVendidosRep > 0 ? round2(valorVendidoRep / paresVendidosRep) : 0,
    top_representante: repTop3[0] || { repId: "", nome: "", pedidos: 0, pares: 0, valor: 0 },
    top3: repTop3,
  };

  // ------------------------------------------------------------------
  // 6. MARKETPLACE (5 CANAIS)
  // ------------------------------------------------------------------
  const mktItemsByOrder = new Map();
  for (const item of mktItems) {
    if (filterByModelOrColor && skuSet && !skuSet.has(item.skuId)) continue;
    const list = mktItemsByOrder.get(item.orderId) || [];
    list.push(item);
    mktItemsByOrder.set(item.orderId, list);
  }

  const porCanal = emptyPorCanal();
  let pedidosMktTotal = 0;
  let paresVendidosMkt = 0;
  let valorVendidoMkt = 0;

  for (const order of mktOrders) {
    if (!MKT_SOLD_STATUSES.has(normalizeText(order.status))) continue;
    const items = mktItemsByOrder.get(order.id) || [];
    let pares = 0;
    let valor = 0;
    if (filterByModelOrColor) {
      if (items.length === 0) continue;
      for (const it of items) {
        pares += Number(it.qtdPares || 0);
        valor += Number(it.totalItem || 0);
      }
    } else if (items.length > 0) {
      for (const it of items) {
        pares += Number(it.qtdPares || 0);
        valor += Number(it.totalItem || 0);
      }
      // If order.total is set and differs (frete/desconto), prefer order.total when unfiltered
      if (Number(order.total || 0) > 0) {
        valor = Number(order.total);
      }
    } else {
      pares = Number(order.totalPares || 0);
      valor = Number(order.total || 0);
    }

    pedidosMktTotal += 1;
    paresVendidosMkt += pares;
    valorVendidoMkt += valor;

    const canalKey = normalizeText(order.canal);
    if (porCanal[canalKey]) {
      porCanal[canalKey].pedidos += 1;
      porCanal[canalKey].pares += pares;
      porCanal[canalKey].valor = round2(porCanal[canalKey].valor + valor);
    }
  }

  let devolucoesPares = 0;
  for (const ret of mktReturns) {
    if (normalizeText(ret.status) === "RECUSADA" || normalizeText(ret.status) === "CANCELADA") {
      continue;
    }
    if (filterByModelOrColor && skuSet && !skuSet.has(ret.skuId)) continue;
    devolucoesPares += Number(ret.qtdPares || 0);
  }

  const mktTop3 = MARKETPLACE_CANALS
    .map((canal) => ({ canal, ...porCanal[canal] }))
    .filter((c) => c.pedidos > 0 || c.pares > 0 || c.valor > 0)
    .sort((a, b) => b.valor - a.valor || b.pares - a.pares)
    .slice(0, 3);

  const marketplace = {
    pedidos_marketplace_total: pedidosMktTotal,
    pares_vendidos_mkt: paresVendidosMkt,
    valor_vendido_mkt: round2(valorVendidoMkt),
    por_canal: porCanal,
    devolucoes_pares: devolucoesPares,
    pct_devolucao: paresVendidosMkt > 0 ? round2((devolucoesPares / paresVendidosMkt) * 100) : 0,
    top3: mktTop3,
  };

  // ------------------------------------------------------------------
  // 7. FINANCEIRO FABRICA
  // ------------------------------------------------------------------
  let aReceberFabrica = 0;
  let vencidoFabrica = 0;
  for (const r of receivables) {
    const st = normalizeText(r.status);
    if (st === "SETTLED" || st === "PAID" || st === "CANCELED" || st === "CANCELLED") continue;
    const saldo = Math.max(0, Number(r.amount || 0) - Number(r.paidAmount || 0));
    aReceberFabrica += saldo;
    const due = r.dueDate ? new Date(r.dueDate) : null;
    if (due && !Number.isNaN(due.getTime()) && due.getTime() < refNow.getTime()) {
      vencidoFabrica += saldo;
    }
  }

  let aPagarBanca = 0;
  for (const p of payables) {
    const st = normalizeText(p.status);
    if (st === "PAID" || st === "SETTLED" || st === "CANCELED" || st === "CANCELLED") continue;
    aPagarBanca += Math.max(0, Number(p.amount || 0));
  }

  const custoTotalRounded = round2(custoProducaoTotalPeriodo);
  const receitaTotalPeriodo = round2(valorVendidoRep + valorVendidoMkt);
  const margemEstimada = round2(receitaTotalPeriodo - custoTotalRounded);
  const semVinculo = receivables.length === 0 && payables.length === 0;

  const financeiro_fabrica = {
    a_receber_fabrica: round2(aReceberFabrica),
    vencido_fabrica: round2(vencidoFabrica),
    a_pagar_banca: round2(aPagarBanca),
    custo_producao_total_periodo: custoTotalRounded,
    margem_estimada: margemEstimada,
    aviso: semVinculo ? "Sem vinculo financeiro" : "",
  };

  return {
    producao,
    estoque,
    qualidade,
    custeio,
    vendas_representante,
    marketplace,
    financeiro_fabrica,
  };
}

// ============================================================================
// 4.2 PORTAL DO CONTADOR FABRICA — PURE RULES, VALIDATION, CSV & ZIP BUILDER
// ============================================================================

export function getCurrentMesAno(now = new Date()) {
  const ref = now instanceof Date ? now : new Date(now);
  const y = ref.getFullYear();
  const m = String(ref.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function validateMesAno(rawMesAno, now = new Date()) {
  const mesAno = String(rawMesAno || "").trim();
  if (!MES_ANO_RE.test(mesAno)) {
    throw new AppError(
      `Parâmetro 'mes_ano' inválido ("${rawMesAno || ""}"). Use o formato YYYY-MM.`,
      "INVALID_MES_ANO",
      422,
      [],
      { field: "mes_ano" },
    );
  }

  const currentMes = getCurrentMesAno(now);
  if (mesAno > currentMes) {
    throw new AppError(
      `Não é permitido gerar ou consultar pacote para mês futuro (${mesAno}). Mês atual: ${currentMes}.`,
      "FUTURE_MONTH_NOT_ALLOWED",
      422,
      [],
      { field: "mes_ano" },
    );
  }

  const [year, month] = mesAno.split("-").map(Number);
  const startDate = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  return {
    mesAno,
    year,
    month,
    startDate,
    endDate,
    isCurrentMonth: mesAno === currentMes,
  };
}

export function validateZipTipo(rawTipo) {
  const tipo = String(rawTipo || "").trim().toUpperCase();
  if (!CONTADOR_ZIP_TYPES.includes(tipo)) {
    throw new AppError(
      `Tipo de pacote ZIP inválido ("${rawTipo || ""}"). Valores aceitos: ${CONTADOR_ZIP_TYPES.join(", ")}.`,
      "INVALID_ZIP_TYPE",
      422,
      [],
      { field: "tipo" },
    );
  }
  return tipo;
}

export function buildContadorZipFileName(cnpj, mesAno, tipo) {
  const cnpjDigits = digitsOnly(cnpj) || "00000000000000";
  const normalizedTipo = validateZipTipo(tipo);
  return `${cnpjDigits}_${mesAno}_${normalizedTipo}.zip`;
}

export function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(headers, rows = []) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildFallbackXml({
  modelo = "55",
  numero = "",
  serie = "1",
  chaveAcesso = "",
  dataEmissao = "",
  valor = 0,
  status = "",
  empresaCnpj = "",
  empresaNome = "",
} = {}) {
  const isCte = String(modelo) === "57";
  const rootTag = isCte ? "cteResumo" : "nfeResumo";
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${rootTag}>`,
    `  <emitenteCnpj>${escapeXml(digitsOnly(empresaCnpj))}</emitenteCnpj>`,
    `  <emitenteNome>${escapeXml(empresaNome)}</emitenteNome>`,
    `  <modelo>${escapeXml(modelo)}</modelo>`,
    `  <serie>${escapeXml(serie)}</serie>`,
    `  <numero>${escapeXml(numero)}</numero>`,
    `  <chaveAcesso>${escapeXml(chaveAcesso)}</chaveAcesso>`,
    `  <dataEmissao>${escapeXml(dataEmissao)}</dataEmissao>`,
    `  <valorTotal>${round2(valor).toFixed(2)}</valorTotal>`,
    `  <status>${escapeXml(status)}</status>`,
    `</${rootTag}>`,
    "",
  ].join("\n");
}

function formatDateIso(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/**
 * Builds the list of file entries for buildZipBuffer according to tipo (FISCAL | FABRICA | COMPLETO).
 * Guarantees non-empty archive: includes README.txt ("Sem movimentacao neste mes") + CSV headers when empty.
 */
export function buildContadorZipEntries({
  tipo,
  mesAno,
  company = {},
  notas = [],
  ops = [],
  estoque = [],
  custeios = [],
  inspecoes = [],
  repOrders = [],
  mktOrders = [],
} = {}) {
  const normalizedTipo = validateZipTipo(tipo);
  const includeFiscal = normalizedTipo === "FISCAL" || normalizedTipo === "COMPLETO";
  const includeFabrica = normalizedTipo === "FABRICA" || normalizedTipo === "COMPLETO";

  const entries = [];
  let movementCount = 0;

  if (includeFiscal) {
    movementCount += notas.length;
    const notaRows = [];
    for (let i = 0; i < notas.length; i += 1) {
      const n = notas[i];
      const prefix = String(n.modelo) === "57" ? "cte" : "nfe";
      const fileSlug = digitsOnly(n.chaveAcesso) || `${n.numero || "sem-num"}_${i + 1}`;
      const xmlContent =
        n.xmlContent && String(n.xmlContent).trim().length > 0
          ? String(n.xmlContent)
          : buildFallbackXml({
              modelo: n.modelo,
              numero: n.numero,
              serie: n.serie,
              chaveAcesso: n.chaveAcesso,
              dataEmissao: formatDateIso(n.dataEmissao),
              valor: n.valor,
              status: n.status,
              empresaCnpj: company.cnpj,
              empresaNome: company.tradeName || company.legalName || "",
            });
      entries.push({
        name: `xml/${prefix}_${fileSlug}.xml`,
        content: xmlContent,
      });

      notaRows.push([
        n.numero || "",
        n.modelo || "",
        n.serie || "",
        formatDateIso(n.dataEmissao),
        round2(n.valor).toFixed(2),
        n.status || "",
        n.chaveAcesso || "",
        n.xmlDisponivel ? "SIM" : "RESUMO",
      ]);
    }

    entries.push({
      name: "notas_fiscais.csv",
      content: toCsv(
        ["numero", "modelo", "serie", "data_emissao", "valor", "status", "chave_acesso", "xml_disponivel"],
        notaRows,
      ),
    });
  }

  if (includeFabrica) {
    movementCount +=
      ops.length +
      estoque.length +
      custeios.length +
      inspecoes.length +
      repOrders.length +
      mktOrders.length;

    entries.push({
      name: "ops.csv",
      content: toCsv(
        [
          "talao_numero",
          "modelo",
          "cor",
          "qtd_total_pares",
          "cortados",
          "montados",
          "acabados",
          "expedidos",
          "status_pcp",
          "custo_teorico_total",
          "custo_real_par",
          "data_criacao",
        ],
        ops.map((op) => [
          op.talaoNumero || "",
          op.modeloNomeSnapshot || "",
          op.corSnapshot || "",
          Number(op.qtdTotalPares || 0),
          Number(op.cortados || 0),
          Number(op.montados || 0),
          Number(op.acabados || 0),
          Number(op.expedidos || 0),
          op.statusPcp || "",
          round2(op.custoTeoricoTotal).toFixed(2),
          round4(op.custoRealPar || 0).toFixed(4),
          formatDateIso(op.createdAt),
        ]),
      ),
    });

    entries.push({
      name: "estoque_por_par.csv",
      content: toCsv(
        ["sku", "modelo", "cor", "tamanho", "linha", "saldo_pares", "reservado", "disponivel"],
        estoque.map((item) => [
          item.sku || "",
          item.nomeModelo || "",
          item.corNome || "",
          item.tamanho ?? "",
          item.linha || "PRIMEIRA",
          Number(item.saldoPares || 0),
          Number(item.reservado || 0),
          Number(item.disponivel || 0),
        ]),
      ),
    });

    entries.push({
      name: "custeio.csv",
      content: toCsv(
        [
          "talao_numero",
          "custo_teorico_par",
          "custo_real_par",
          "desvio_par",
          "desvio_pct",
          "alerta_estouro",
          "custo_material_real",
          "custo_mao_obra",
          "custo_banca",
          "custo_overhead",
          "atualizado_em",
        ],
        custeios.map((c) => [
          c.talaoNumero || "",
          round4(c.custoTeoricoPar).toFixed(4),
          round4(c.custoRealPar).toFixed(4),
          round4(c.desvioPar).toFixed(4),
          round2(c.desvioPct).toFixed(2),
          c.alertaEstouro ? "SIM" : "NAO",
          round2(c.custoMaterialReal).toFixed(2),
          round2(c.custoMaoObra).toFixed(2),
          round2(c.custoBanca).toFixed(2),
          round2(c.custoOverhead).toFixed(2),
          formatDateIso(c.updatedAt || c.createdAt),
        ]),
      ),
    });

    entries.push({
      name: "qualidade_laudos.csv",
      content: toCsv(
        [
          "talao_numero",
          "gate",
          "lote_tamanho",
          "amostra_tamanho",
          "aql_nivel",
          "defeitos_criticos",
          "defeitos_maiores",
          "defeitos_menores",
          "decisao",
          "inspetor",
          "data_inspecao",
        ],
        inspecoes.map((q) => [
          q.talaoNumero || "",
          q.gate || "",
          Number(q.loteTamanho || 0),
          Number(q.amostraTamanho || 0),
          round2(q.aqlNivel).toFixed(2),
          Number(q.defeitosCriticos || 0),
          Number(q.defeitosMaiores || 0),
          Number(q.defeitosMenores || 0),
          q.decisao || "",
          q.inspectorNome || q.inspectorId || "",
          formatDateIso(q.createdAt),
        ]),
      ),
    });

    entries.push({
      name: "vendas_representante.csv",
      content: toCsv(
        ["pedido_id", "representante", "status", "total_pares", "total_valor", "pronta_entrega", "data_criacao"],
        repOrders.map((r) => [
          r.id || "",
          r.repNome || "",
          r.status || "",
          Number(r.totalPares || 0),
          round2(r.totalValor).toFixed(2),
          r.prontaEntrega ? "SIM" : "NAO",
          formatDateIso(r.createdAt),
        ]),
      ),
    });

    entries.push({
      name: "vendas_marketplace.csv",
      content: toCsv(
        ["canal", "pedido_externo_id", "cliente_nome", "status", "total_pares", "frete", "desconto", "total", "data_criacao"],
        mktOrders.map((m) => [
          m.canal || "",
          m.pedidoExternoId || "",
          m.clienteNome || "",
          m.status || "",
          Number(m.totalPares || 0),
          round2(m.frete).toFixed(2),
          round2(m.desconto).toFixed(2),
          round2(m.total).toFixed(2),
          formatDateIso(m.createdAt),
        ]),
      ),
    });
  }

  const hasMovement = movementCount > 0;
  if (!hasMovement) {
    entries.unshift({
      name: "README.txt",
      content: [
        "Sem movimentacao neste mes",
        `Competencia: ${mesAno}`,
        `Pacote: ${normalizedTipo}`,
        `Empresa: ${company.tradeName || company.legalName || ""}`,
        `CNPJ: ${digitsOnly(company.cnpj)}`,
        "",
      ].join("\n"),
    });
  }

  return { entries, hasMovement };
}

// ============================================================================
// READ-ONLY GUARDS
// ============================================================================

/**
 * Blocks any non-GET/HEAD/OPTIONS request for users with role ACCOUNTANT
 * on operational factory routers (fabrica, vendas, marketplaces).
 */
export function blockAccountantWriteMiddleware(request, _response, next) {
  const role = String(request.user?.role || "").toUpperCase();
  const method = String(request.method || "GET").toUpperCase();
  if (role === "ACCOUNTANT" && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    return next(
      new AppError(
        "Usuário contador possui acesso somente leitura nos módulos da fábrica.",
        "ACCOUNTANT_READ_ONLY",
        403,
      ),
    );
  }
  return next();
}

/**
 * Strict read-only guard for /contador-fabrica router.
 * Allows only GET/HEAD/OPTIONS and POST /zip. Everything else -> 403 METHOD_NOT_ALLOWED.
 */
export function contadorReadOnlyGuard(request, _response, next) {
  const method = String(request.method || "GET").toUpperCase();
  const path = String(request.path || "");
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }
  if (method === "POST" && (path === "/zip" || path === "/zip/")) {
    return next();
  }
  return next(
    new AppError("Portal do Contador é somente leitura.", "METHOD_NOT_ALLOWED", 403),
  );
}
