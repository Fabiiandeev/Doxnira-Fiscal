import { mdfeRepository } from './mdfe.repository.js';
import {
  checkAndAutoCloseOpenMdfe,
  validateMdfeInsurance,
  validateMdfePayload,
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

    const antiCstat663 = await checkAndAutoCloseOpenMdfe({
      companyId,
      plate: req.body?.plate ?? req.body?.placa,
      unloadingState: draft.unloadingState,
      currentDraftId: draft.id,
    });

    const vehicle = await mdfeRepository.addVehicle(id, req.body);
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

    const driver = await mdfeRepository.addDriver(id, req.body);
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

    await mdfeRepository.setRouteStates(id, req.body);
    return res.json({ message: 'Percurso atualizado com sucesso' });
  },

  // Sub-Recursos: Documentos Fiscais Vinculados
  async addFiscalDocument(req, res) {
    const { companyId, id } = req.params;
    const draft = await ensureDraftOwnedByCompany(id, companyId, res);
    if (!draft) return;

    const link = await mdfeRepository.addFiscalDocumentLink(id, req.body);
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
  }
};
