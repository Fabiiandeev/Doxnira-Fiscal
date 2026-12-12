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
