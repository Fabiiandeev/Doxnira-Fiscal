import { prisma } from '../../config/prisma.js';
import {
  isValidCpf,
  validateDfeAccessKey,
  validateIbgeCityForUf,
} from '../../services/mdfe-validation.service.js';

/**
 * Transições permitidas da máquina de estados do MDF-e.
 * DRAFT -> PENDING_VALIDATION -> VALIDATED -> READY_TO_TRANSMIT -> AUTHORIZED -> CLOSED / CANCELLED
 */
const ALLOWED_TRANSITIONS = {
  DRAFT: ['PENDING_VALIDATION'],
  PENDING_VALIDATION: ['VALIDATED'],
  VALIDATED: ['READY_TO_TRANSMIT'],
  READY_TO_TRANSMIT: ['AUTHORIZED'],
  AUTHORIZED: ['CLOSED', 'CANCELLED'],
  CLOSED: [],
  CANCELLED: []
};

/**
 * Grava um evento imutável no histórico do MDF-e.
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {string} userId
 * @param {object} params
 */
async function emitEvent(companyId, mdfeDraftId, userId, { type, title, description, previousStatus, newStatus, metadata, requestId }) {
  return prisma.mdfeEvent.create({
    data: {
      companyId,
      mdfeDraftId,
      type,
      title,
      description: description || null,
      previousStatus,
      newStatus,
      metadata: metadata || null,
      userId: userId || null,
      requestId: requestId || null
    }
  });
}

/**
 * Grava um log de auditoria imutável.
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {string} userId
 * @param {object} params
 */
async function emitAuditLog(companyId, mdfeDraftId, userId, { action, entityType, entityId, beforeData, afterData, requestId, ipAddress, userAgent }) {
  return prisma.mdfeAuditLog.create({
    data: {
      companyId,
      mdfeDraftId,
      action,
      entityType,
      entityId: entityId || null,
      beforeData: beforeData || null,
      afterData: afterData || null,
      userId: userId || null,
      requestId: requestId || null,
      ipAddress: ipAddress || null,
      userAgent: userAgent || null
    }
  });
}

/**
 * Valida se uma transição de status é permitida.
 * @param {string} currentStatus
 * @param {string} newStatus
 * @returns {boolean}
 */
function isAllowedTransition(currentStatus, newStatus) {
  return (ALLOWED_TRANSITIONS[currentStatus] || []).includes(newStatus);
}

/**
 * Transição de estado do MDF-e com persistência obrigatória de evento e log de auditoria.
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {string} newStatus
 * @param {object} context { userId, requestId, ipAddress, userAgent, metadata }
 * @returns {Promise<{ draft, event, auditLog }>}
 */
export async function transitionStatus(companyId, mdfeDraftId, newStatus, context = {}) {
  const { userId, requestId, ipAddress, userAgent, metadata } = context;

  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  const previousStatus = draft.status;

  if (previousStatus === newStatus) {
    throw new Error(`O MDF-e já está no status ${newStatus}`);
  }

  if (!isAllowedTransition(previousStatus, newStatus)) {
    throw new Error(`Transição não permitida: ${previousStatus} -> ${newStatus}`);
  }

  const updated = await prisma.mdfeDraft.update({
    where: { id: mdfeDraftId },
    data: { status: newStatus, updatedAt: new Date() }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'STATUS_TRANSITION',
    title: `Alteração de status: ${previousStatus} -> ${newStatus}`,
    description: `MDF-e ${draft.serie || draft.series}/${draft.number} alterado de ${previousStatus} para ${newStatus}`,
    previousStatus,
    newStatus,
    metadata,
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'STATUS_TRANSITION',
    entityType: 'MdfeDraft',
    entityId: draft.id,
    beforeData: { status: previousStatus },
    afterData: { status: newStatus },
    requestId,
    ipAddress,
    userAgent
  });

  return { draft: updated, event, auditLog };
}

/**
 * Encerramento do MDF-e (CLOSED).
 * Exige data/hora, UF e município onde a viagem foi concluída.
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {object} context { userId, requestId, ipAddress, userAgent, closingState, closingCity, metadata }
 * @returns {Promise<{ draft, event, auditLog }>}
 */
export async function closeMdfe(companyId, mdfeDraftId, context = {}) {
  const { userId, requestId, ipAddress, userAgent, closingState, closingCity, closingCityCode, closingDate, metadata } = context;

  const ibgeCode = String(closingCityCode || closingCity || '').replace(/\D/g, '');
  if (!closingState || !ibgeCode) {
    throw new Error('Encerramento (110112) exige UF (cUF) e código IBGE de 7 dígitos do município (cMun).');
  }

  const ibgeCheck = validateIbgeCityForUf(ibgeCode, closingState, 'closingCityCode');
  if (!ibgeCheck.valid) {
    throw new Error(ibgeCheck.errors[0].message);
  }

  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  if (draft.status !== 'AUTHORIZED') {
    throw new Error('Somente MDF-e autorizado pode ser encerrado.');
  }

  const previousStatus = draft.status;
  const dtEnc = closingDate || new Date().toISOString().slice(0, 10);

  // Não sobrescrever unloadingState original do manifesto
  const updated = await prisma.mdfeDraft.update({
    where: { id: mdfeDraftId },
    data: {
      status: 'CLOSED',
      updatedAt: new Date()
    }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'CLOSE',
    title: 'Manifesto encerrado (Evento 110112)',
    description: `MDF-e ${draft.serie || draft.series}/${draft.number} encerrado em ${closingCity || ibgeCode} (${ibgeCode}) - ${closingState}`,
    previousStatus,
    newStatus: 'CLOSED',
    metadata: { ...metadata, tpEvento: '110112', dtEnc, closingState, closingCity: closingCity || ibgeCode, closingCityCode: ibgeCode },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'CLOSE',
    entityType: 'MdfeDraft',
    entityId: draft.id,
    beforeData: { status: previousStatus },
    afterData: { status: 'CLOSED', closingState, closingCityCode: ibgeCode, dtEnc },
    requestId,
    ipAddress,
    userAgent
  });

  return { draft: updated, event, auditLog };
}

/**
 * Cancelamento do MDF-e (CANCELLED).
 * Exige justificativa com no mínimo 15 caracteres.
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {object} context { userId, requestId, ipAddress, userAgent, justification, metadata }
 * @returns {Promise<{ draft, event, auditLog }>}
 */
export async function cancelMdfe(companyId, mdfeDraftId, context = {}) {
  const { userId, requestId, ipAddress, userAgent, justification, metadata } = context;

  if (!justification || String(justification).trim().length < 15) {
    throw new Error('Cancelamento exige justificativa com no mínimo 15 caracteres.');
  }

  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  if (!['DRAFT', 'PENDING_VALIDATION', 'VALIDATED', 'READY_TO_TRANSMIT', 'AUTHORIZED'].includes(draft.status)) {
    throw new Error(`Não é possível cancelar MDF-e no status ${draft.status}.`);
  }

  if (draft.status === 'AUTHORIZED' && draft.authorizedAt) {
    const elapsedMs = Date.now() - new Date(draft.authorizedAt).getTime();
    const max24hMs = 24 * 60 * 60 * 1000;
    if (elapsedMs > max24hMs) {
      throw new Error('Prazo legal de 24 horas para cancelamento do MDF-e (Evento 110111) expirado.');
    }
  }

  const previousStatus = draft.status;

  const updated = await prisma.mdfeDraft.update({
    where: { id: mdfeDraftId },
    data: { status: 'CANCELLED', updatedAt: new Date() }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'CANCEL',
    title: 'Manifesto cancelado',
    description: `MDF-e ${draft.serie || draft.series}/${draft.number} cancelado. Justificativa: ${justification}`,
    previousStatus,
    newStatus: 'CANCELLED',
    metadata: { ...metadata, justification },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'CANCEL',
    entityType: 'MdfeDraft',
    entityId: draft.id,
    beforeData: { status: previousStatus },
    afterData: { status: 'CANCELLED', justification },
    requestId,
    ipAddress,
    userAgent
  });

  return { draft: updated, event, auditLog };
}

/**
 * Inclusão de condutor em MDF-e já autorizado (AUTHORIZED).
 * @param {string} companyId
 * @param {string} mdfeDraftId
 * @param {object} context { userId, requestId, ipAddress, userAgent, driverData }
 * @returns {Promise<{ driver, event, auditLog }>}
 */
export async function addDriverToAuthorized(companyId, mdfeDraftId, context = {}) {
  const { userId, requestId, ipAddress, userAgent, driverData, metadata } = context;

  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  if (draft.status !== 'AUTHORIZED') {
    throw new Error('Inclusão de condutor só é permitida em MDF-e autorizado.');
  }

  if (!driverData || !driverData.cpf || !driverData.name) {
    throw new Error('Condutor exige CPF e nome.');
  }

  const cleanCpf = String(driverData.cpf).replace(/\D/g, '');
  if (!isValidCpf(cleanCpf)) {
    throw new Error(`CPF do condutor inválido: ${driverData.cpf}.`);
  }

  const existingDriversCount = await prisma.mdfeDriver.count({ where: { mdfeDraftId } });
  const driver = await prisma.mdfeDriver.create({
    data: {
      mdfeDraftId,
      companyId,
      cpf: cleanCpf,
      name: String(driverData.name).trim(),
      sequence: driverData.sequence ?? existingDriversCount + 1,
      isActive: true
    }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'DRIVER_ADDED',
    title: 'Condutor incluído no manifesto (Evento 110114)',
    description: `Condutor ${driver.name} (CPF ${driver.cpf}) incluído no MDF-e ${draft.serie || draft.series}/${draft.number}`,
    previousStatus: draft.status,
    newStatus: draft.status,
    metadata: { ...metadata, tpEvento: '110114', driverId: driver.id, cpf: driver.cpf },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'DRIVER_ADDED',
    entityType: 'MdfeDriver',
    entityId: driver.id,
    beforeData: null,
    afterData: { cpf: driver.cpf, name: driver.name },
    requestId,
    ipAddress,
    userAgent
  });

  return { driver, event, auditLog };
}

/**
 * Inclusão de DF-e (NF-e / CT-e) em MDF-e já autorizado (Evento 110115).
 * Valida chave de 44 dígitos Módulo 11 e bloqueia duplicidade no MDF-e.
 */
export async function addDfeToAuthorized(companyId, mdfeDraftId, context = {}) {
  const { userId, requestId, ipAddress, userAgent, dfeData, metadata } = context;

  const draft = await prisma.mdfeDraft.findFirst({
    where: { id: mdfeDraftId, companyId },
    include: { fiscalDocuments: true }
  });

  if (!draft) {
    throw new Error('Rascunho de MDF-e não encontrado');
  }

  if (draft.status !== 'AUTHORIZED') {
    throw new Error('Inclusão de DF-e (110115) só é permitida em MDF-e autorizado.');
  }

  const rawKey = dfeData?.accessKey || dfeData?.chNFe || dfeData?.chCTe || '';
  const keyCheck = validateDfeAccessKey(rawKey, ['55', '57']);
  if (!keyCheck.valid) {
    throw new Error(`Chave de acesso inválida para evento 110115: ${keyCheck.reason}`);
  }

  const existingDocs = draft.fiscalDocuments || [];
  if (existingDocs.some((d) => String(d.accessKey).replace(/\D/g, '') === keyCheck.key)) {
    throw new Error(`Chave de acesso ${keyCheck.key} já está vinculada a este MDF-e (cStat 665).`);
  }

  const documentType = keyCheck.model === '57' ? 'CTE' : 'NFE';
  const link = await prisma.mdfeFiscalDocumentLink.create({
    data: {
      companyId,
      mdfeDraftId,
      documentType,
      accessKey: keyCheck.key,
      unloadingCityCode: dfeData?.unloadingCityCode || null,
      grossWeight: dfeData?.grossWeight ?? null,
      documentValue: dfeData?.documentValue ?? null,
      sequence: dfeData?.sequence ?? existingDocs.length + 1,
      linkSource: 'EVENT_110115'
    }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'DFE_ADDED',
    title: 'DF-e incluído no manifesto (Evento 110115)',
    description: `${documentType} ${keyCheck.key} incluído no MDF-e ${draft.serie || draft.series}/${draft.number}`,
    previousStatus: draft.status,
    newStatus: draft.status,
    metadata: { ...metadata, tpEvento: '110115', linkId: link.id, accessKey: keyCheck.key, documentType },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'DFE_ADDED',
    entityType: 'MdfeFiscalDocumentLink',
    entityId: link.id,
    beforeData: null,
    afterData: { accessKey: keyCheck.key, documentType },
    requestId,
    ipAddress,
    userAgent
  });

  return { fiscalDocument: link, event, auditLog };
}

export { ALLOWED_TRANSITIONS };
