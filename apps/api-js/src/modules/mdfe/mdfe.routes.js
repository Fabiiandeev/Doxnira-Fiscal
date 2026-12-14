import { Router } from 'express';
import { mdfeController } from './mdfe.controller.js';

const router = Router({ mergeParams: true });

// Rascunho Principal
router.post('/drafts', mdfeController.createDraft);
router.get('/drafts', mdfeController.listDrafts);
router.get('/drafts/:id', mdfeController.getDraft);
router.put('/drafts/:id', mdfeController.updateDraft);
router.delete('/drafts/:id', mdfeController.deleteDraft);

// Veículos e Condutores
router.post('/drafts/:id/vehicles', mdfeController.addVehicle);
router.delete('/drafts/:id/vehicles/:vehicleId', mdfeController.removeVehicle);
router.post('/drafts/:id/drivers', mdfeController.addDriver);
router.delete('/drafts/:id/drivers/:driverId', mdfeController.removeDriver);

// Percurso (Route States)
router.put('/drafts/:id/route-states', mdfeController.setRouteStates);

// Documentos Fiscais Vinculados (NF-e / CT-e)
router.post('/drafts/:id/fiscal-documents', mdfeController.addFiscalDocument);
router.delete('/drafts/:id/fiscal-documents/:linkId', mdfeController.removeFiscalDocument);

// Seguros
router.post('/drafts/:id/insurances', mdfeController.addInsurance);
router.put('/drafts/:id/insurances', mdfeController.updateInsurance);

// Pre-flight, Eventos SEFAZ (110112, 110111, 110114, 110115) e Downloads
router.post('/drafts/:id/preflight', mdfeController.runPreflight);
router.post('/drafts/:id/close', mdfeController.closeDraft);
router.post('/drafts/:id/cancel', mdfeController.cancelDraft);
router.post('/drafts/:id/events/driver', mdfeController.addDriverEvent);
router.post('/drafts/:id/events/dfe', mdfeController.addDfeEvent);
router.get('/drafts/:id/xml', mdfeController.downloadXml);
router.get('/drafts/:id/damdfe', mdfeController.downloadDamdfe);

export const mdfeRouter = router;
export default router;
