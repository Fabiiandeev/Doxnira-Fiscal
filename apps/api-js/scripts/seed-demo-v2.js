#!/usr/bin/env node

import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import bcrypt from "bcryptjs";
import { config as loadDotenv } from "dotenv";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!process.env.DATABASE_URL) {
  loadDotenv({ path: path.resolve(__dirname, "../.env") });
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL não configurada. Verifique apps/api-js/.env.");
  process.exit(1);
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function addDays(base, days) {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

async function ensureDemoOwner() {
  const existing = await prisma.user.findFirst({
    where: { email: "demo@nssistemas.com.br" },
  });
  if (existing) return existing;

  const anyOwner = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
  });
  if (anyOwner) return anyOwner;

  return prisma.user.create({
    data: {
      name: "Admin NS Sistemas Demo",
      email: "demo@nssistemas.com.br",
      passwordHash: "$2a$10$demoHashPlaceholderForSeedScriptOnly000000000000000000000",
      role: "OWNER",
    },
  });
}

async function ensureBoletoWithDetails({
  companyId,
  providerId,
  boletoData,
  receivableData,
  events,
}) {
  let boleto = await prisma.boleto.findFirst({
    where: { companyId, providerId },
  });

  if (!boleto) {
    boleto = await prisma.boleto.create({
      data: {
        companyId,
        providerId,
        ...boletoData,
      },
    });
  } else {
    boleto = await prisma.boleto.update({
      where: { id: boleto.id },
      data: boletoData,
    });
  }

  const existingReceivable = await prisma.receivable.findFirst({
    where: { companyId, boletoId: boleto.id },
  });
  let receivable;
  if (!existingReceivable) {
    receivable = await prisma.receivable.create({
      data: {
        companyId,
        boletoId: boleto.id,
        ...receivableData,
      },
    });
  } else {
    receivable = await prisma.receivable.update({
      where: { id: existingReceivable.id },
      data: receivableData,
    });
  }

  const existingEventsCount = await prisma.boletoEvent.count({
    where: { boletoId: boleto.id },
  });
  if (existingEventsCount === 0 && events.length > 0) {
    await prisma.boletoEvent.createMany({
      data: events.map((ev) => ({
        boletoId: boleto.id,
        companyId,
        eventType: ev.eventType,
        description: ev.description,
        actor: ev.actor ?? "seed-demo-v2",
        channel: ev.channel ?? null,
        metadata: ev.metadata ?? undefined,
        createdAt: ev.createdAt,
      })),
    });
  }

  return { boleto, receivable };
}

async function main() {
  const now = new Date();
  const owner = await ensureDemoOwner();

  // 1. Empresa exemplo: NS Sistemas Demo Ltda
  const company = await prisma.company.upsert({
    where: { cnpj: "42851930000177" },
    update: {
      legalName: "NS Sistemas Demo Ltda",
      tradeName: "NS Sistemas Demo",
      uf: "SP",
      city: "São Paulo",
      taxRegime: "SIMPLES_NACIONAL",
      status: "active",
    },
    create: {
      ownerId: owner.id,
      legalName: "NS Sistemas Demo Ltda",
      tradeName: "NS Sistemas Demo",
      cnpj: "42851930000177",
      stateRegistration: "110042490114",
      uf: "SP",
      city: "São Paulo",
      taxRegime: "SIMPLES_NACIONAL",
      environment: "homologation",
      status: "active",
    },
  });

  // 2. 5 Produtos com NCM, preço, custo e estoque
  const demoProducts = [
    {
      code: "DEMO-001",
      name: "Notebook Corporativo 15.6 i7 16GB",
      ncm: "84713012",
      cstCsosnPadrao: "102",
      cfopPreferencial: "5102",
      price: 4290.0,
      costPrice: 3150.0,
      stock: 18,
      stockMin: 5,
      stockMax: 40,
      brand: "NS Hardware",
      grupoTributario: "Informática",
      scoreProduto: 96,
    },
    {
      code: "DEMO-002",
      name: "Monitor LED 27 QHD IPS",
      ncm: "85285200",
      cstCsosnPadrao: "102",
      cfopPreferencial: "5102",
      price: 1590.0,
      costPrice: 1080.0,
      stock: 12,
      stockMin: 4,
      stockMax: 30,
      brand: "NS Display",
      grupoTributario: "Periféricos",
      scoreProduto: 94,
    },
    {
      code: "DEMO-003",
      name: "Impressora Térmica NFC-e 80mm USB/Ethernet",
      ncm: "84433299",
      cstCsosnPadrao: "102",
      cfopPreferencial: "5102",
      price: 780.0,
      costPrice: 495.0,
      stock: 4,
      stockMin: 6,
      stockMax: 25,
      brand: "NS Automação",
      grupoTributario: "Automação Comercial",
      scoreProduto: 92,
    },
    {
      code: "DEMO-004",
      name: "Leitor de Código de Barras 2D QRCode",
      ncm: "84719012",
      cstCsosnPadrao: "102",
      cfopPreferencial: "5102",
      price: 349.9,
      costPrice: 198.0,
      stock: 27,
      stockMin: 8,
      stockMax: 60,
      brand: "NS Automação",
      grupoTributario: "Automação Comercial",
      scoreProduto: 95,
    },
    {
      code: "DEMO-005",
      name: "Nobreak Senoidal 1500VA Bivolt",
      ncm: "85044040",
      cstCsosnPadrao: "102",
      cfopPreferencial: "5102",
      price: 1120.0,
      costPrice: 790.0,
      stock: 3,
      stockMin: 5,
      stockMax: 20,
      brand: "NS Energia",
      grupoTributario: "Energia",
      scoreProduto: 91,
    },
  ];

  const products = [];
  for (const item of demoProducts) {
    const prod = await prisma.product.upsert({
      where: {
        companyId_code: {
          companyId: company.id,
          code: item.code,
        },
      },
      update: {
        name: item.name,
        ncm: item.ncm,
        price: item.price,
        costPrice: item.costPrice,
        stock: item.stock,
        stockMin: item.stockMin,
        stockMax: item.stockMax,
        active: true,
      },
      create: {
        companyId: company.id,
        unit: "UN",
        active: true,
        ...item,
      },
    });
    products.push(prod);
  }

  // 3. 3 Clientes com e-mail para envio de NF-e/boleto
  const demoClients = [
    {
      cnpj: "11222333000181",
      razaoSocial: "Comercial Horizonte Tecnologia Ltda",
      nomeFantasia: "Horizonte Tech",
      email: "financeiro@horizontetech.com.br",
      telefone: "1134567890",
      uf: "SP",
      municipio: "São Paulo",
      cep: "01310100",
      logradouro: "Avenida Paulista",
      numero: "1000",
      bairro: "Bela Vista",
    },
    {
      cnpj: "22333444000192",
      razaoSocial: "Distribuidora Atlântico Sul S/A",
      nomeFantasia: "Atlântico Sul",
      email: "contasapagar@atlanticosul.com.br",
      telefone: "4133221100",
      uf: "PR",
      municipio: "Curitiba",
      cep: "80020310",
      logradouro: "Rua XV de Novembro",
      numero: "450",
      bairro: "Centro",
    },
    {
      cnpj: "33444555000103",
      razaoSocial: "Mercado Central Varejo Express Ltda",
      nomeFantasia: "Central Express",
      email: "fiscal@centralexpress.com.br",
      telefone: "3132109988",
      uf: "MG",
      municipio: "Belo Horizonte",
      cep: "30140071",
      logradouro: "Avenida Afonso Pena",
      numero: "1500",
      bairro: "Centro",
    },
  ];

  const clients = [];
  for (const c of demoClients) {
    const client = await prisma.client.upsert({
      where: {
        companyId_cnpj: {
          companyId: company.id,
          cnpj: c.cnpj,
        },
      },
      update: {
        razaoSocial: c.razaoSocial,
        nomeFantasia: c.nomeFantasia,
        email: c.email,
      },
      create: {
        ownerId: owner.id,
        companyId: company.id,
        tipoPessoa: "PJ",
        situacaoCadastral: "ATIVA",
        regimeTributario: "SIMPLES_NACIONAL",
        scoreCadastro: 95,
        ...c,
      },
    });
    clients.push(client);
  }

  // 4. 5 Notas Fiscais (FiscalDocument)
  const demoNotes = [
    {
      invoiceNumber: "1001",
      accessKey: "35261242851930000177550010000010011000010011",
      direction: "OUTBOUND",
      role: "ISSUER",
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[0].cnpj,
      recipientName: clients[0].razaoSocial,
      uf: "SP",
      cfop: "5102",
      totalAmount: 4290.0,
      daysAgo: 8,
    },
    {
      invoiceNumber: "1002",
      accessKey: "35261242851930000177550010000010021000010022",
      direction: "OUTBOUND",
      role: "ISSUER",
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[1].cnpj,
      recipientName: clients[1].razaoSocial,
      uf: "PR",
      cfop: "6102",
      totalAmount: 2370.0,
      daysAgo: 15,
    },
    {
      invoiceNumber: "1003",
      accessKey: "35261242851930000177550010000010031000010033",
      direction: "OUTBOUND",
      role: "ISSUER",
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[2].cnpj,
      recipientName: clients[2].razaoSocial,
      uf: "MG",
      cfop: "6102",
      totalAmount: 1900.0,
      daysAgo: 2,
    },
    {
      invoiceNumber: "1004",
      accessKey: "35261242851930000177550010000010041000010044",
      direction: "OUTBOUND",
      role: "ISSUER",
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[0].cnpj,
      recipientName: clients[0].razaoSocial,
      uf: "SP",
      cfop: "5102",
      totalAmount: 1469.9,
      daysAgo: 1,
    },
    {
      invoiceNumber: "5001",
      accessKey: "35261299887766000155550010000050011000050015",
      direction: "INBOUND",
      role: "RECIPIENT",
      issuerCnpj: "99887766000155",
      issuerName: "Importadora Nacional de Hardware Ltda",
      recipientCnpj: company.cnpj,
      recipientName: company.legalName,
      uf: "SP",
      cfop: "1102",
      totalAmount: 5200.0,
      daysAgo: 10,
    },
  ];

  const notes = [];
  for (const n of demoNotes) {
    const emissionDate = addDays(now, -n.daysAgo);
    const xmlStub = `<nfeProc><NFe><infNFe Id="NFe${n.accessKey}"><ide><nNF>${n.invoiceNumber}</nNF></ide></infNFe></NFe></nfeProc>`;
    const doc = await prisma.fiscalDocument.upsert({
      where: {
        companyId_accessKey_schemaName: {
          companyId: company.id,
          accessKey: n.accessKey,
          schemaName: "procNFe_v4.00.xsd",
        },
      },
      update: {
        totalAmount: n.totalAmount,
        status: "AUTHORIZED",
      },
      create: {
        companyId: company.id,
        documentType: "NFE",
        operationDirection: n.direction,
        companyRole: n.role,
        invoiceNumber: n.invoiceNumber,
        series: "1",
        model: "55",
        accessKey: n.accessKey,
        schemaName: "procNFe_v4.00.xsd",
        status: "AUTHORIZED",
        protocol: `135260000${n.invoiceNumber}`,
        manifestationStatus: n.direction === "INBOUND" ? "CONFIRMED" : "NOT_PERFORMED",
        issuerCnpj: n.issuerCnpj,
        issuerName: n.issuerName,
        recipientCnpj: n.recipientCnpj,
        recipientName: n.recipientName,
        uf: n.uf,
        cfop: n.cfop,
        emissionDate,
        authorizationDate: emissionDate,
        totalAmount: n.totalAmount,
        productsAmount: n.totalAmount,
        icmsAmount: Number((n.totalAmount * 0.12).toFixed(2)),
        pisAmount: Number((n.totalAmount * 0.0165).toFixed(2)),
        cofinsAmount: Number((n.totalAmount * 0.076).toFixed(2)),
        taxAmount: Number((n.totalAmount * 0.2125).toFixed(2)),
        xmlStorageKey: `seed-demo-v2/${company.id}/${n.accessKey}.xml`,
        xmlHashSha256: sha256(xmlStub),
        rawXmlHash: sha256(xmlStub),
        source: "SEED",
        rawXml: xmlStub,
      },
    });
    notes.push(doc);
  }

  // 5. 1 Contador vinculado (AccountantOffice + AccountantCompanyLink com 7 permissões ativas)
  const office = await prisma.accountantOffice.upsert({
    where: { cnpj: "55667788000144" },
    update: {
      name: "Contabilidade Precisão Fiscal Ltda",
      crc: "CRC-SP-2SP098765/O-1",
      responsibleName: "Dra. Mariana Almeida",
      email: "contato@precisaofiscal.cnt.br",
      phone: "1130004500",
    },
    create: {
      name: "Contabilidade Precisão Fiscal Ltda",
      cnpj: "55667788000144",
      crc: "CRC-SP-2SP098765/O-1",
      responsibleName: "Dra. Mariana Almeida",
      address: "Rua Boa Vista, 254 - Centro, São Paulo - SP",
      email: "contato@precisaofiscal.cnt.br",
      phone: "1130004500",
    },
  });

  const accountantPasswordHash = await bcrypt.hash("123456", 10);
  const accountantUser = await prisma.user.upsert({
    where: { email: "contador@doxnira.com.br" },
    update: {
      name: "Dra. Mariana Almeida (Contadora Demo)",
      passwordHash: accountantPasswordHash,
      role: "ACCOUNTANT",
    },
    create: {
      name: "Dra. Mariana Almeida (Contadora Demo)",
      email: "contador@doxnira.com.br",
      passwordHash: accountantPasswordHash,
      role: "ACCOUNTANT",
    },
  });

  const accountantMembership = await prisma.accountantMembership.upsert({
    where: {
      officeId_userId: {
        officeId: office.id,
        userId: accountantUser.id,
      },
    },
    update: {
      role: "OWNER",
      status: "ACTIVE",
    },
    create: {
      officeId: office.id,
      userId: accountantUser.id,
      role: "OWNER",
      status: "ACTIVE",
    },
  });

  const allSevenPermissions = {
    viewFiscal: true,
    downloadXml: true,
    viewFinance: true,
    viewStock: true,
    viewClients: true,
    viewSped: true,
    viewDocuments: true,
  };

  const accountantLink = await prisma.accountantCompanyLink.upsert({
    where: {
      officeId_companyId: {
        officeId: office.id,
        companyId: company.id,
      },
    },
    update: {
      status: "ACTIVE",
      permissions: allSevenPermissions,
      revokedAt: null,
    },
    create: {
      officeId: office.id,
      companyId: company.id,
      status: "ACTIVE",
      permissions: allSevenPermissions,
    },
  });

  await prisma.accountantUserCompanyAccess.upsert({
    where: {
      membershipId_companyId: {
        membershipId: accountantMembership.id,
        companyId: company.id,
      },
    },
    update: {
      accessLevel: "FULL",
      permissions: allSevenPermissions,
      revokedAt: null,
    },
    create: {
      membershipId: accountantMembership.id,
      companyId: company.id,
      accessLevel: "FULL",
      permissions: allSevenPermissions,
    },
  });

  // 6. 3 Boletos de exemplo (ENVIADO, VENCIDO, LIQUIDADO)
  // 6.1 Boleto ENVIADO
  const boletoEnviado = await ensureBoletoWithDetails({
    companyId: company.id,
    providerId: "demo-v2-boleto-enviado",
    boletoData: {
      nfeDocumentId: notes[0].id,
      nfeNumber: notes[0].invoiceNumber,
      orderId: "PED-DEMO-1001",
      clientId: clients[0].id,
      clientName: clients[0].razaoSocial,
      clientDocument: clients[0].cnpj,
      clientEmail: clients[0].email,
      amount: 4290.0,
      dueDate: addDays(now, 5),
      issuedAt: addDays(now, -2),
      barcode: "34191000000004290001090000001001234567890123",
      digitableLine: "34191.09008 00001.001235 45678.901230 1 99990000429000",
      pixCopyPaste: "00020126580014BR.GOV.BCB.PIX0136demo-v2-boleto-enviado-4290",
      status: "ENVIADO",
      sentAt: addDays(now, -2),
      sentChannel: "email",
      interestRate: 0.033,
      fineRate: 2.0,
      instructions: "Pagável em qualquer banco até o vencimento.",
      installmentNumber: 1,
      totalInstallments: 1,
    },
    receivableData: {
      nfeDocumentId: notes[0].id,
      orderId: "PED-DEMO-1001",
      clientId: clients[0].id,
      clientName: clients[0].razaoSocial,
      description: `Boleto NF-e #${notes[0].invoiceNumber} (1/1)`,
      amount: 4290.0,
      dueDate: addDays(now, 5),
      status: "OPEN",
      settledAt: null,
      settlementMethod: null,
    },
    events: [
      {
        eventType: "CREATED",
        description: "Boleto criado e vinculado à NF-e #1001.",
        createdAt: addDays(now, -2),
      },
      {
        eventType: "ISSUED",
        description: "Boleto registrado com linha digitável e Pix Copia e Cola.",
        createdAt: addDays(now, -2),
      },
      {
        eventType: "SENT",
        description: `Boleto enviado por e-mail para ${clients[0].email}.`,
        channel: "email",
        createdAt: addDays(now, -2),
      },
    ],
  });

  // 6.2 Boleto VENCIDO
  const boletoVencido = await ensureBoletoWithDetails({
    companyId: company.id,
    providerId: "demo-v2-boleto-vencido",
    boletoData: {
      nfeDocumentId: notes[1].id,
      nfeNumber: notes[1].invoiceNumber,
      orderId: "PED-DEMO-1002",
      clientId: clients[1].id,
      clientName: clients[1].razaoSocial,
      clientDocument: clients[1].cnpj,
      clientEmail: clients[1].email,
      amount: 2370.0,
      dueDate: addDays(now, -7),
      issuedAt: addDays(now, -15),
      barcode: "34191000000002370001090000001002234567890123",
      digitableLine: "34191.09008 00001.002234 45678.901230 2 99850000237000",
      pixCopyPaste: "00020126580014BR.GOV.BCB.PIX0136demo-v2-boleto-vencido-2370",
      status: "VENCIDO",
      sentAt: addDays(now, -15),
      sentChannel: "email",
      interestRate: 0.033,
      fineRate: 2.0,
      instructions: "Após o vencimento cobrar multa de 2% e juros de 1% ao mês.",
      installmentNumber: 1,
      totalInstallments: 1,
    },
    receivableData: {
      nfeDocumentId: notes[1].id,
      orderId: "PED-DEMO-1002",
      clientId: clients[1].id,
      clientName: clients[1].razaoSocial,
      description: `Boleto NF-e #${notes[1].invoiceNumber} (1/1)`,
      amount: 2370.0,
      dueDate: addDays(now, -7),
      status: "OPEN",
      settledAt: null,
      settlementMethod: null,
    },
    events: [
      {
        eventType: "CREATED",
        description: "Boleto criado e vinculado à NF-e #1002.",
        createdAt: addDays(now, -15),
      },
      {
        eventType: "ISSUED",
        description: "Boleto emitido e registrado no banco.",
        createdAt: addDays(now, -15),
      },
      {
        eventType: "SENT",
        description: `Boleto enviado por e-mail para ${clients[1].email}.`,
        channel: "email",
        createdAt: addDays(now, -15),
      },
      {
        eventType: "OVERDUE",
        description: "Boleto vencido sem confirmação de pagamento.",
        createdAt: addDays(now, -6),
      },
    ],
  });

  // 6.3 Boleto LIQUIDADO + Receivable SETTLED + WebhookLog PROCESSED + Alert boleto_liquidado
  const boletoLiquidado = await ensureBoletoWithDetails({
    companyId: company.id,
    providerId: "demo-v2-boleto-liquidado",
    boletoData: {
      nfeDocumentId: notes[2].id,
      nfeNumber: notes[2].invoiceNumber,
      orderId: "PED-DEMO-1003",
      clientId: clients[2].id,
      clientName: clients[2].razaoSocial,
      clientDocument: clients[2].cnpj,
      clientEmail: clients[2].email,
      amount: 1900.0,
      dueDate: addDays(now, 3),
      issuedAt: addDays(now, -2),
      barcode: "34191000000001900001090000001003234567890123",
      digitableLine: "34191.09008 00001.003233 45678.901230 3 99970000190000",
      pixCopyPaste: "00020126580014BR.GOV.BCB.PIX0136demo-v2-boleto-liquidado-1900",
      status: "LIQUIDADO",
      sentAt: addDays(now, -2),
      sentChannel: "email",
      paidAt: now,
      paidAmount: 1900.0,
      settledAt: now,
      settlementMethod: "PIX_BOLETO",
      interestRate: 0.033,
      fineRate: 2.0,
      instructions: "Liquidação automática via compensação bancária.",
      installmentNumber: 1,
      totalInstallments: 1,
    },
    receivableData: {
      nfeDocumentId: notes[2].id,
      orderId: "PED-DEMO-1003",
      clientId: clients[2].id,
      clientName: clients[2].razaoSocial,
      description: `Boleto NF-e #${notes[2].invoiceNumber} (1/1)`,
      amount: 1900.0,
      dueDate: addDays(now, 3),
      status: "SETTLED",
      settledAt: now,
      settlementMethod: "PIX_BOLETO",
    },
    events: [
      {
        eventType: "CREATED",
        description: "Boleto criado e vinculado à NF-e #1003.",
        createdAt: addDays(now, -2),
      },
      {
        eventType: "ISSUED",
        description: "Boleto registrado com sucesso.",
        createdAt: addDays(now, -2),
      },
      {
        eventType: "SENT",
        description: `Boleto enviado por e-mail para ${clients[2].email}.`,
        channel: "email",
        createdAt: addDays(now, -2),
      },
      {
        eventType: "VIEWED",
        description: "Cliente visualizou o boleto e copiou o código Pix.",
        createdAt: addDays(now, -1),
      },
      {
        eventType: "PAID",
        description: "Pagamento identificado pelo provedor bancário (R$ 1.900,00).",
        createdAt: now,
      },
      {
        eventType: "SETTLED",
        description: "Boleto liquidado via webhook bancário com baixa automática no Contas a Receber.",
        createdAt: now,
      },
    ],
  });

  const webhookEventId = "evt-demo-v2-boleto-liquidado";
  const webhookLog = await prisma.webhookLog.upsert({
    where: { eventId: webhookEventId },
    update: {
      companyId: company.id,
      boletoId: boletoLiquidado.boleto.id,
      status: "PROCESSED",
      signatureValid: true,
    },
    create: {
      companyId: company.id,
      provider: "boleto_gateway",
      eventId: webhookEventId,
      eventType: "boleto_liquidado",
      boletoId: boletoLiquidado.boleto.id,
      payload: {
        eventId: webhookEventId,
        eventType: "boleto_liquidado",
        providerId: "demo-v2-boleto-liquidado",
        paidAmount: 1900.0,
        settlementMethod: "PIX_BOLETO",
      },
      signatureValid: true,
      status: "PROCESSED",
    },
  });

  const existingAlert = await prisma.alert.findFirst({
    where: {
      companyId: company.id,
      type: "boleto_liquidado",
      fiscalDocumentId: notes[2].id,
    },
  });

  let alertRecord = existingAlert;
  if (!alertRecord) {
    alertRecord = await prisma.alert.create({
      data: {
        companyId: company.id,
        fiscalDocumentId: notes[2].id,
        type: "boleto_liquidado",
        severity: "low",
        title: "Boleto liquidado automaticamente",
        message: `O boleto da NF-e #${notes[2].invoiceNumber} (${clients[2].razaoSocial}) no valor de R$ 1.900,00 foi liquidado via webhook.`,
        status: "open",
      },
    });
  }

  // 7. 2 CT-e de exemplo (TransportDocument) + 1 SPED de exemplo (SpedImportSession com divergência real)
  const cte1Key = "35261242851930000177570010000001011000001015";
  const cte2Key = "35261242851930000177570010000001021000001026";
  const cte1Xml = `<?xml version="1.0" encoding="UTF-8"?><CTe><infCte versao="4.00" Id="CTe${cte1Key}"><ide><mod>57</mod><serie>1</serie><nCT>101</nCT><CFOP>5353</CFOP></ide><emit><CNPJ>${company.cnpj}</CNPJ><xNome>${company.legalName}</xNome></emit><dest><CNPJ>${clients[0].cnpj}</CNPJ><xNome>${clients[0].razaoSocial}</xNome></dest><vPrest><vTPrest>850.00</vTPrest><vRec>850.00</vRec></vPrest></infCte></CTe>`;
  const cte2Xml = `<?xml version="1.0" encoding="UTF-8"?><CTe><infCte versao="4.00" Id="CTe${cte2Key}"><ide><mod>57</mod><serie>1</serie><nCT>102</nCT><CFOP>6353</CFOP></ide><emit><CNPJ>${company.cnpj}</CNPJ><xNome>${company.legalName}</xNome></emit><dest><CNPJ>${clients[1].cnpj}</CNPJ><xNome>${clients[1].razaoSocial}</xNome></dest><vPrest><vTPrest>1240.00</vTPrest><vRec>1240.00</vRec></vPrest></infCte></CTe>`;

  const cte1 = await prisma.transportDocument.upsert({
    where: { companyId_accessKey: { companyId: company.id, accessKey: cte1Key } },
    update: {
      number: "101",
      series: "1",
      totalAmount: 850.0,
      status: "AUTHORIZED",
    },
    create: {
      companyId: company.id,
      accessKey: cte1Key,
      number: "101",
      series: "1",
      emissionDate: addDays(now, -5),
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[0].cnpj,
      recipientName: clients[0].razaoSocial,
      totalAmount: 850.0,
      status: "AUTHORIZED",
      xmlStorageKey: `cte/${company.id}/${cte1Key}.xml`,
      rawXml: cte1Xml,
      rawXmlHash: sha256(cte1Xml),
    },
  });

  const cte2 = await prisma.transportDocument.upsert({
    where: { companyId_accessKey: { companyId: company.id, accessKey: cte2Key } },
    update: {
      number: "102",
      series: "1",
      totalAmount: 1240.0,
      status: "AUTHORIZED",
    },
    create: {
      companyId: company.id,
      accessKey: cte2Key,
      number: "102",
      series: "1",
      emissionDate: addDays(now, -3),
      issuerCnpj: company.cnpj,
      issuerName: company.legalName,
      recipientCnpj: clients[1].cnpj,
      recipientName: clients[1].razaoSocial,
      totalAmount: 1240.0,
      status: "AUTHORIZED",
      xmlStorageKey: `cte/${company.id}/${cte2Key}.xml`,
      rawXml: cte2Xml,
      rawXmlHash: sha256(cte2Xml),
    },
  });

  const sampleSpedFileName = "SPED_FISCAL_DEMO_122026.txt";
  const missingCteKey = "35261242851930000177570010000001031000001037";
  const sampleSpedContent = [
    `|0000|018|0|01122026|31122026|${company.legalName}|${company.cnpj}||SP|110042490114|3550308|||A|1|`,
    "|0001|0|",
    "|0990|2|",
    "|D001|0|",
    `|D100|1|0||57|00|1||101|${cte1Key}|03122026|03122026|0||790,00|0,00|0|790,00|790,00|0,00|0,00|0,00||`,
    "|D190|000|5353|12,00|790,00|790,00|94,80|0,00||",
    `|D100|1|0||57|00|1||103|${missingCteKey}|04122026|04122026|0||460,00|0,00|0|460,00|460,00|0,00|0,00|0,00||`,
    "|D190|000|5353|12,00|460,00|460,00|55,20|0,00||",
    "|D990|6|",
    "|9001|0|",
    "|9900|0000|1|",
    "|9900|D100|2|",
    "|9900|D190|2|",
    "|9990|5|",
    "|9999|15|",
  ].join("\n");

  const sampleDivergences = [
    {
      id: `div-val-${cte1.id}`,
      type: "VALUE_MISMATCH",
      severity: "ERROR",
      lineNumber: 5,
      d190LineNumber: 6,
      number: "101",
      series: "1",
      accessKey: cte1Key,
      spedAmount: 790.0,
      systemAmount: 850.0,
      spedCfop: "5353",
      systemCfop: "5353",
      spedAccessKey: cte1Key,
      systemAccessKey: cte1Key,
      systemCteId: cte1.id,
      emissionDate: cte1.emissionDate.toISOString(),
      message: "Divergência de valor no CT-e nº 101: SPED R$ 790.00 × Sistema R$ 850.00.",
      resolved: false,
    },
    {
      id: "div-sped-2",
      type: "MISSING_IN_SYSTEM",
      severity: "WARNING",
      lineNumber: 7,
      d190LineNumber: 8,
      number: "103",
      series: "1",
      accessKey: missingCteKey,
      spedAmount: 460.0,
      systemAmount: null,
      spedCfop: "5353",
      systemCfop: null,
      spedAccessKey: missingCteKey,
      systemAccessKey: null,
      systemCteId: null,
      emissionDate: addDays(now, -4).toISOString(),
      message: "CT-e nº 103 (linha 7) presente no SPED, mas ausente no sistema.",
      resolved: false,
    },
    {
      id: `div-sys-${cte2.id}`,
      type: "MISSING_IN_SPED",
      severity: "WARNING",
      lineNumber: null,
      d190LineNumber: null,
      number: "102",
      series: "1",
      accessKey: cte2Key,
      spedAmount: null,
      systemAmount: 1240.0,
      spedCfop: null,
      systemCfop: "6353",
      spedAccessKey: null,
      systemAccessKey: cte2Key,
      systemCteId: cte2.id,
      emissionDate: cte2.emissionDate.toISOString(),
      message: "CT-e nº 102 existe no sistema, mas falta incluir no SPED.",
      resolved: false,
    },
  ];

  let spedSession = await prisma.spedImportSession.findFirst({
    where: { companyId: company.id, fileName: sampleSpedFileName },
  });
  if (!spedSession) {
    spedSession = await prisma.spedImportSession.create({
      data: {
        companyId: company.id,
        fileName: sampleSpedFileName,
        spedType: "EFD_ICMS_IPI",
        periodLabel: "12/2026",
        cnpj: company.cnpj,
        originalContent: sampleSpedContent,
        correctedContent: null,
        totalLines: 15,
        cteCount: 2,
        divergencesJson: sampleDivergences,
        correctionLogsJson: [],
        status: "IMPORTED",
      },
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        company: { id: company.id, legalName: company.legalName, cnpj: company.cnpj },
        productsCount: products.length,
        clientsCount: clients.length,
        fiscalDocumentsCount: notes.length,
        accountantOffice: { id: office.id, name: office.name, linkId: accountantLink.id },
        accountantUser: {
          id: accountantUser.id,
          email: accountantUser.email,
          role: accountantUser.role,
          membershipId: accountantMembership.id,
        },
        boletos: [
          { id: boletoEnviado.boleto.id, status: boletoEnviado.boleto.status },
          { id: boletoVencido.boleto.id, status: boletoVencido.boleto.status },
          { id: boletoLiquidado.boleto.id, status: boletoLiquidado.boleto.status },
        ],
        ctes: [
          { id: cte1.id, number: cte1.number, totalAmount: Number(cte1.totalAmount) },
          { id: cte2.id, number: cte2.number, totalAmount: Number(cte2.totalAmount) },
        ],
        spedImportSession: {
          id: spedSession.id,
          fileName: spedSession.fileName,
          status: spedSession.status,
        },
        webhookLogId: webhookLog.id,
        alertId: alertRecord.id,
      },
      null,
      2,
    ),
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("Erro ao executar seed-demo-v2:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
