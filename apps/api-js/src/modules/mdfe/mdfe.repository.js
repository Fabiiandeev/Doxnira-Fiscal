import { prisma } from '../../config/prisma.js';

export const mdfeRepository = {
  // Rascunho Principal
  async createDraft(companyId, data) {
    return prisma.mdfeDraft.create({
      data: {
        companyId,
        ...data,
        status: 'DRAFT'
      }
    });
  },

  async findDraftById(id, companyId) {
    return prisma.mdfeDraft.findFirst({
      where: { id, companyId },
      include: {
        routeStates: { orderBy: { sequence: 'asc' } },
        unloadingCities: { orderBy: { sequence: 'asc' } },
        vehicles: true,
        drivers: true,
        fiscalDocuments: true,
        insurances: { include: { endorsements: true } },
        validationRuns: { include: { issues: true }, orderBy: { createdAt: 'desc' }, take: 1 },
        events: { orderBy: { createdAt: 'desc' } }
      }
    });
  },

  async listDrafts(companyId, { status, startDate, endDate, skip = 0, take = 20 }) {
    const where = {
      companyId,
      ...(status && { status }),
      ...(startDate && endDate && {
        createdAt: { gte: new Date(startDate), lte: new Date(endDate) }
      })
    };

    const [items, total] = await Promise.all([
      prisma.mdfeDraft.findMany({
        where,
        skip,
        take,
        orderBy: { updatedAt: 'desc' },
        include: { vehicles: true, drivers: true, _count: { select: { fiscalDocuments: true } } }
      }),
      prisma.mdfeDraft.count({ where })
    ]);

    return { items, total, page: Math.floor(skip / take) + 1, pages: Math.ceil(total / take) };
  },

  async updateDraft(id, companyId, data) {
    return prisma.mdfeDraft.updateMany({
      where: { id, companyId, status: 'DRAFT' },
      data: { ...data, updatedAt: new Date() }
    });
  },

  async deleteDraft(id, companyId) {
    return prisma.mdfeDraft.deleteMany({
      where: { id, companyId, status: 'DRAFT' }
    });
  },

  // Sub-Recursos: Veículos e Condutores
  async addVehicle(mdfeDraftId, vehicleData) {
    return prisma.mdfeVehicle.create({ data: { mdfeDraftId, ...vehicleData } });
  },

  async removeVehicle(id, mdfeDraftId) {
    return prisma.mdfeVehicle.deleteMany({ where: { id, mdfeDraftId } });
  },

  async addDriver(mdfeDraftId, driverData) {
    return prisma.mdfeDriver.create({ data: { mdfeDraftId, ...driverData } });
  },

  async removeDriver(id, mdfeDraftId) {
    return prisma.mdfeDriver.deleteMany({ where: { id, mdfeDraftId } });
  },

  // Sub-Recursos: Percurso e Documentos Vinculados
  async setRouteStates(mdfeDraftId, routeStates, companyId = null) {
    await prisma.mdfeRouteState.deleteMany({ where: { mdfeDraftId } });
    const list = Array.isArray(routeStates) ? routeStates : [];
    if (list.length === 0) return { count: 0 };
    return prisma.mdfeRouteState.createMany({
      data: list.map((rs, idx) => ({
        ...(companyId ? { companyId } : {}),
        mdfeDraftId,
        stateCode: typeof rs === 'string' ? rs : (rs.stateCode || rs.UFPer),
        sequence: idx + 1
      }))
    });
  },

  async addFiscalDocumentLink(mdfeDraftId, linkData) {
    return prisma.mdfeFiscalDocumentLink.create({ data: { mdfeDraftId, ...linkData } });
  },

  async removeFiscalDocumentLink(id, mdfeDraftId) {
    return prisma.mdfeFiscalDocumentLink.deleteMany({ where: { id, mdfeDraftId } });
  },

  async addInsurance(mdfeDraftId, insuranceData) {
    return prisma.mdfeInsurance.create({ data: { mdfeDraftId, ...insuranceData } });
  },

  async updateInsurance(id, mdfeDraftId, insuranceData) {
    return prisma.mdfeInsurance.updateMany({
      where: { id, mdfeDraftId },
      data: insuranceData
    });
  }
};
