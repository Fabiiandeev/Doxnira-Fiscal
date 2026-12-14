import { prisma } from '../../config/prisma.js';
import {
  isValidCpf,
  isValidPlate,
  validateMdfeInfDoc,
  validateMdfeInsurance,
  validateMdfeRouteStates,
  validateMdfeTotals,
} from '../../services/mdfe-validation.service.js';

const RNTRC_REGEX = /^\d{8}$/;

/**
 * Engine de validação prévia (pre-flight check) do MDF-e.
 * Executa antes da autorização e grava o resultado em MdfeValidationRun e MdfeValidationIssue.
 *
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @returns {Promise<{run: import('@prisma/client').MdfeValidationRun, isValid: boolean, issues: import('@prisma/client').MdfeValidationIssue[]}>}
 */
export async function runPreflightValidation(companyId, mdfeDraftId) {
  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId },
    include: {
      routeStates: { orderBy: { sequence: 'asc' } },
      unloadingCities: { orderBy: { sequence: 'asc' } },
      vehicles: true,
      drivers: true,
      fiscalDocuments: true,
      insurances: { include: { endorsements: true } }
    }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  const issues = [];

  // 1. Exigir ao menos 1 documento fiscal vinculado e validar chaves 44 dígitos + duplicidade (cStat 665)
  const fiscalDocs = draft.fiscalDocuments || [];
  if (fiscalDocs.length === 0) {
    issues.push({
      code: 'MDFE_NO_FISCAL_DOCUMENTS',
      title: 'Nenhum documento fiscal vinculado',
      message: 'O MDF-e deve conter ao menos 1 documento fiscal (NF-e ou CT-e) vinculado.',
      severity: 'blocking',
      field: 'fiscalDocuments',
      canAutoFix: false,
      suggestedAction: 'Vincule ao menos uma NF-e ou CT-e ao rascunho.'
    });
  } else {
    const infDocCheck = validateMdfeInfDoc(fiscalDocs);
    for (const err of infDocCheck.errors) {
      issues.push({
        code: err.code,
        title: 'Documento fiscal vinculado inválido',
        message: err.message,
        severity: 'blocking',
        field: err.field,
        canAutoFix: err.cStat === '665',
        suggestedAction: 'Corrija ou remova a chave de acesso inválida/duplicada.'
      });
    }
  }

  // 2. Coerência de UFs e Percurso (delegando para validateMdfeRouteStates — grafo de fronteiras cStat 662 + IBGE cStat 612)
  const routeStates = draft.routeStates || [];
  const firstUnloadingCity = (draft.unloadingCities || [])[0];
  const routeCheck = validateMdfeRouteStates(
    routeStates,
    draft.loadingState,
    draft.unloadingState,
    {
      loadingCityCode: draft.loadingCityCode,
      unloadingCityCode: firstUnloadingCity?.cityCode,
    }
  );
  for (const err of routeCheck.errors) {
    issues.push({
      code: err.code,
      title: 'Inconsistência na rota ou percurso',
      message: err.message,
      severity: 'blocking',
      field: err.field,
      canAutoFix: false,
      suggestedAction: 'Ajuste UF de carregamento, descarregamento, código IBGE ou UFs de percurso.'
    });
  }

  if (draft.unloadingState && firstUnloadingCity && draft.unloadingState !== firstUnloadingCity.stateCode) {
    issues.push({
      code: 'MDFE_UNLOADING_STATE_MISMATCH',
      title: 'UF de descarregamento diverge da primeira cidade',
      message: `A UF de descarregamento (${draft.unloadingState}) não confere com a primeira cidade de descarregamento (${firstUnloadingCity.stateCode}).`,
      severity: 'blocking',
      field: 'unloadingState',
      canAutoFix: false,
      suggestedAction: 'Alinhe a UF de descarregamento com a primeira cidade de descarregamento.'
    });
  }

  // 3. Ordenação de sequência do percurso
  for (let i = 1; i < routeStates.length; i++) {
    if (routeStates[i].sequence <= routeStates[i - 1].sequence) {
      issues.push({
        code: 'MDFE_ROUTE_STATE_SEQUENCE',
        title: 'Sequência de percurso inválida',
        message: 'Os estados do percurso devem estar ordenados por sequência crescente.',
        severity: 'blocking',
        field: 'routeStates',
        canAutoFix: false,
        suggestedAction: 'Reordene os estados do percurso com sequência crescente.'
      });
      break;
    }
  }

  // 4. Veículos & Condutores
  const vehicles = draft.vehicles || [];
  const drivers = draft.drivers || [];
  const hasTractionVehicle = vehicles.some((v) => v.plate && v.plate.trim().length > 0 && (v.vehicleRole || 'TRACAO') === 'TRACAO');
  if (!hasTractionVehicle) {
    issues.push({
      code: 'MDFE_NO_VEHICLE',
      title: 'Nenhum veículo de tração informado',
      message: 'O MDF-e deve conter ao menos 1 veículo de tração.',
      severity: 'blocking',
      field: 'vehicles',
      canAutoFix: false,
      suggestedAction: 'Cadastre ao menos um veículo de tração.'
    });
  }
  const trailers = vehicles.filter((v) => String(v.vehicleRole || '').toUpperCase() === 'REBOQUE');
  if (trailers.length > 3) {
    issues.push({
      code: 'MDFE_RODO_MAX_TRAILERS',
      title: 'Limite de reboques excedido',
      message: `Máximo de 3 reboques permitido no modal rodoviário (informado: ${trailers.length}).`,
      severity: 'blocking',
      field: 'vehicles',
      canAutoFix: false,
      suggestedAction: 'Remova reboques excedentes (máximo 3).'
    });
  }
  for (const v of vehicles) {
    if (v.plate && !isValidPlate(v.plate)) {
      issues.push({
        code: 'MDFE_VEHICLE_PLATE_INVALID',
        title: 'Placa de veículo inválida',
        message: `Placa "${v.plate}" inválida. Utilize padrão antigo (AAA0000) ou Mercosul (AAA0A00).`,
        severity: 'blocking',
        field: 'vehicles.plate',
        canAutoFix: false,
        suggestedAction: 'Corrija a placa do veículo.'
      });
    }
    if (v.rntrc && !RNTRC_REGEX.test(String(v.rntrc).replace(/\D/g, ''))) {
      issues.push({
        code: 'MDFE_INVALID_RNTRC',
        title: 'RNTRC inválido',
        message: 'O RNTRC do veículo deve conter exatamente 8 dígitos numéricos.',
        severity: 'blocking',
        field: 'vehicles.rntrc',
        canAutoFix: false,
        suggestedAction: 'Informe o RNTRC com exatamente 8 dígitos.'
      });
    }
  }

  const activeDrivers = drivers.filter((d) => d.isActive !== false);
  if (activeDrivers.length === 0) {
    issues.push({
      code: 'MDFE_NO_ACTIVE_DRIVER',
      title: 'Nenhum condutor ativo',
      message: 'O MDF-e deve conter ao menos 1 condutor ativo.',
      severity: 'blocking',
      field: 'drivers',
      canAutoFix: false,
      suggestedAction: 'Cadastre ao menos um condutor ativo.'
    });
  } else {
    const invalidCpfDriver = activeDrivers.find((d) => !isValidCpf(d.cpf));
    if (invalidCpfDriver) {
      issues.push({
        code: 'MDFE_INVALID_DRIVER_CPF',
        title: 'CPF do condutor inválido',
        message: `O CPF do condutor "${invalidCpfDriver.name}" é inválido.`,
        severity: 'blocking',
        field: 'drivers.cpf',
        canAutoFix: false,
        suggestedAction: 'Corrija o CPF do condutor.'
      });
    }
  }

  // 5. Cálculo e validação de totais (cStat 686)
  let calcGrossWeight = 0;
  let calcDocumentValue = 0;
  for (const doc of fiscalDocs) {
    if (doc.grossWeight) calcGrossWeight += Number(doc.grossWeight);
    if (doc.documentValue) calcDocumentValue += Number(doc.documentValue);
  }
  const declaredValue = draft.totalCargoValue != null ? Number(draft.totalCargoValue) : calcDocumentValue;
  const declaredWeight = draft.totalGrossWeight != null ? Number(draft.totalGrossWeight) : calcGrossWeight;
  if (fiscalDocs.length > 0) {
    const totCheck = validateMdfeTotals(
      {
        vCarga: declaredValue,
        qCarga: declaredWeight,
        cUnid: draft.cargoUnit || '01',
      },
      fiscalDocs
    );
    for (const err of totCheck.errors) {
      issues.push({
        code: err.code,
        title: 'Totalizador de carga inválido',
        message: err.message,
        severity: 'blocking',
        field: err.field,
        canAutoFix: true,
        suggestedAction: 'Recalcule vCarga e qCarga a partir dos documentos vinculados.'
      });
    }
  }

  // 6. Validação de Seguro (<seg>): obrigatório quando houver CT-e ou tpEmit=1
  const insurances = draft.insurances || [];
  const hasCte = fiscalDocs.some((d) => String(d.documentType || '').toUpperCase() === 'CTE');
  const isTransportProvider = ['1', 'PRESTADOR', 'ETC'].includes(String(draft.issuerType || '').toUpperCase());
  if ((hasCte || isTransportProvider) && insurances.length === 0) {
    issues.push({
      code: 'MDFE_INSURANCE_REQUIRED',
      title: 'Seguro de carga obrigatório',
      message: 'O seguro de carga (<seg>) é obrigatório para prestador de serviço de transporte ou MDF-e com CT-e vinculado.',
      severity: 'blocking',
      field: 'insurances',
      canAutoFix: false,
      suggestedAction: 'Cadastre a seguradora, apólice e número de averbação.'
    });
  } else if (insurances.length > 0) {
    const segCheck = validateMdfeInsurance(insurances);
    for (const err of segCheck.errors) {
      issues.push({
        code: err.code,
        title: 'Dados de seguro inválidos',
        message: err.message,
        severity: 'blocking',
        field: err.field,
        canAutoFix: false,
        suggestedAction: 'Corrija os dados de seguradora, apólice e averbação.'
      });
    }
  }

  const blockingIssuesCount = issues.filter((i) => i.severity === 'blocking').length;
  const warningIssuesCount = issues.filter((i) => i.severity === 'warning').length;
  const isValid = blockingIssuesCount === 0;

  // Gravar o run de validação
  const run = await prisma.mdfeValidationRun.create({
    data: {
      companyId,
      mdfeDraftId,
      version: 1,
      status: isValid ? 'VALIDATED' : 'PENDING_VALIDATION',
      isValid,
      blockingIssuesCount,
      warningIssuesCount,
      calculationHash: null
    }
  });

  // Gravar os issues
  if (issues.length > 0) {
    await prisma.mdfeValidationIssue.createMany({
      data: issues.map((issue) => ({
        companyId,
        validationRunId: run.id,
        code: issue.code,
        title: issue.title,
        message: issue.message,
        severity: issue.severity,
        field: issue.field || null,
        impact: null,
        currentValue: null,
        expectedValue: null,
        correctionType: null,
        canAutoFix: issue.canAutoFix ?? false,
        suggestedAction: issue.suggestedAction || null,
        metadata: null
      }))
    });
  }

  return { run, isValid, issues };
}
