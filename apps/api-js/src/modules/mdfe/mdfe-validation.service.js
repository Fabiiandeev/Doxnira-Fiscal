import { prisma } from '../../config/prisma.js';

const CPF_REGEX = /^\d{11}$/;
const RNTRC_REGEX = /^\d{6,20}$/;

/**
 * Valida CPF brasileiro (11 dígitos numéricos).
 * @param {string} cpf
 * @returns {boolean}
 */
function isValidCpf(cpf) {
  if (!cpf || !CPF_REGEX.test(String(cpf))) return false;
  const digitos = String(cpf).split('').map(Number);
  if (new Set(digitos).size === 1) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += digitos[i] * (10 - i);
  let resto = soma % 11;
  const dv1 = resto < 2 ? 0 : 11 - resto;
  if (dv1 !== digitos[9]) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += digitos[i] * (11 - i);
  resto = soma % 11;
  const dv2 = resto < 2 ? 0 : 11 - resto;
  return dv2 === digitos[10];
}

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
      fiscalDocumentLinks: true,
      insurances: true
    }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  const issues = [];

  // 1. Exigir ao menos 1 documento fiscal vinculado
  const fiscalDocs = draft.fiscalDocumentLinks || [];
  if (fiscalDocs.length === 0) {
    issues.push({
      code: 'MDFE_NO_FISCAL_DOCUMENTS',
      title: 'Nenhum documento fiscal vinculado',
      message: 'O MDF-e deve conter ao menos 1 documento fiscal (NF-e ou CT-e) vinculado.',
      severity: 'blocking',
      field: 'fiscalDocumentLinks',
      canAutoFix: false,
      suggestedAction: 'Vincule ao menos uma NF-e ou CT-e ao rascunho.'
    });
  }

  // 2. Coerência de UFs: loadingState e primeira cidade de descarregamento
  const firstRouteState = (draft.routeStates || [])[0];
  const firstUnloadingCity = (draft.unloadingCities || [])[0];
  if (draft.loadingState && firstRouteState && draft.loadingState !== firstRouteState.stateCode) {
    issues.push({
      code: 'MDFE_LOADING_STATE_MISMATCH',
      title: 'UF de carregamento diverge do percurso',
      message: `A UF de carregamento (${draft.loadingState}) não confere com a primeira UF do percurso (${firstRouteState.stateCode}).`,
      severity: 'blocking',
      field: 'loadingState',
      canAutoFix: false,
      suggestedAction: 'Alinhe a UF de carregamento com a primeira UF do percurso.'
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

  // 3. Ordenação geográfica/lexicográfica do percurso (sequence)
  const routeStates = draft.routeStates || [];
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
  const hasTractionVehicle = vehicles.some((v) => v.plate && v.plate.trim().length > 0);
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
  if (vehicles.length > 0 && vehicles.some((v) => v.rntrc && !RNTRC_REGEX.test(String(v.rntrc)))) {
    issues.push({
      code: 'MDFE_INVALID_RNTRC',
      title: 'RNTRC inválido',
      message: 'O RNTRC do veículo deve conter apenas dígitos numéricos.',
      severity: 'warning',
      field: 'vehicles.rntrc',
      canAutoFix: false,
      suggestedAction: 'Corrija o RNTRC do veículo.'
    });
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

  // 5. Cálculo de totais: peso bruto e valor total concatenando documentos vinculados
  let totalGrossWeight = 0;
  let totalDocumentValue = 0;
  for (const doc of fiscalDocs) {
    if (doc.grossWeight) totalGrossWeight += Number(doc.grossWeight);
    if (doc.documentValue) totalDocumentValue += Number(doc.documentValue);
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
