import { apiFetch, getCompanyId, getToken } from "@/lib/api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3333/api";

function requireCompanyId(companyId?: string): string {
  const resolved = companyId || getCompanyId();
  if (!resolved) {
    throw new Error("Selecione uma empresa ativa para acessar a Fábrica de Calçado.");
  }
  return resolved;
}

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

// ============================================================================
// TYPES — 1.1 MODELOS, SKUs & FICHA TÉCNICA
// ============================================================================

export type ComplexidadeBanca = "simples" | "medio" | "complexo" | string;

export interface ShoeModelSku {
  id: string;
  companyId: string;
  modelId: string;
  sku: string;
  tamanho: number;
  linha: "PRIMEIRA" | "SEGUNDA" | string;
  barcode?: string | null;
  etiqueta?: string | null;
  precoVenda?: number | string | null;
  saldoPares: number;
  reservado: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShoeModel {
  id: string;
  companyId: string;
  code: string;
  nomeModelo: string;
  corNome: string;
  corPantone: string;
  toleranciaDeltaE: number | string;
  formaId: string;
  baseTamanho: number;
  gradeInicio: number;
  gradeFim: number;
  construcao: string;
  goldenSampleFoto?: string | null;
  complexidadeBanca: ComplexidadeBanca;
  leadTimeCorteDias: number;
  leadTimePespontoDias: number;
  leadTimeMontagemDias: number;
  leadTimeAcabamentoDias: number;
  detectorMetalObrig: boolean;
  precoVendaSugerido?: number | string | null;
  status: string;
  currentTechVersion: number;
  createdAt: string;
  updatedAt: string;
  skus?: ShoeModelSku[];
  techSpecs?: ShoeTechSpec[];
  boms?: ShoeBom[];
  bomStatus?: string;
  _count?: {
    skus?: number;
  };
}

export interface CreateShoeModelPayload {
  code?: string;
  nomeModelo: string;
  corNome: string;
  corPantone: string;
  toleranciaDeltaE?: number;
  formaId: string;
  baseTamanho?: number;
  gradeInicio: number;
  gradeFim: number;
  construcao?: string;
  goldenSampleFoto?: string | null;
  complexidadeBanca?: ComplexidadeBanca;
  leadTimeCorteDias?: number;
  leadTimePespontoDias?: number;
  leadTimeMontagemDias?: number;
  leadTimeAcabamentoDias?: number;
  detectorMetalObrig?: boolean;
  precoVendaSugerido?: number | null;
  status?: string;
}

export interface ShoeTechSpec {
  id: string;
  companyId: string;
  modelId: string;
  version: number;
  frozen: boolean;
  desenhosJson: {
    lateralExterno?: string;
    lateralInterno?: string;
    superior?: string;
    sola?: string;
    traseiro?: string;
    observacoes?: string;
  };
  bomSummaryRef?: string | null;
  coresPantoneJson: Array<{
    componente: string;
    corNome: string;
    pantone: string;
    deltaEMax?: number;
  }>;
  medidasJson: {
    baseTamanho?: number;
    alturaSaltoMm?: number;
    alturaCanoMm?: number;
    biqueiraMm?: number;
    espessuraSolaMm?: number;
    observacoes?: string;
  };
  construcaoDetalhe: string;
  montagemJson: {
    temperaturaPrensaC?: number;
    tempoPrensaSeg?: number;
    pressaoBar?: number;
    adesivo?: string;
    secagemMin?: number;
    observacoes?: string;
  };
  logoJson: {
    arquivoUrl?: string;
    formato?: string;
    posicao?: string;
    dimensoesMm?: string;
    tecnica?: string;
  };
  gradingJson: {
    incrementoComprimentoMm?: number;
    incrementoLarguraMm?: number;
    regraGrade?: string;
    observacoes?: string;
  };
  embalagemJson: {
    caixaIndividual?: string;
    papelSeda?: string;
    enchimento?: string;
    etiquetaCaixa?: string;
    paresPorCaixaColetiva?: number;
  };
  testesJson: {
    descolagemMinNmm?: number;
    abrasaoSola?: string;
    flexaoCiclos?: number;
    detectorMetal?: boolean;
    observacoes?: string;
  };
  changedBy?: string | null;
  changeNote?: string | null;
  createdAt: string;
}

export interface SaveTechSpecPayload {
  desenhosJson: ShoeTechSpec["desenhosJson"];
  bomSummaryRef?: string | null;
  coresPantoneJson: ShoeTechSpec["coresPantoneJson"];
  medidasJson: ShoeTechSpec["medidasJson"];
  construcaoDetalhe: string;
  montagemJson: ShoeTechSpec["montagemJson"];
  logoJson: ShoeTechSpec["logoJson"];
  gradingJson: ShoeTechSpec["gradingJson"];
  embalagemJson: ShoeTechSpec["embalagemJson"];
  testesJson: ShoeTechSpec["testesJson"];
  changedBy?: string;
  changeNote?: string;
  frozen?: boolean;
}

// ============================================================================
// TYPES — 1.2 BOM POR GRADE & INSUMOS
// ============================================================================

export interface ShoeBomItem {
  id?: string;
  bomId?: string;
  material: string;
  categoriaInsumo: string;
  espessuraGramatura?: string | null;
  corPantone?: string | null;
  fornecedorId?: string | null;
  fornecedorNome?: string | null;
  unidadeCanonica: string;
  consumoPorParBase: number | string;
  consumoPorTamanhoJson: Record<string, number>;
  perdaPct: number | string;
  custoUnitario: number | string;
  materialSubstituto?: string | null;
  equivalenciaInsumoJson?: Record<string, string | number> | null;
}

export interface ShoeBom {
  id: string;
  companyId: string;
  modelId: string;
  fichaVersao: number;
  status: "COMPLETA" | "INCOMPLETA" | string;
  observacoes?: string | null;
  createdAt: string;
  updatedAt: string;
  model?: ShoeModel;
  modeloNome?: string;
  modeloCode?: string;
  items?: ShoeBomItem[];
  pendencias?: string[];
  custoBasePorPar?: number;
}

export interface CreateOrUpdateBomPayload {
  modelId: string;
  fichaVersao?: number;
  observacoes?: string | null;
  items: Array<{
    material: string;
    categoriaInsumo: string;
    espessuraGramatura?: string | null;
    corPantone?: string | null;
    fornecedorId?: string | null;
    unidadeCanonica: string;
    consumoPorParBase: number;
    consumoPorTamanhoJson: Record<string, number>;
    perdaPct: number;
    custoUnitario: number;
    materialSubstituto?: string | null;
    equivalenciaInsumoJson?: Record<string, string | number> | null;
  }>;
}

export interface BomCalculationItem {
  material: string;
  categoriaInsumo: string;
  unidadeCanonica: string;
  consumoLiquido: number;
  perdaPct: number;
  consumoComPerda: number;
  custoUnitario: number;
  custoTotal: number;
  formulaTexto?: string;
  porTamanho?: Record<string, number>;
}

export interface BomCalculationResult {
  bomId: string;
  totalPares: number;
  custoTotalTeorico: number;
  custoMedioPorPar: number;
  itens: BomCalculationItem[];
}

export interface ShoeMaterialStock {
  id: string;
  companyId: string;
  materialName: string;
  categoria: string;
  tamanho?: number | null;
  unidade: string;
  saldo: number | string;
  updatedAt: string;
}

// ============================================================================
// TYPES — 1.3 PCP & ORDENS / TALÕES
// ============================================================================

export interface QrKitItem {
  qrCode: string;
  tamanho: number;
  pares: number;
  kitNumero?: number;
}

export interface BlockedSizeItem {
  tamanho: number;
  motivo: string;
  categoria?: string;
  material?: string;
  precisa?: number;
  tem?: number;
}

export interface ShoeProductionOrder {
  id: string;
  companyId: string;
  talaoNumero: string;
  cicloPbc?: string | null;
  pedidoId?: string | null;
  modelId: string;
  modeloNomeSnapshot: string;
  corSnapshot: string;
  fichaVersaoCongelada: number;
  fotoModeloSnapshot?: string | null;
  qtdTotalPares: number;
  qtdPorNumeracaoJson: Record<string, number>;
  talaoAuxiliarAviamento?: string | null;
  quantidadeFormas: number;
  qrKitsJson: QrKitItem[];
  statusPcp: string;
  gargaloSugerido?: string | null;
  sequenciaConfirmada: boolean;
  corteLiberadoTamanhos?: number[] | Record<string, number> | null;
  corteBloqueadoTamanhos?: BlockedSizeItem[] | null;
  excecaoGradeMinima: boolean;
  excecaoAprovador?: string | null;
  excecaoMotivo?: string | null;
  cortados: number;
  naBanca: number;
  retornados: number;
  montados: number;
  acabados: number;
  expedidos: number;
  dataPrevistaEntrega?: string | null;
  custoTeoricoTotal: number | string;
  createdAt: string;
  updatedAt: string;
  model?: ShoeModel;
  stageLogs?: ShoeStageLog[];
  dispatches?: ShoeWorkshopDispatch[];
}

export interface PcpOverviewResponse {
  kpis: {
    programadoPares: number;
    produzidoPares: number;
    aProduzirPares: number;
    totalOrdens: number;
    ordensAtrasadas?: number;
    gargaloPrincipal?: string | null;
  };
  porCiclo?: Array<{
    ciclo: string;
    ordens: number;
    programado: number;
    produzido: number;
    aProduzir: number;
  }>;
  porGargalo?: Array<{
    gargalo: string;
    ordens: number;
    pares: number;
  }>;
  ordens: ShoeProductionOrder[];
}

export interface CreateProductionOrderPayload {
  modelId: string;
  cicloPbc?: string | null;
  pedidoId?: string | null;
  qtdTotalPares: number;
  qtdPorNumeracaoJson: Record<string, number>;
  talaoAuxiliarAviamento?: string | null;
  quantidadeFormas?: number;
  dataPrevistaEntrega?: string | null;
  excecaoGradeMinima?: boolean;
  excecaoAprovador?: string | null;
  excecaoMotivo?: string | null;
}

export interface ReleaseCuttingResponse {
  order: ShoeProductionOrder;
  tamanhosLiberados: number[];
  tamanhosBloqueados: BlockedSizeItem[];
  message?: string;
}

// ============================================================================
// TYPES — 1.4 BANCAS & REMESSAS
// ============================================================================

export interface ShoeWorkshop {
  id: string;
  companyId: string;
  nome: string;
  cnpj?: string | null;
  telefone: string;
  contato?: string | null;
  endereco: string;
  modelosAtendidosJson: string[];
  precosComplexidadeJson: {
    simples?: number;
    medio?: number;
    complexo?: number;
    [key: string]: number | undefined;
  };
  prazoDias: number;
  formaPagamento: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  taxaAprovacao?: number;
  totalEnviado?: number;
  totalAprovado?: number;
  totalRetrabalho?: number;
  saldoAberto?: number;
  atrasosCount?: number;
}

export interface CreateWorkshopPayload {
  nome: string;
  cnpj?: string | null;
  telefone: string;
  contato?: string | null;
  endereco: string;
  modelosAtendidosJson: string[];
  precosComplexidadeJson: {
    simples: number;
    medio: number;
    complexo: number;
  };
  prazoDias?: number;
  formaPagamento?: string;
  active?: boolean;
}

export interface DispatchEtiqueta {
  qrCode?: string;
  talaoNumero?: string;
  remessaNumero?: string;
  tamanho: number;
  pares: number;
  bancaNome?: string;
}

export interface ShoeWorkshopDispatch {
  id: string;
  companyId: string;
  remessaNumero: string;
  talaoId: string;
  bancaId: string;
  complexidade: ComplexidadeBanca;
  precoPorPar: number | string;
  kitsEnviadosJson: Record<string, number>;
  totalEnviado: number;
  materialEnviadoJson?: Array<{ material: string; quantidade: number; unidade: string }> | null;
  etiquetasJson: DispatchEtiqueta[];
  cfopRemessa?: string | null;
  cfopRetorno?: string | null;
  comprovanteGerado: boolean;
  recebimentoConfirmadoEm?: string | null;
  ocorrenciaRecebimento?: string | null;
  dataEnvio: string;
  dataRetornoPrevista: string;
  paresRetornadosJson?: Record<string, number> | null;
  totalRetornado: number;
  aprovados: number;
  retrabalho: number;
  reprovados: number;
  perda: number;
  motivosDefeitoJson?: Array<{ motivo: string; quantidade: number }> | null;
  qcConcluido: boolean;
  saldoBanca: number;
  valorAPagar: number | string;
  payableId?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  talao?: ShoeProductionOrder;
  banca?: ShoeWorkshop;
  talaoNumero?: string;
  bancaNome?: string;
  atrasada?: boolean;
  diasAtraso?: number;
  avisoCfop?: string | null;
}

export interface CreateDispatchPayload {
  talaoId: string;
  bancaId: string;
  complexidade?: ComplexidadeBanca;
  precoPorPar?: number;
  kitsEnviadosJson: Record<string, number>;
  materialEnviadoJson?: Array<{ material: string; quantidade: number; unidade: string }>;
  cfopRemessa?: string | null;
  cfopRetorno?: string | null;
  dataRetornoPrevista?: string | null;
}

export interface WorkshopBalanceRow {
  bancaId: string;
  bancaNome: string;
  telefone?: string;
  prazoDias?: number;
  remessasAbertas: number;
  totalEnviado: number;
  totalRetornado: number;
  saldoNaBanca: number;
  valorPendente: number;
  remessasAtrasadas: number;
  taxaQualidadePct?: number;
  remessas?: ShoeWorkshopDispatch[];
}

// ============================================================================
// TYPES — 1.5 APONTAMENTO POR ETAPA
// ============================================================================

export type StageName = "corte" | "pesponto" | "montagem" | "acabamento" | "expedicao" | string;

export interface ShoeStageLog {
  id: string;
  companyId: string;
  talaoId: string;
  etapa: StageName;
  operadorId: string;
  operadorNome?: string | null;
  qrCodeBipado?: string | null;
  tamanho?: number | null;
  qtdApontada: number;
  loteMaterial?: string | null;
  defeito: boolean;
  observacao?: string | null;
  fotoDefeito?: string | null;
  detalhesJson?: Record<string, unknown> | null;
  dataHora: string;
  talao?: ShoeProductionOrder;
  talaoNumero?: string;
}

export interface CreateStageLogPayload {
  talaoId: string;
  etapa: StageName;
  operadorId: string;
  operadorNome?: string;
  qrCodeBipado?: string | null;
  tamanho?: number | null;
  qtdApontada: number;
  loteMaterial?: string | null;
  defeito?: boolean;
  observacao?: string | null;
  fotoDefeito?: string | null;
  detalhesJson?: Record<string, unknown> | null;
}

// ============================================================================
// HELPERS DE UNWRAP
// ============================================================================

function unwrapList<T>(res: T[] | { items?: T[]; data?: T[]; models?: T[]; boms?: T[]; orders?: T[]; workshops?: T[]; dispatches?: T[]; logs?: T[]; balances?: T[]; stocks?: T[] }): T[] {
  if (Array.isArray(res)) return res;
  if (!res || typeof res !== "object") return [];
  return (
    res.items ??
    res.data ??
    res.models ??
    res.boms ??
    res.orders ??
    res.workshops ??
    res.dispatches ??
    res.logs ??
    res.balances ??
    res.stocks ??
    []
  );
}

// ============================================================================
// 1.1 MODELOS & FICHA TÉCNICA
// ============================================================================

export async function listShoeModels(
  params?: { search?: string; status?: string },
  companyId?: string,
): Promise<ShoeModel[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeModel[] | { items?: ShoeModel[]; data?: ShoeModel[]; models?: ShoeModel[] }>(
    `/companies/${cid}/fabrica/modelos${buildQuery(params)}`,
  );
  return unwrapList(res);
}

export async function createShoeModel(
  payload: CreateShoeModelPayload,
  companyId?: string,
): Promise<ShoeModel> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeModel>(`/companies/${cid}/fabrica/modelos`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getShoeModel(id: string, companyId?: string): Promise<ShoeModel> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeModel>(`/companies/${cid}/fabrica/modelos/${id}`);
}

export async function updateShoeModel(
  id: string,
  payload: Partial<CreateShoeModelPayload>,
  companyId?: string,
): Promise<ShoeModel> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeModel>(`/companies/${cid}/fabrica/modelos/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function createSecondLineSkus(
  modelId: string,
  payload?: { descontoPct?: number; precoVenda?: number },
  companyId?: string,
): Promise<{ skus: ShoeModelSku[]; created?: number }> {
  const cid = requireCompanyId(companyId);
  return apiFetch<{ skus: ShoeModelSku[]; created?: number }>(
    `/companies/${cid}/fabrica/modelos/${modelId}/skus/segunda-linha`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export async function getTechSpec(
  modelId: string,
  companyId?: string,
): Promise<{ current: ShoeTechSpec | null; versions: ShoeTechSpec[]; model?: ShoeModel }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    | { current?: ShoeTechSpec | null; versions?: ShoeTechSpec[]; model?: ShoeModel }
    | ShoeTechSpec[]
  >(`/companies/${cid}/fabrica/modelos/${modelId}/ficha`);
  if (Array.isArray(res)) {
    const sorted = [...res].sort((a, b) => b.version - a.version);
    return { current: sorted[0] ?? null, versions: sorted };
  }
  const versions = res.versions ?? (res.current ? [res.current] : []);
  return {
    current: res.current ?? versions[0] ?? null,
    versions,
    model: res.model,
  };
}

export async function saveTechSpec(
  modelId: string,
  payload: SaveTechSpecPayload,
  companyId?: string,
): Promise<ShoeTechSpec> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeTechSpec>(`/companies/${cid}/fabrica/modelos/${modelId}/ficha`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// 1.2 BOM POR GRADE & INSUMOS
// ============================================================================

export async function listBoms(
  params?: { modelId?: string; status?: string },
  companyId?: string,
): Promise<ShoeBom[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeBom[] | { items?: ShoeBom[]; data?: ShoeBom[]; boms?: ShoeBom[] }>(
    `/companies/${cid}/fabrica/bom${buildQuery(params)}`,
  );
  return unwrapList(res);
}

export async function createBom(
  payload: CreateOrUpdateBomPayload,
  companyId?: string,
): Promise<ShoeBom> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeBom>(`/companies/${cid}/fabrica/bom`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getBom(id: string, companyId?: string): Promise<ShoeBom> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeBom>(`/companies/${cid}/fabrica/bom/${id}`);
}

export async function updateBom(
  id: string,
  payload: Partial<CreateOrUpdateBomPayload>,
  companyId?: string,
): Promise<ShoeBom> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeBom>(`/companies/${cid}/fabrica/bom/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function calculateBom(
  id: string,
  payload: { qtdPorNumeracaoJson: Record<string, number> },
  companyId?: string,
): Promise<BomCalculationResult> {
  const cid = requireCompanyId(companyId);
  return apiFetch<BomCalculationResult>(`/companies/${cid}/fabrica/bom/${id}/calcular`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listMaterialStocks(
  params?: { categoria?: string; search?: string },
  companyId?: string,
): Promise<ShoeMaterialStock[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeMaterialStock[] | { items?: ShoeMaterialStock[]; data?: ShoeMaterialStock[]; stocks?: ShoeMaterialStock[] }
  >(`/companies/${cid}/fabrica/insumos/estoque${buildQuery(params)}`);
  return unwrapList(res);
}

export async function saveMaterialStock(
  payload: {
    id?: string;
    materialName: string;
    categoria: string;
    tamanho?: number | null;
    unidade?: string;
    saldo: number;
  },
  companyId?: string,
): Promise<ShoeMaterialStock> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeMaterialStock>(`/companies/${cid}/fabrica/insumos/estoque`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// 1.3 PCP & ORDENS / TALÕES
// ============================================================================

export async function getPcpOverview(
  params?: { cicloPbc?: string; statusPcp?: string },
  companyId?: string,
): Promise<PcpOverviewResponse> {
  const cid = requireCompanyId(companyId);
  return apiFetch<PcpOverviewResponse>(`/companies/${cid}/fabrica/pcp${buildQuery(params)}`);
}

export async function listProductionOrders(
  params?: { statusPcp?: string; modelId?: string; search?: string },
  companyId?: string,
): Promise<ShoeProductionOrder[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeProductionOrder[] | { items?: ShoeProductionOrder[]; data?: ShoeProductionOrder[]; orders?: ShoeProductionOrder[] }
  >(`/companies/${cid}/fabrica/ordens${buildQuery(params)}`);
  return unwrapList(res);
}

export async function createProductionOrder(
  payload: CreateProductionOrderPayload,
  companyId?: string,
): Promise<ShoeProductionOrder> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeProductionOrder>(`/companies/${cid}/fabrica/ordens`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getProductionOrder(
  id: string,
  companyId?: string,
): Promise<ShoeProductionOrder> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeProductionOrder>(`/companies/${cid}/fabrica/ordens/${id}`);
}

export async function confirmOrderSequence(
  id: string,
  payload?: { gargaloSugerido?: string; cicloPbc?: string },
  companyId?: string,
): Promise<ShoeProductionOrder> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeProductionOrder>(`/companies/${cid}/fabrica/ordens/${id}/confirmar-sequencia`, {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}

export async function releaseCutting(
  id: string,
  companyId?: string,
): Promise<ReleaseCuttingResponse> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ReleaseCuttingResponse>(`/companies/${cid}/fabrica/ordens/${id}/liberar-corte`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// ============================================================================
// 1.4 BANCAS & REMESSAS
// ============================================================================

export async function listWorkshops(
  params?: { active?: boolean; search?: string },
  companyId?: string,
): Promise<ShoeWorkshop[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeWorkshop[] | { items?: ShoeWorkshop[]; data?: ShoeWorkshop[]; workshops?: ShoeWorkshop[] }
  >(`/companies/${cid}/fabrica/bancas${buildQuery(params)}`);
  return unwrapList(res);
}

export async function createWorkshop(
  payload: CreateWorkshopPayload,
  companyId?: string,
): Promise<ShoeWorkshop> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshop>(`/companies/${cid}/fabrica/bancas`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateWorkshop(
  id: string,
  payload: Partial<CreateWorkshopPayload>,
  companyId?: string,
): Promise<ShoeWorkshop> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshop>(`/companies/${cid}/fabrica/bancas/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function getWorkshopBalances(companyId?: string): Promise<WorkshopBalanceRow[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    WorkshopBalanceRow[] | { items?: WorkshopBalanceRow[]; data?: WorkshopBalanceRow[]; balances?: WorkshopBalanceRow[] }
  >(`/companies/${cid}/fabrica/banca/saldo`);
  return unwrapList(res);
}

export async function listDispatches(
  params?: { bancaId?: string; talaoId?: string; status?: string },
  companyId?: string,
): Promise<ShoeWorkshopDispatch[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeWorkshopDispatch[] | { items?: ShoeWorkshopDispatch[]; data?: ShoeWorkshopDispatch[]; dispatches?: ShoeWorkshopDispatch[] }
  >(`/companies/${cid}/fabrica/banca/remessas${buildQuery(params)}`);
  return unwrapList(res);
}

export async function getDispatch(id: string, companyId?: string): Promise<ShoeWorkshopDispatch> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshopDispatch>(`/companies/${cid}/fabrica/banca/remessas/${id}`);
}

export async function createDispatch(
  payload: CreateDispatchPayload,
  companyId?: string,
): Promise<ShoeWorkshopDispatch> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshopDispatch>(`/companies/${cid}/fabrica/banca/remessas`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getDispatchReceiptHtml(id: string, companyId?: string): Promise<string> {
  const cid = requireCompanyId(companyId);
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  headers.set("x-company-id", cid);

  const response = await fetch(`${API_URL}/companies/${cid}/fabrica/banca/remessas/${id}/comprovante`, {
    method: "GET",
    headers,
    cache: "no-store",
  });
  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new Error(errPayload.message || "Não foi possível gerar o comprovante da remessa.");
  }
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await response.json();
    return typeof data.html === "string" ? data.html : JSON.stringify(data);
  }
  return response.text();
}

export async function confirmDispatchReceipt(
  id: string,
  payload?: { ocorrenciaRecebimento?: string | null },
  companyId?: string,
): Promise<ShoeWorkshopDispatch> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshopDispatch>(
    `/companies/${cid}/fabrica/banca/remessas/${id}/confirmar-recebimento`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export async function registerDispatchReturn(
  id: string,
  payload: {
    paresRetornadosJson: Record<string, number>;
    aprovados: number;
    retrabalho: number;
    reprovados: number;
    perda: number;
    motivosDefeitoJson?: Array<{ motivo: string; quantidade: number }>;
    qcConcluido?: boolean;
  },
  companyId?: string,
): Promise<ShoeWorkshopDispatch> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshopDispatch>(
    `/companies/${cid}/fabrica/banca/remessas/${id}/retorno`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function approveDispatchRework(
  id: string,
  payload: { quantidadeAprovada: number; observacao?: string },
  companyId?: string,
): Promise<ShoeWorkshopDispatch> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeWorkshopDispatch>(
    `/companies/${cid}/fabrica/banca/remessas/${id}/aprovar-retrabalho`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function generateDispatchPayment(
  id: string,
  payload?: { dataVencimento?: string; observacao?: string },
  companyId?: string,
): Promise<{ dispatch: ShoeWorkshopDispatch; payableId: string; valorAPagar: number }> {
  const cid = requireCompanyId(companyId);
  return apiFetch<{ dispatch: ShoeWorkshopDispatch; payableId: string; valorAPagar: number }>(
    `/companies/${cid}/fabrica/banca/remessas/${id}/gerar-pagamento`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

// ============================================================================
// 1.5 APONTAMENTO POR ETAPA
// ============================================================================

export async function listStageLogs(
  params?: { talaoId?: string; etapa?: string; limit?: number },
  companyId?: string,
): Promise<ShoeStageLog[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeStageLog[] | { items?: ShoeStageLog[]; data?: ShoeStageLog[]; logs?: ShoeStageLog[] }
  >(`/companies/${cid}/fabrica/apontamento${buildQuery(params)}`);
  return unwrapList(res);
}

export async function createStageLog(
  payload: CreateStageLogPayload,
  companyId?: string,
): Promise<ShoeStageLog> {
  const cid = requireCompanyId(companyId);
  return apiFetch<ShoeStageLog>(`/companies/${cid}/fabrica/apontamento`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// HELPERS — UNWRAP GENÉRICO (FASE 2: DIRETO OU ENVELOPADO EM .data)
// ============================================================================

function unwrapObject<T>(res: T | { data: T }): T {
  if (
    res &&
    typeof res === "object" &&
    !Array.isArray(res) &&
    "data" in res &&
    (res as { data?: T }).data !== undefined &&
    typeof (res as { data?: T }).data === "object" &&
    !Array.isArray((res as { data?: T }).data)
  ) {
    return (res as { data: T }).data;
  }
  return res as T;
}

// ============================================================================
// TYPES — 2.1 QUALIDADE (AQL ISO 2859-1 + GATES IQC/IPC/PSI + LAB TESTS)
// ============================================================================

export type QualityGate = "IQC" | "IPC" | "PSI" | string;
export type QualityDecision =
  | "APROVADO"
  | "RETRABALHO"
  | "SEGUNDA_LINHA"
  | "REPROVADO"
  | "SUCATA"
  | string;
export type DefectSeverity = "CRITICO" | "MAIOR" | "MENOR" | string;
export type LabTestType =
  | "PEEL"
  | "FLEXAO"
  | "ABRASAO"
  | "HIDROLISE"
  | "COSTURA"
  | "ILHOS"
  | string;

export interface ShoeQualityDefect {
  id?: string;
  inspectionId?: string;
  parSkuId?: string | null;
  tipoDefeito: string;
  gravidade: DefectSeverity;
  fotoUrl?: string | null;
  descricao?: string | null;
  etapaOndeEncontrado?: string | null;
  createdAt?: string;
}

export interface ShoeLabTest {
  id?: string;
  inspectionId?: string;
  teste: LabTestType;
  subtipo?: string | null;
  resultadoValor: number | string;
  unidade: string;
  limiteMin?: number | string | null;
  limiteMax?: number | string | null;
  aprovado?: boolean;
  observacao?: string | null;
  createdAt?: string;
}

export interface ShoeQualityInspection {
  id: string;
  companyId: string;
  productionOrderId: string;
  gate: QualityGate;
  loteTamanho: number;
  amostraTamanho: number;
  aqlNivel: number | string;
  defeitosCriticos: number;
  defeitosMaiores: number;
  defeitosMenores: number;
  decisao: QualityDecision;
  motivo?: string | null;
  laudoUrl?: string | null;
  laudoTexto?: string | null;
  laudoGeradoEm?: string | null;
  inspectorId: string;
  inspectorNome?: string | null;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
  productionOrder?: ShoeProductionOrder;
  talao?: ShoeProductionOrder;
  defeitos?: ShoeQualityDefect[];
  defects?: ShoeQualityDefect[];
  labTests?: ShoeLabTest[];
}

export interface QualityInspectionListResponse {
  items: ShoeQualityInspection[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Iso2859Row {
  faixaMin: number;
  faixaMax: number | null;
  codigo?: string;
  amostra: number;
  ac?: number;
  re?: number;
  acAql25?: number;
  reAql25?: number;
  label?: string;
}

export interface QualitySuggestionResponse {
  talao: ShoeProductionOrder;
  loteTamanho: number;
  proximoGate: QualityGate;
  amostraSugerida: number;
  tabelaIso?: Iso2859Row[];
  gatesRealizados: QualityGate[];
}

export interface QualityInspectionDetailResponse {
  inspection: ShoeQualityInspection;
  defeitos: ShoeQualityDefect[];
  labTests: ShoeLabTest[];
  talao?: ShoeProductionOrder | null;
  model?: ShoeModel | null;
  historicoTalao?: ShoeQualityInspection[];
}

export interface CreateQualityInspectionPayload {
  productionOrderId: string;
  gate: QualityGate;
  loteTamanho: number;
  amostraTamanho: number;
  aqlNivel: number;
  decisao: QualityDecision;
  motivo?: string | null;
  inspectorId: string;
  inspectorNome?: string | null;
  idempotencyKey: string;
  defeitos?: Array<{
    parSkuId?: string | null;
    tipoDefeito: string;
    gravidade: DefectSeverity;
    fotoUrl?: string | null;
    descricao?: string | null;
    etapaOndeEncontrado?: string | null;
  }>;
  labTests?: Array<{
    teste: LabTestType;
    subtipo?: string | null;
    resultadoValor: number;
    unidade: string;
    observacao?: string | null;
  }>;
}

export interface CreateLabTestPayload {
  teste: LabTestType;
  subtipo?: string | null;
  resultadoValor: number;
  unidade: string;
  observacao?: string | null;
}

// ============================================================================
// TYPES — 2.2 CUSTEIO REAL POR PAR
// ============================================================================

export type CostingComponent =
  | "MATERIAL"
  | "MO"
  | "BANCA"
  | "PERDA"
  | "OVERHEAD"
  | "TOOLING"
  | string;

export interface ShoeCostingItem {
  id: string;
  costingId: string;
  componente: CostingComponent;
  descricao: string;
  qtd: number | string;
  precoUnit: number | string;
  total: number | string;
  createdAt?: string;
}

export interface ShoeCosting {
  id: string;
  companyId: string;
  productionOrderId: string;
  custoTeoricoPar: number | string;
  custoRealPar: number | string;
  custoMaterialReal: number | string;
  custoMaoObra: number | string;
  custoBanca: number | string;
  custoPerdaCorte: number | string;
  custoOverhead: number | string;
  custoTooling: number | string;
  desvioPar: number | string;
  desvioPct: number | string;
  alertaEstouro: boolean;
  motivoEstouro?: string | null;
  estimado?: boolean;
  margemAlertaPct?: number | string;
  overheadPct?: number | string;
  toolingTotal?: number | string;
  custoHoraEtapasJson?: Record<string, number> | null;
  alertasJson?: unknown;
  createdAt?: string;
  updatedAt?: string;
  productionOrder?: ShoeProductionOrder;
  talao?: ShoeProductionOrder;
  model?: ShoeModel;
  items?: ShoeCostingItem[];
}

export interface CostingListResponse {
  items: ShoeCosting[];
  total: number;
}

export interface CostingReferenceBand {
  componente?: string;
  label?: string;
  minPct: number;
  maxPct: number;
  atualPct?: number;
  foraDaFaixa?: boolean;
}

export interface CostingDetailResponse {
  costing: ShoeCosting;
  items: ShoeCostingItem[];
  talao?: ShoeProductionOrder | null;
  model?: ShoeModel | null;
  referencias?: Record<string, CostingReferenceBand> | CostingReferenceBand[] | null;
  alertas?: Array<string | { componente?: string; mensagem?: string; message?: string; nivel?: string }>;
  dreLink?: string;
}

export interface ModelCostingComparisonResponse {
  model: ShoeModel;
  lotes: Array<{
    talaoId?: string;
    productionOrderId?: string;
    talaoNumero?: string;
    qtdTotalPares?: number;
    custoTeoricoPar: number | string;
    custoRealPar: number | string;
    desvioPar?: number | string;
    desvioPct?: number | string;
    alertaEstouro?: boolean;
    motivoEstouro?: string | null;
    updatedAt?: string;
    createdAt?: string;
    talao?: ShoeProductionOrder;
  }>;
  mediaRealPar: number;
  mediaTeoricoPar: number;
}

export interface RecalculateCostingPayload {
  overheadPct?: number;
  toolingTotal?: number;
  margemAlertaPct?: number;
  motivoEstouro?: string | null;
  custoHoraEtapasJson?: Record<string, number>;
  exigirMotivo?: boolean;
}

// ============================================================================
// TYPES — 2.3 ESTOQUE POR PAR
// ============================================================================

export type ShoeStockMoveType =
  | "ENTRADA"
  | "RESERVA"
  | "LIBERACAO"
  | "SAIDA"
  | "AJUSTE"
  | string;

export interface ShoeStockMove {
  id: string;
  companyId: string;
  skuId: string;
  tipo: ShoeStockMoveType;
  qtdPares: number;
  talaoId?: string | null;
  pedidoId?: string | null;
  motivo?: string | null;
  operadorId: string;
  idempotencyKey?: string | null;
  createdAt: string;
}

export interface ShoeStockItem extends ShoeModelSku {
  disponivel?: number;
  model?: ShoeModel;
  nomeModelo?: string;
  corNome?: string;
  gradeFurada?: boolean;
}

export interface ShoeStockListResponse {
  items: ShoeStockItem[];
  total: number;
  resumo?: {
    totalSkus?: number;
    totalPares?: number;
    totalReservado?: number;
    totalDisponivel?: number;
    skusZerados?: number;
  };
}

export interface ShoeStockSkuDetailResponse {
  sku: ShoeStockItem;
  model?: ShoeModel | null;
  saldoPares: number;
  reservado: number;
  disponivel: number;
  moves: ShoeStockMove[];
}

export interface GradeFuradaModelo {
  modelId: string;
  nomeModelo: string;
  corNome: string;
  buracos: number[];
  exigeAprovacao?: boolean;
}

export interface GradeFuradaResponse {
  alerta: boolean;
  modelos: GradeFuradaModelo[];
}

export interface StockMovePayload {
  skuId?: string;
  talaoId?: string;
  qtdPares?: number;
  pedidoId?: string | null;
  motivo?: string | null;
  operadorId: string;
  codigoBarras?: string | null;
  exigirBipagem?: boolean;
  idempotencyKey?: string;
}

// ============================================================================
// 2.1 QUALIDADE (AQL + GATES + LAB TESTS)
// ============================================================================

export async function listQualityInspections(
  params?: {
    talaoId?: string;
    gate?: string;
    decisao?: string;
    page?: number;
    pageSize?: number;
  },
  companyId?: string,
): Promise<QualityInspectionListResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    | QualityInspectionListResponse
    | { data: QualityInspectionListResponse }
    | ShoeQualityInspection[]
  >(`/companies/${cid}/fabrica/qualidade${buildQuery(params)}`);
  if (Array.isArray(raw)) {
    return { items: raw, total: raw.length, page: 1, pageSize: raw.length || 20 };
  }
  const unwrapped = unwrapObject(raw);
  const items = Array.isArray(unwrapped?.items) ? unwrapped.items : [];
  return {
    items,
    total: typeof unwrapped?.total === "number" ? unwrapped.total : items.length,
    page: typeof unwrapped?.page === "number" ? unwrapped.page : (params?.page ?? 1),
    pageSize: typeof unwrapped?.pageSize === "number" ? unwrapped.pageSize : (params?.pageSize ?? 20),
  };
}

export async function getQualitySuggestion(
  talaoId: string,
  companyId?: string,
): Promise<QualitySuggestionResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<QualitySuggestionResponse | { data: QualitySuggestionResponse }>(
    `/companies/${cid}/fabrica/qualidade/sugestao/${talaoId}`,
  );
  return unwrapObject(raw);
}

export async function getQualityInspection(
  id: string,
  companyId?: string,
): Promise<QualityInspectionDetailResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    QualityInspectionDetailResponse | { data: QualityInspectionDetailResponse }
  >(`/companies/${cid}/fabrica/qualidade/${id}`);
  const unwrapped = unwrapObject(raw);
  return {
    ...unwrapped,
    defeitos: unwrapped.defeitos ?? unwrapped.inspection?.defeitos ?? unwrapped.inspection?.defects ?? [],
    labTests: unwrapped.labTests ?? unwrapped.inspection?.labTests ?? [],
    historicoTalao: unwrapped.historicoTalao ?? [],
  };
}

export async function createQualityInspection(
  payload: CreateQualityInspectionPayload,
  companyId?: string,
): Promise<ShoeQualityInspection> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    ShoeQualityInspection | { data: ShoeQualityInspection } | { inspection: ShoeQualityInspection }
  >(`/companies/${cid}/fabrica/qualidade`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const unwrapped = unwrapObject(raw);
  if (unwrapped && typeof unwrapped === "object" && "inspection" in unwrapped && unwrapped.inspection) {
    return unwrapped.inspection;
  }
  return unwrapped as ShoeQualityInspection;
}

export async function addQualityLabTest(
  inspectionId: string,
  payload: CreateLabTestPayload,
  companyId?: string,
): Promise<ShoeLabTest> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<ShoeLabTest | { data: ShoeLabTest } | { labTest: ShoeLabTest }>(
    `/companies/${cid}/fabrica/qualidade/${inspectionId}/lab`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  const unwrapped = unwrapObject(raw);
  if (unwrapped && typeof unwrapped === "object" && "labTest" in unwrapped && unwrapped.labTest) {
    return unwrapped.labTest;
  }
  return unwrapped as ShoeLabTest;
}

export async function approveQualityInspection(
  inspectionId: string,
  companyId?: string,
): Promise<ShoeQualityInspection> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    ShoeQualityInspection | { data: ShoeQualityInspection } | { inspection: ShoeQualityInspection }
  >(`/companies/${cid}/fabrica/qualidade/${inspectionId}/aprovar`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const unwrapped = unwrapObject(raw);
  if (unwrapped && typeof unwrapped === "object" && "inspection" in unwrapped && unwrapped.inspection) {
    return unwrapped.inspection;
  }
  return unwrapped as ShoeQualityInspection;
}

export async function generateQualityReport(
  inspectionId: string,
  companyId?: string,
): Promise<{ html?: string; texto?: string; laudoUrl?: string; inspection?: ShoeQualityInspection }> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    | { html?: string; texto?: string; laudoUrl?: string; inspection?: ShoeQualityInspection }
    | { data: { html?: string; texto?: string; laudoUrl?: string; inspection?: ShoeQualityInspection } }
  >(`/companies/${cid}/fabrica/qualidade/${inspectionId}/laudo`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  return unwrapObject(raw);
}

export async function getQualityReportHtml(
  inspectionId: string,
  companyId?: string,
): Promise<string> {
  const cid = requireCompanyId(companyId);
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  headers.set("x-company-id", cid);

  const response = await fetch(`${API_URL}/companies/${cid}/fabrica/qualidade/${inspectionId}/laudo`, {
    method: "GET",
    headers,
    cache: "no-store",
  });
  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new Error(errPayload.message || "Não foi possível carregar o laudo de qualidade.");
  }
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await response.json();
    const inner = data?.data ?? data;
    return typeof inner?.html === "string"
      ? inner.html
      : typeof inner?.laudoTexto === "string"
        ? inner.laudoTexto
        : JSON.stringify(inner);
  }
  return response.text();
}

// ============================================================================
// 2.2 CUSTEIO REAL POR PAR
// ============================================================================

export async function listCostings(
  params?: { talaoId?: string; modeloId?: string },
  companyId?: string,
): Promise<CostingListResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<CostingListResponse | { data: CostingListResponse } | ShoeCosting[]>(
    `/companies/${cid}/fabrica/custeio${buildQuery(params)}`,
  );
  if (Array.isArray(raw)) {
    return { items: raw, total: raw.length };
  }
  const unwrapped = unwrapObject(raw);
  const items = Array.isArray(unwrapped?.items) ? unwrapped.items : [];
  return {
    items,
    total: typeof unwrapped?.total === "number" ? unwrapped.total : items.length,
  };
}

export async function getCostingDetail(
  talaoId: string,
  companyId?: string,
): Promise<CostingDetailResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<CostingDetailResponse | { data: CostingDetailResponse }>(
    `/companies/${cid}/fabrica/custeio/${talaoId}`,
  );
  const unwrapped = unwrapObject(raw);
  return {
    ...unwrapped,
    items: unwrapped.items ?? unwrapped.costing?.items ?? [],
    alertas: unwrapped.alertas ?? [],
    dreLink: unwrapped.dreLink || "/financeiro/dre",
  };
}

export async function getModelCostingComparison(
  modeloId: string,
  companyId?: string,
): Promise<ModelCostingComparisonResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    ModelCostingComparisonResponse | { data: ModelCostingComparisonResponse }
  >(`/companies/${cid}/fabrica/custeio/modelo/${modeloId}`);
  const unwrapped = unwrapObject(raw);
  return {
    ...unwrapped,
    lotes: Array.isArray(unwrapped.lotes) ? unwrapped.lotes : [],
    mediaRealPar: Number(unwrapped.mediaRealPar ?? 0),
    mediaTeoricoPar: Number(unwrapped.mediaTeoricoPar ?? 0),
  };
}

export async function recalculateCosting(
  talaoId: string,
  payload: RecalculateCostingPayload,
  companyId?: string,
): Promise<CostingDetailResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<CostingDetailResponse | { data: CostingDetailResponse }>(
    `/companies/${cid}/fabrica/custeio/recalcular/${talaoId}`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return unwrapObject(raw);
}

export async function updateCostingOverrunReason(
  talaoId: string,
  motivoEstouro: string,
  companyId?: string,
): Promise<ShoeCosting> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    ShoeCosting | { data: ShoeCosting } | { costing: ShoeCosting }
  >(`/companies/${cid}/fabrica/custeio/${talaoId}/motivo`, {
    method: "PATCH",
    body: JSON.stringify({ motivoEstouro }),
  });
  const unwrapped = unwrapObject(raw);
  if (unwrapped && typeof unwrapped === "object" && "costing" in unwrapped && unwrapped.costing) {
    return unwrapped.costing;
  }
  return unwrapped as ShoeCosting;
}

// ============================================================================
// 2.3 ESTOQUE POR PAR
// ============================================================================

export async function listShoeStock(
  params?: { modeloId?: string; cor?: string; numeracao?: number | string },
  companyId?: string,
): Promise<ShoeStockListResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    ShoeStockListResponse | { data: ShoeStockListResponse } | ShoeStockItem[]
  >(`/companies/${cid}/fabrica/estoque${buildQuery(params)}`);
  if (Array.isArray(raw)) {
    return { items: raw, total: raw.length };
  }
  const unwrapped = unwrapObject(raw);
  const items = Array.isArray(unwrapped?.items) ? unwrapped.items : [];
  return {
    items,
    total: typeof unwrapped?.total === "number" ? unwrapped.total : items.length,
    resumo: unwrapped?.resumo,
  };
}

export async function getShoeStockSku(
  skuId: string,
  companyId?: string,
): Promise<ShoeStockSkuDetailResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<ShoeStockSkuDetailResponse | { data: ShoeStockSkuDetailResponse }>(
    `/companies/${cid}/fabrica/estoque/${skuId}`,
  );
  const unwrapped = unwrapObject(raw);
  return {
    ...unwrapped,
    moves: Array.isArray(unwrapped.moves) ? unwrapped.moves : [],
  };
}

export async function registerStockEntry(
  payload: StockMovePayload,
  companyId?: string,
): Promise<unknown> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<unknown>(`/companies/${cid}/fabrica/estoque/entrada`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return unwrapObject(raw);
}

export async function reserveShoeStock(
  payload: StockMovePayload,
  companyId?: string,
): Promise<unknown> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<unknown>(`/companies/${cid}/fabrica/estoque/reservar`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return unwrapObject(raw);
}

export async function releaseShoeStock(
  payload: StockMovePayload,
  companyId?: string,
): Promise<unknown> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<unknown>(`/companies/${cid}/fabrica/estoque/liberar`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return unwrapObject(raw);
}

export async function registerStockExit(
  payload: StockMovePayload,
  companyId?: string,
): Promise<unknown> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<unknown>(`/companies/${cid}/fabrica/estoque/saida`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return unwrapObject(raw);
}

export async function getGradeFuradaAlerts(
  params?: { modeloId?: string },
  companyId?: string,
): Promise<GradeFuradaResponse> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<GradeFuradaResponse | { data: GradeFuradaResponse }>(
    `/companies/${cid}/fabrica/estoque/alertas/grade-furada${buildQuery(params)}`,
  );
  const unwrapped = unwrapObject(raw);
  return {
    alerta: Boolean(unwrapped?.alerta),
    modelos: Array.isArray(unwrapped?.modelos) ? unwrapped.modelos : [],
  };
}

export async function scanShoeBarcode(
  codigoBarras: string,
  companyId?: string,
): Promise<ShoeStockSkuDetailResponse | { sku: ShoeStockItem; model?: ShoeModel | null }> {
  const cid = requireCompanyId(companyId);
  const raw = await apiFetch<
    | ShoeStockSkuDetailResponse
    | { data: ShoeStockSkuDetailResponse }
    | { sku: ShoeStockItem; model?: ShoeModel | null }
  >(`/companies/${cid}/fabrica/estoque/bipar`, {
    method: "POST",
    body: JSON.stringify({ codigoBarras }),
  });
  return unwrapObject(raw);
}
