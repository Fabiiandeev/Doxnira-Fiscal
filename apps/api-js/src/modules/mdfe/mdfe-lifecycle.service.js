import { prisma } from '../../config/prisma.js';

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
  const { userId, requestId, ipAddress, userAgent, closingState, closingCity, metadata } = context;

  if (!closingState || !closingCity) {
    throw new Error('Encerramento exige UF e município de conclusão da viagem.');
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

  const updated = await prisma.mdfeDraft.update({
    where: { id: mdfeDraftId },
    data: {
      status: 'CLOSED',
      unloadingState: closingState,
      updatedAt: new Date()
    }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'CLOSE',
    title: 'Manifesto encerrado',
    description: `MDF-e ${draft.serie || draft.series}/${draft.number} encerrado em ${closingCity} - ${closingState}`,
    previousStatus,
    newStatus: 'CLOSED',
    metadata: { ...metadata, closingState, closingCity },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'CLOSE',
    entityType: 'MdfeDraft',
    entityId: draft.id,
    beforeData: { status: previousStatus },
    afterData: { status: 'CLOSED', closingState, closingCity },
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

  const driver = await prisma.mdfeDriver.create({
    data: { mdfeDraftId, companyId, ...driverData }
  });

  const event = await emitEvent(companyId, mdfeDraftId, userId, {
    type: 'DRIVER_ADDED',
    title: 'Condutor incluído no manifesto',
    description: `Condutor ${driverData.name} (CPF ${driverData.cpf}) incluído no MDF-e ${draft.serie || draft.series}/${draft.number}`,
    previousStatus: draft.status,
    newStatus: draft.status,
    metadata: { ...metadata, driverId: driver.id, cpf: driverData.cpf },
    requestId
  });

  const auditLog = await emitAuditLog(companyId, mdfeDraftId, userId, {
    action: 'DRIVER_ADDED',
    entityType: 'MdfeDriver',
    entityId: driver.id,
    beforeData: null,
    afterData: { cpf: driverData.cpf, name: driverData.name },
    requestId,
    ipAddress,
    userAgent
  });

  return { driver, event, auditLog };
}

export { ALLOWED_TRANSITIONS };
