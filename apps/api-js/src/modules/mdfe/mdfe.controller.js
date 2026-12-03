import { mdfeRepository } from './mdfe.repository.js';
import { runPreflightValidation } from './mdfe-validation.service.js';
import {
  addDfeToAuthorized,
  addDriverToAuthorized,
  cancelMdfe,
  closeMdfe,
} from './mdfe-lifecycle.service.js';
import {
  checkAndAutoCloseOpenMdfe,
  isValidCpf,
  validateDfeAccessKey,
  validateMdfeInsurance,
  validateMdfePayload,
  validateMdfeRodo,
  validateMdfeRouteStates,
} from '../../services/mdfe-validation.service.js';

async function ensureDraftOwnedByCompany(id, companyId, res) {
  if (!companyId) {
    const error = 'companyId é obrigatório';
    res.status(400).json({ error, message: error });
    return null;
  }
  const draft = await mdfeRepository.findDraftById(id, companyId);
  if (!draft) {
    const error = 'Rascunho de MDF-e não encontrado para esta empresa';
    res.status(404).json({ error, message: error });
    return null;
  }
  return draft;
}

export const mdfeController = {
  async createDraft(req, res) {
    const { companyId } = req.params;
    const validation = validateMdfePayload(req.body || {});
    if (!validation.valid) {
      const error = 'Payload de MDF-e inválido (v3.00a+)';
      return res.status(422).json({
        error,
        message: error,
        issues: validation.errors,
      });
    }
    const draft = await mdfeRepository.createDraft(companyId, req.body);
    return res.status(201).json(draft);
  },

  async getDraft(req, res) {
    const { companyId, id } = req.params;
    const draft = await mdfeRepository.findDraftById(id, companyId);
    if (!draft) {
      const error = 'Rascunho de MDF-e não encontrado';
      return res.status(404).json({ error, message: error });
    }
    return res.json(draft);
  },

  async listDrafts(req, res) {
    const { companyId } = req.params;
    const { status, startDate, endDate, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const result = await mdfeRepository.listDrafts(companyId, {
      status,
      startDate,
      endDate,
      skip,
      take: Number(limit)
    });
    return res.json(result);
  },

  async updateDraft(req, res) {
    const { companyId, id } = req.params;
    const validation = validateMdfePayload(req.body || {});
    if (!validation.valid) {
      const error = 'Payload de MDF-e inválido (v3.00a+)';
      return res.status(422).json({
        error,
        message: error,
        issues: validation.errors,
      });
    }
    const result = await mdfeRepository.updateDraft(id, companyId, req.body);
    if (result.count === 0) {
      const error = 'Rascunho não encontrado ou não está em estado DRAFT';
      return res.status(400).json({ error, message: error });
    }
    return res.json({ message: 'Rascunho atualizado com sucesso' });
  },

  async deleteDraft(req, res) {
    const { companyId, id } = req.params;
    const result = await mdfeRepository.deleteDraft(id, companyId);
    if (result.count === 0) {
      const error = 'Rascunho não encontrado ou não pode ser removido';
      return res.status(400).json({ error, message: error });
    }
    return res.status(204).send();
  },

  // Sub-Recursos: Veículos e Condutores
  async addVehicle(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const rodoCheck = validateMdfeRodo({ vehicles: [...(draft.vehicles || []), req.body || {}] });
    if (!rodoCheck.valid) {
      const error = 'Dados do veículo inválidos para MDF-e rodoviário';
      return res.status(422).json({ error, message: error, issues: rodoCheck.errors });
    }

    const antiCstat663 = await checkAndAutoCloseOpenMdfe({
      companyId,
      plate: req.body?.plate ?? req.body?.placa,
      unloadingState: draft.unloadingState,
      currentDraftId: draft.id,
    });

    const vehicle = await mdfeRepository.addVehicle(id, { companyId, ...req.body });
    return res.status(201).json({
      ...vehicle,
      ...(antiCstat663.conflictDetected ? { antiCstat663 } : {}),
    });
  },

  async removeVehicle(req, res) {
    const { companyId, id, vehicleId } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    await mdfeRepository.removeVehicle(vehicleId, id);
    return res.status(204).send();
  },

  async addDriver(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const cpf = String(req.body?.cpf ?? '').replace(/\D/g, '');
    const name = String(req.body?.name ?? '').trim();
    if (!isValidCpf(cpf) || name.length < 2) {
      const error = 'Condutor inválido: informe CPF válido e nome completo';
      return res.status(422).json({
        error,
        message: error,
        issues: [
          ...(!isValidCpf(cpf) ? [{ code: 'MDFE_DRIVER_CPF_INVALID', field: 'cpf', message: 'CPF do condutor inválido.' }] : []),
          ...(name.length < 2 ? [{ code: 'MDFE_DRIVER_NAME_REQUIRED', field: 'name', message: 'Nome do condutor é obrigatório.' }] : []),
        ],
      });
    }

    const driver = await mdfeRepository.addDriver(id, {
      companyId,
      ...req.body,
      cpf,
      name,
      sequence: req.body?.sequence ?? (draft.drivers?.length || 0) + 1,
    });
    return res.status(201).json(driver);
  },

  async removeDriver(req, res) {
    const { companyId, id, driverId } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    await mdfeRepository.removeDriver(driverId, id);
    return res.status(204).send();
  },

  // Sub-Recursos: Percurso
  async setRouteStates(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const routeValidation = validateMdfeRouteStates(
      req.body,
      draft.loadingState,
      draft.unloadingState,
    );
    if (!routeValidation.valid) {
      const error = 'Percurso de MDF-e inválido (infPercurso)';
      return res.status(422).json({
        error,
        message: error,
        issues: routeValidation.errors,
      });
    }

    await mdfeRepository.setRouteStates(id, req.body, companyId);
    return res.json({ message: 'Percurso atualizado com sucesso' });
  },

  // Sub-Recursos: Documentos Fiscais Vinculados
  async addFiscalDocument(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const keyCheck = validateDfeAccessKey(req.body?.accessKey ?? req.body?.chNFe ?? req.body?.chCTe ?? '', ['55', '57']);
    if (!keyCheck.valid) {
      const error = 'Chave de acesso inválida (NF-e/CT-e 44 dígitos Módulo 11)';
      return res.status(422).json({
        error,
        message: error,
        issues: [{ code: 'MDFE_INFDOC_KEY_INVALID', field: 'accessKey', message: keyCheck.reason }],
      });
    }

    const existingDocs = draft.fiscalDocuments || [];
    if (existingDocs.some((d) => String(d.accessKey).replace(/\D/g, '') === keyCheck.key)) {
      const error = `Chave de acesso ${keyCheck.key} já vinculada a este MDF-e (cStat 665)`;
      return res.status(422).json({
        error,
        message: error,
        issues: [{ code: 'MDFE_INFDOC_DUPLICATE_CSTAT_665', cStat: '665', field: 'accessKey', message: error }],
      });
    }

    const link = await mdfeRepository.addFiscalDocumentLink(id, {
      companyId,
      documentType: keyCheck.model === '57' ? 'CTE' : 'NFE',
      ...req.body,
      accessKey: keyCheck.key,
      sequence: req.body?.sequence ?? existingDocs.length + 1,
    });
    return res.status(201).json(link);
  },

  async removeFiscalDocument(req, res) {
    const { companyId, id, linkId } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    await mdfeRepository.removeFiscalDocumentLink(linkId, id);
    return res.status(204).send();
  },

  // Sub-Recursos: Seguros
  async addInsurance(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const insuranceValidation = validateMdfeInsurance(req.body);
    if (!insuranceValidation.valid) {
      const error = 'Dados de seguro de MDF-e inválidos';
      return res.status(422).json({
        error,
        message: error,
        issues: insuranceValidation.errors,
      });
    }

    const insurance = await mdfeRepository.addInsurance(id, req.body);
    return res.status(201).json(insurance);
  },

  async updateInsurance(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const insuranceValidation = validateMdfeInsurance(req.body);
    if (!insuranceValidation.valid) {
      const error = 'Dados de seguro de MDF-e inválidos';
      return res.status(422).json({
        error,
        message: error,
        issues: insuranceValidation.errors,
      });
    }

    await mdfeRepository.updateInsurance(req.body?.id || id, id, req.body);
    return res.json({ message: 'Seguro atualizado com sucesso' });
  },

  // Pre-flight & Eventos SEFAZ (110112, 110111, 110114, 110115) & Downloads
  async runPreflight(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;
    try {
      const result = await runPreflightValidation(companyId, id);
      return res.json(result);
    } catch (err) {
      return res.status(422).json({ error: err.message, message: err.message });
    }
  },

  async closeDraft(req, res) {
    const { companyId, id } = req.params;
    try {
      const result = await closeMdfe(companyId, id, {
        userId: req.user?.id,
        requestId: req.id,
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent'),
        closingState: req.body?.closingState ?? req.body?.cUF,
        closingCity: req.body?.closingCity,
        closingCityCode: req.body?.closingCityCode ?? req.body?.cMun,
        closingDate: req.body?.closingDate ?? req.body?.dtEnc,
        metadata: req.body?.metadata,
      });
      return res.json(result);
    } catch (err) {
      return res.status(422).json({ error: err.message, message: err.message });
    }
  },

  async cancelDraft(req, res) {
    const { companyId, id } = req.params;
    try {
      const result = await cancelMdfe(companyId, id, {
        userId: req.user?.id,
        requestId: req.id,
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent'),
        justification: req.body?.justification ?? req.body?.xJust,
        metadata: req.body?.metadata,
      });
      return res.json(result);
    } catch (err) {
      return res.status(422).json({ error: err.message, message: err.message });
    }
  },

  async addDriverEvent(req, res) {
    const { companyId, id } = req.params;
    try {
      const result = await addDriverToAuthorized(companyId, id, {
        userId: req.user?.id,
        requestId: req.id,
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent'),
        driverData: req.body,
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(422).json({ error: err.message, message: err.message });
    }
  },

  async addDfeEvent(req, res) {
    const { companyId, id } = req.params;
    try {
      const result = await addDfeToAuthorized(companyId, id, {
        userId: req.user?.id,
        requestId: req.id,
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent'),
        dfeData: req.body,
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(422).json({ error: err.message, message: err.message });
    }
  },

  async downloadXml(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const key = draft.accessKey || `MDFe${draft.id.replace(/-/g, '').slice(0, 44).padEnd(44, '0')}`;
    const routeXml = (draft.routeStates || [])
      .map((r) => `<infPercurso><UFPer>${r.stateCode}</UFPer></infPercurso>`)
      .join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?><MDFe xmlns="http://www.portalfiscal.inf.br/mdfe"><infMDFe versao="3.00" Id="MDFe${key.replace(/^MDFe/, '')}"><ide><mod>58</mod><serie>${draft.series || '1'}</serie><nMDF>${draft.number || '1'}</nMDF><modal>${draft.modal || '1'}</modal><tpEmis>${draft.tpEmis || '1'}</tpEmis><UFIni>${draft.loadingState || ''}</UFIni><UFFim>${draft.unloadingState || ''}</UFFim>${routeXml}</ide><tot><vCarga>${Number(draft.totalCargoValue || 0).toFixed(2)}</vCarga><cUnid>${draft.cargoUnit || '01'}</cUnid><qCarga>${Number(draft.totalGrossWeight || 0).toFixed(4)}</qCarga></tot></infMDFe></MDFe>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mdfe-${draft.number || draft.id}.xml"`);
    return res.send(xml);
  },

  async downloadDamdfe(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const damdfeHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>DAMDFE ${draft.number || draft.id}</title></head><body style="font-family:sans-serif;padding:24px"><h1>DAMDFE — Documento Auxiliar de Manifesto Eletrônico de Documentos Fiscais (Mod. 58)</h1><p><strong>Série/Número:</strong> ${draft.series || '1'} / ${draft.number || '-'}</p><p><strong>Chave de Acesso:</strong> ${draft.accessKey || 'Não gerada'}</p><p><strong>Protocolo:</strong> ${draft.protocol || '-'}</p><p><strong>Rota:</strong> ${draft.loadingState || '-'} → ${draft.unloadingState || '-'}</p><p><strong>Status:</strong> ${draft.status}</p><p><strong>Valor da Carga:</strong> R$ ${Number(draft.totalCargoValue || 0).toFixed(2)} | <strong>Peso Bruto:</strong> ${Number(draft.totalGrossWeight || 0).toFixed(4)} (${draft.cargoUnit === '02' ? 'TON' : 'KG'})</p></body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="damdfe-${draft.number || draft.id}.html"`);
    return res.send(damdfeHtml);
  }
};
