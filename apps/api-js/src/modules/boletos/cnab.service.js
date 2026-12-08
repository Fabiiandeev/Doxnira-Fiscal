import { AppError } from "../../utils/app-error.js";

export const BANK_CNAB_CATALOG = Object.freeze([
  {
    code: "001",
    name: "Banco do Brasil",
    allowedLayouts: ["240", "400"],
    defaultLayout: "240",
    defaultWallet: "17",
  },
  {
    code: "033",
    name: "Santander",
    allowedLayouts: ["240", "400"],
    defaultLayout: "240",
    defaultWallet: "101",
  },
  {
    code: "104",
    name: "Caixa Econômica Federal",
    allowedLayouts: ["240"],
    defaultLayout: "240",
    defaultWallet: "14",
  },
  {
    code: "237",
    name: "Bradesco",
    allowedLayouts: ["240", "400"],
    defaultLayout: "400",
    defaultWallet: "09",
  },
  {
    code: "341",
    name: "Itaú Unibanco",
    allowedLayouts: ["240", "400"],
    defaultLayout: "400",
    defaultWallet: "109",
  },
  {
    code: "748",
    name: "Sicredi",
    allowedLayouts: ["240", "400"],
    defaultLayout: "240",
    defaultWallet: "01",
  },
  {
    code: "756",
    name: "Sicoob",
    allowedLayouts: ["240", "400"],
    defaultLayout: "240",
    defaultWallet: "01",
  },
]);

export const BANK_CNAB_MAP = new Map(BANK_CNAB_CATALOG.map((bank) => [bank.code, bank]));

export const CNAB_OCCURRENCE_LABELS = Object.freeze({
  "02": "Entrada Confirmada / Autorizado pelo Banco",
  "03": "Entrada Rejeitada pelo Banco",
  "06": "Liquidação Normal",
  "09": "Baixa por Comando / Decurso",
  "10": "Baixa por Solicitação",
});

function digitsOnly(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function sanitizeAscii(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 .\-/]/g, " ")
    .toUpperCase();
}

function padNum(value, length) {
  const clean = digitsOnly(value);
  return clean.padStart(length, "0").slice(-length);
}

function padAlpha(value, length) {
  const clean = sanitizeAscii(value);
  return clean.padEnd(length, " ").slice(0, length);
}

function formatDateDDMMAAAA(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return "01012026";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getUTCFullYear()).padStart(4, "0");
  return `${dd}${mm}${yyyy}`;
}

function formatDateDDMMAA(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return "010126";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

function formatTimeHHMMSS(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return "120000";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}${mm}${ss}`;
}

function parseDateDDMMAAAA(str) {
  const clean = digitsOnly(str);
  if (clean.length !== 8 || clean === "00000000") return null;
  const dd = Number(clean.slice(0, 2));
  const mm = Number(clean.slice(2, 4));
  const yyyy = Number(clean.slice(4, 8));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1990) return null;
  return new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
}

function parseDateDDMMAA(str) {
  const clean = digitsOnly(str);
  if (clean.length !== 6 || clean === "000000") return null;
  const dd = Number(clean.slice(0, 2));
  const mm = Number(clean.slice(2, 4));
  const yy = Number(clean.slice(4, 6));
  const yyyy = yy >= 80 ? 1900 + yy : 2000 + yy;
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
}

function formatCents(amount, length) {
  const cents = Math.max(0, Math.round(Number(amount || 0) * 100));
  return padNum(cents, length);
}

/**
 * Valida se o banco informado existe no catálogo e aceita o layout CNAB solicitado.
 */
export function validateBankCnabLayout(bankCode, layout) {
  const code = padNum(bankCode || "001", 3);
  const bank = BANK_CNAB_MAP.get(code);
  if (!bank) {
    return {
      valid: false,
      bank: null,
      layout: String(layout || ""),
      allowedLayouts: [],
      defaultLayout: null,
      error: `Banco ${code} não suportado no catálogo CNAB. Bancos aceitos: ${BANK_CNAB_CATALOG.map((b) => `${b.code} (${b.name})`).join(", ")}.`,
    };
  }

  const normalizedLayout = String(layout || bank.defaultLayout).trim();
  if (!bank.allowedLayouts.includes(normalizedLayout)) {
    return {
      valid: false,
      bank,
      layout: normalizedLayout,
      allowedLayouts: bank.allowedLayouts,
      defaultLayout: bank.defaultLayout,
      error: `${bank.name} (${bank.code}) aceita apenas layout CNAB ${bank.allowedLayouts.join("/")} (recebido: CNAB ${normalizedLayout}).`,
    };
  }

  return {
    valid: true,
    bank,
    layout: normalizedLayout,
    allowedLayouts: bank.allowedLayouts,
    defaultLayout: bank.defaultLayout,
    error: null,
  };
}

export function assertBankCnabLayout(bankCode, layout) {
  const check = validateBankCnabLayout(bankCode, layout);
  if (!check.valid) {
    throw new AppError(check.error, "INVALID_BANK_CNAB_LAYOUT", 422);
  }
  return check;
}

/**
 * Calcula dígito verificador Módulo 11 (pesos 2..9) para Nosso Número bancário.
 */
export function computeMod11NossoNumeroDv(digits) {
  const clean = digitsOnly(digits);
  let sum = 0;
  let weight = 2;
  for (let i = clean.length - 1; i >= 0; i -= 1) {
    sum += Number(clean[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  const dv = 11 - rem;
  if (dv === 10 || dv === 11) return "0";
  return String(dv);
}

/**
 * Gera Nosso Número sequencial + dígito verificador Módulo 11.
 */
export function generateNossoNumero(bankCode = "001", seq = 1) {
  const code = padNum(bankCode, 3);
  const safeSeq = Math.max(1, Number.parseInt(String(seq || 1), 10) || 1);
  const baseLength = code === "001" ? 10 : code === "104" ? 15 : 11;
  const nossoNumero = padNum(safeSeq, baseLength);
  const dv = computeMod11NossoNumeroDv(`${code}${nossoNumero}`);
  return {
    bankCode: code,
    nossoNumero,
    dv,
    formatted: `${nossoNumero}-${dv}`,
  };
}

function assertExactLineLength(line, expectedLength, label) {
  if (line.length !== expectedLength) {
    throw new Error(`CNAB ${expectedLength} linha inválida (${label}): esperado ${expectedLength}, obtido ${line.length}`);
  }
  return line;
}

/**
 * Gera arquivo de remessa CNAB 240 (.REM) com exatamente 240 caracteres por linha.
 * Estrutura: Header Arquivo (0), Header Lote (1), Segmentos P e Q por boleto, Trailer Lote (5), Trailer Arquivo (9).
 */
export function generateCnab240Remessa({ config = {}, company = {}, boletos = [], sequenceNumber = 1 } = {}) {
  const bankCode = padNum(config.bankCode || "001", 3);
  const bankInfo = BANK_CNAB_MAP.get(bankCode);
  const bankName = config.bankName || bankInfo?.name || "BANCO CONVENIADO";
  const now = new Date();
  const cnpj = padNum(company.cnpj || "00000000000191", 14);
  const companyName = company.legalName || company.tradeName || "EMPRESA BENEFICIARIA";
  const agency = padNum(config.agency || "0001", 5);
  const account = padNum(config.account || "000001", 12);
  const accountDv = padAlpha(config.accountDv || "0", 1);
  const agreement = padAlpha(config.agreement || config.beneficiaryCode || "000001", 20);
  const wallet = padNum(config.wallet || bankInfo?.defaultWallet || "17", 2);
  const seqNum = Math.max(1, Number(sequenceNumber || 1));

  const lines = [];

  // 1. Header de Arquivo (Tipo 0) — 240 chars
  const headerArquivo =
    bankCode +                          // 001-003 (3)
    "0000" +                            // 004-007 (4) Lote
    "0" +                               // 008-008 (1) Tipo registro
    padAlpha("", 9) +                   // 009-017 (9) Uso FEBRABAN
    "2" +                               // 018-018 (1) Tipo inscrição CNPJ
    cnpj +                              // 019-032 (14) CNPJ
    agreement +                         // 033-052 (20) Convênio
    agency +                            // 053-057 (5) Agência
    " " +                               // 058-058 (1) DV Agência
    account +                           // 059-070 (12) Conta
    accountDv +                         // 071-071 (1) DV Conta
    " " +                               // 072-072 (1) DV Ag/Conta
    padAlpha(companyName, 30) +         // 073-102 (30) Nome empresa
    padAlpha(bankName, 30) +            // 103-132 (30) Nome banco
    padAlpha("", 10) +                  // 133-142 (10) Uso FEBRABAN
    "1" +                               // 143-143 (1) Código remessa
    formatDateDDMMAAAA(now) +           // 144-151 (8) Data geração
    formatTimeHHMMSS(now) +             // 152-157 (6) Hora geração
    padNum(seqNum, 6) +                 // 158-163 (6) NSA
    "103" +                             // 164-166 (3) Versão layout
    "00000" +                           // 167-171 (5) Densidade
    padAlpha("", 20) +                  // 172-191 (20) Reservado banco
    padAlpha("NS-FISCAL", 20) +         // 192-211 (20) Reservado empresa
    padAlpha("", 29);                   // 212-240 (29) Uso FEBRABAN
  lines.push(assertExactLineLength(headerArquivo, 240, "Header Arquivo"));

  // 2. Header de Lote (Tipo 1) — 240 chars
  const headerLote =
    bankCode +                          // 001-003 (3)
    "0001" +                            // 004-007 (4) Lote 1
    "1" +                               // 008-008 (1) Tipo registro
    "R" +                               // 009-009 (1) Remessa
    "01" +                              // 010-011 (2) Cobrança
    "  " +                              // 012-013 (2) Uso FEBRABAN
    "060" +                             // 014-016 (3) Versão layout lote
    " " +                               // 017-017 (1) Uso FEBRABAN
    "2" +                               // 018-018 (1) Tipo inscrição CNPJ
    padNum(cnpj, 15) +                  // 019-033 (15) CNPJ
    agreement +                         // 034-053 (20) Convênio
    agency +                            // 054-058 (5) Agência
    " " +                               // 059-059 (1) DV Agência
    account +                           // 060-071 (12) Conta
    accountDv +                         // 072-072 (1) DV Conta
    " " +                               // 073-073 (1) DV Ag/Conta
    padAlpha(companyName, 30) +         // 074-103 (30) Nome empresa
    padAlpha("", 40) +                  // 104-143 (40) Mensagem 1
    padAlpha("", 40) +                  // 144-183 (40) Mensagem 2
    padNum(seqNum, 8) +                 // 184-191 (8) Número remessa
    formatDateDDMMAAAA(now) +           // 192-199 (8) Data gravação
    "00000000" +                        // 200-207 (8) Data crédito
    padAlpha("", 33);                   // 208-240 (33) Uso FEBRABAN
  lines.push(assertExactLineLength(headerLote, 240, "Header Lote"));

  let lotSeq = 0;
  let totalAmount = 0;

  for (let idx = 0; idx < boletos.length; idx += 1) {
    const b = boletos[idx];
    totalAmount += Number(b.amount || 0);
    const nn = b.nossoNumero
      ? padNum(b.nossoNumero, 11)
      : generateNossoNumero(bankCode, idx + 1).nossoNumero.padStart(11, "0").slice(-11);
    const nnDv = b.nossoNumeroDv || computeMod11NossoNumeroDv(`${bankCode}${nn}`);
    const docNumber = padAlpha(b.nfeNumber || b.providerId || b.id?.slice(0, 15) || String(idx + 1), 15);
    const clientDoc = digitsOnly(b.clientDocument || "");
    const isCnpj = clientDoc.length > 11;

    // Segmento P — 240 chars
    lotSeq += 1;
    const segP =
      bankCode +                                    // 001-003 (3)
      "0001" +                                      // 004-007 (4) Lote
      "3" +                                         // 008-008 (1) Detalhe
      padNum(lotSeq, 5) +                           // 009-013 (5) Sequencial lote
      "P" +                                         // 014-014 (1) Segmento P
      " " +                                         // 015-015 (1) Uso FEBRABAN
      "01" +                                        // 016-017 (2) Entrada de títulos
      agency +                                      // 018-022 (5) Agência
      " " +                                         // 023-023 (1) DV Agência
      account +                                     // 024-035 (12) Conta
      accountDv +                                   // 036-036 (1) DV Conta
      " " +                                         // 037-037 (1) DV Ag/Conta
      padAlpha(`${nn}${nnDv}`, 20) +                // 038-057 (20) Nosso Número
      wallet.slice(0, 1) +                          // 058-058 (1) Carteira
      "1" +                                         // 059-059 (1) Cadastramento registrada
      "1" +                                         // 060-060 (1) Tipo documento
      "2" +                                         // 061-061 (1) Emissão boleto cliente
      "2" +                                         // 062-062 (1) Distribuição cliente
      docNumber +                                   // 063-077 (15) Número documento
      formatDateDDMMAAAA(b.dueDate) +               // 078-085 (8) Vencimento
      formatCents(b.amount, 15) +                   // 086-100 (15) Valor nominal
      "00000" +                                     // 101-105 (5) Agência cobradora
      " " +                                         // 106-106 (1) DV agência cobradora
      "02" +                                        // 107-108 (2) Espécie DM
      "N" +                                         // 109-109 (1) Aceite
      formatDateDDMMAAAA(b.issuedAt || now) +       // 110-117 (8) Data emissão
      "3" +                                         // 118-118 (1) Código juros (isento)
      "00000000" +                                  // 119-126 (8) Data juros
      padNum(0, 15) +                               // 127-141 (15) Juros mora
      "0" +                                         // 142-142 (1) Código desconto
      "00000000" +                                  // 143-150 (8) Data desconto
      padNum(0, 15) +                               // 151-165 (15) Valor desconto
      padNum(0, 15) +                               // 166-180 (15) Valor IOF
      padNum(0, 15) +                               // 181-195 (15) Valor abatimento
      padAlpha(b.id || nn, 25) +                    // 196-220 (25) Identificação título empresa
      "3" +                                         // 221-221 (1) Não protestar
      "00" +                                        // 222-223 (2) Prazo protesto
      "1" +                                         // 224-224 (1) Baixar/devolver
      "060" +                                       // 225-227 (3) Prazo baixa
      "09" +                                        // 228-229 (2) Moeda BRL
      padNum(0, 10) +                               // 230-239 (10) Número contrato
      " ";                                          // 240-240 (1) Uso FEBRABAN
    lines.push(assertExactLineLength(segP, 240, `Segmento P #${idx + 1}`));

    // Segmento Q — 240 chars
    lotSeq += 1;
    const segQ =
      bankCode +                                    // 001-003 (3)
      "0001" +                                      // 004-007 (4) Lote
      "3" +                                         // 008-008 (1) Detalhe
      padNum(lotSeq, 5) +                           // 009-013 (5) Sequencial lote
      "Q" +                                         // 014-014 (1) Segmento Q
      " " +                                         // 015-015 (1) Uso FEBRABAN
      "01" +                                        // 016-017 (2) Movimento
      (isCnpj ? "2" : "1") +                        // 018-018 (1) Tipo inscrição pagador
      padNum(clientDoc || "00000000000", 15) +      // 019-033 (15) CPF/CNPJ pagador
      padAlpha(b.clientName || "PAGADOR", 40) +     // 034-073 (40) Nome pagador
      padAlpha("ENDERECO CADASTRADO", 40) +         // 074-113 (40) Endereço
      padAlpha("CENTRO", 15) +                      // 114-128 (15) Bairro
      "01001000" +                                  // 129-136 (8) CEP
      padAlpha(company.city || "SAO PAULO", 15) +   // 137-151 (15) Cidade
      padAlpha(company.uf || "SP", 2) +             // 152-153 (2) UF
      "0" +                                         // 154-154 (1) Tipo sacador avalista
      padNum(0, 15) +                               // 155-169 (15) Inscrição sacador
      padAlpha("", 40) +                            // 170-209 (40) Nome sacador
      "000" +                                       // 210-212 (3) Banco correspondente
      padAlpha("", 20) +                            // 213-232 (20) Nosso número banco corr
      padAlpha("", 8);                              // 233-240 (8) Uso FEBRABAN
    lines.push(assertExactLineLength(segQ, 240, `Segmento Q #${idx + 1}`));
  }

  // 3. Trailer de Lote (Tipo 5) — 240 chars
  const lotRecordCount = lotSeq + 2; // Header Lote + Detalhes + Trailer Lote
  const trailerLote =
    bankCode +                          // 001-003 (3)
    "0001" +                            // 004-007 (4) Lote
    "5" +                               // 008-008 (1) Trailer lote
    padAlpha("", 9) +                   // 009-017 (9) Uso FEBRABAN
    padNum(lotRecordCount, 6) +         // 018-023 (6) Qtde registros lote
    padNum(boletos.length, 6) +         // 024-029 (6) Qtde títulos cobrança simples
    formatCents(totalAmount, 17) +      // 030-046 (17) Valor total títulos
    padNum(0, 6) +                      // 047-052 (6) Qtde vinculada
    padNum(0, 17) +                     // 053-069 (17) Valor vinculada
    padNum(0, 6) +                      // 070-075 (6) Qtde caucionada
    padNum(0, 17) +                     // 076-092 (17) Valor caucionada
    padNum(0, 6) +                      // 093-098 (6) Qtde descontada
    padNum(0, 17) +                     // 099-115 (17) Valor descontada
    padAlpha("", 8) +                   // 116-123 (8) Aviso lançamento
    padAlpha("", 117);                  // 124-240 (117) Uso FEBRABAN
  lines.push(assertExactLineLength(trailerLote, 240, "Trailer Lote"));

  // 4. Trailer de Arquivo (Tipo 9) — 240 chars
  const totalLines = lines.length + 1;
  const trailerArquivo =
    bankCode +                          // 001-003 (3)
    "9999" +                            // 004-007 (4) Lote
    "9" +                               // 008-008 (1) Trailer arquivo
    padAlpha("", 9) +                   // 009-017 (9) Uso FEBRABAN
    padNum(1, 6) +                      // 018-023 (6) Qtde lotes
    padNum(totalLines, 6) +             // 024-029 (6) Qtde registros arquivo
    padNum(0, 6) +                      // 030-035 (6) Qtde contas conciliação
    padAlpha("", 205);                  // 036-240 (205) Uso FEBRABAN
  lines.push(assertExactLineLength(trailerArquivo, 240, "Trailer Arquivo"));

  const fileName = `CB${formatDateDDMMAA(now)}_${bankCode}_240_${padNum(seqNum, 4)}.REM`;
  return {
    layout: "240",
    bankCode,
    sequenceNumber: seqNum,
    fileName,
    lineLength: 240,
    linesCount: lines.length,
    boletosCount: boletos.length,
    content: lines.join("\r\n"),
  };
}

/**
 * Gera arquivo de remessa CNAB 400 (.REM) com exatamente 400 caracteres por linha.
 * Estrutura: Header (0), Detalhe (1) por boleto, Trailer (9).
 */
export function generateCnab400Remessa({ config = {}, company = {}, boletos = [], sequenceNumber = 1 } = {}) {
  const bankCode = padNum(config.bankCode || "237", 3);
  const bankInfo = BANK_CNAB_MAP.get(bankCode);
  const bankName = config.bankName || bankInfo?.name || "BANCO CONVENIADO";
  const now = new Date();
  const cnpj = padNum(company.cnpj || "00000000000191", 14);
  const companyName = company.legalName || company.tradeName || "EMPRESA BENEFICIARIA";
  const agency = padNum(config.agency || "0001", 4);
  const account = padNum(config.account || "000001", 8);
  const accountDv = padAlpha(config.accountDv || "0", 1);
  const beneficiaryCode = padAlpha(config.beneficiaryCode || config.agreement || `${agency}${account}`, 20);
  const wallet = padNum(config.wallet || bankInfo?.defaultWallet || "09", 3);
  const seqNum = Math.max(1, Number(sequenceNumber || 1));

  const lines = [];
  let lineSeq = 1;

  // 1. Header (Tipo 0) — 400 chars
  const header =
    "0" +                               // 001-001 (1)
    "1" +                               // 002-002 (1) Remessa
    padAlpha("REMESSA", 7) +            // 003-009 (7)
    "01" +                              // 010-011 (2) Cobrança
    padAlpha("COBRANCA", 15) +          // 012-026 (15)
    beneficiaryCode +                   // 027-046 (20) Código empresa
    padAlpha(companyName, 30) +         // 047-076 (30) Nome empresa
    bankCode +                          // 077-079 (3) Código banco
    padAlpha(bankName, 15) +            // 080-094 (15) Nome banco
    formatDateDDMMAA(now) +             // 095-100 (6) Data gravação
    padAlpha("", 8) +                   // 101-108 (8) Brancos
    "MX" +                              // 109-110 (2) Identificação sistema
    padNum(seqNum, 7) +                 // 111-117 (7) Sequencial remessa
    padAlpha("", 277) +                 // 118-394 (277) Brancos
    padNum(lineSeq, 6);                 // 395-400 (6) Sequencial linha
  lines.push(assertExactLineLength(header, 400, "Header CNAB 400"));

  // 2. Detalhes (Tipo 1) — 400 chars
  for (let idx = 0; idx < boletos.length; idx += 1) {
    const b = boletos[idx];
    lineSeq += 1;
    const nn = b.nossoNumero
      ? padNum(b.nossoNumero, 11)
      : generateNossoNumero(bankCode, idx + 1).nossoNumero.padStart(11, "0").slice(-11);
    const nnDv = b.nossoNumeroDv || computeMod11NossoNumeroDv(`${bankCode}${nn}`);
    const clientDoc = digitsOnly(b.clientDocument || "");
    const isCnpj = clientDoc.length > 11;

    const detail =
      "1" +                                         // 001-001 (1) Tipo registro
      "02" +                                        // 002-003 (2) Tipo inscrição empresa (CNPJ)
      cnpj +                                        // 004-017 (14) CNPJ empresa
      "000" +                                       // 018-020 (3) Zeros
      wallet +                                      // 021-023 (3) Carteira
      padNum(agency, 5) +                           // 024-028 (5) Agência
      padNum(account, 8) +                          // 029-036 (8) Conta
      accountDv +                                   // 037-037 (1) DV conta
      padAlpha(b.id || nn, 25) +                    // 038-062 (25) Controle participante
      bankCode +                                    // 063-065 (3) Código banco
      "00000" +                                     // 066-070 (5) Multa/zeros
      nn +                                          // 071-081 (11) Nosso Número
      padAlpha(nnDv, 1) +                           // 082-082 (1) DV Nosso Número
      padNum(0, 10) +                               // 083-092 (10) Desconto bonificação
      "2" +                                         // 093-093 (1) Condição emissão
      "N" +                                         // 094-094 (1) Débito automático
      padAlpha("", 14) +                            // 095-108 (14) Brancos
      "01" +                                        // 109-110 (2) Ocorrência 01 = Remessa
      padAlpha(b.nfeNumber || String(idx + 1), 10) +// 111-120 (10) Número documento
      formatDateDDMMAA(b.dueDate) +                 // 121-126 (6) Vencimento
      formatCents(b.amount, 13) +                   // 127-139 (13) Valor título
      "000" +                                       // 140-142 (3) Banco encarregado
      "00000" +                                     // 143-147 (5) Agência depositária
      "01" +                                        // 148-149 (2) Espécie DM
      "N" +                                         // 150-150 (1) Aceite
      formatDateDDMMAA(b.issuedAt || now) +         // 151-156 (6) Data emissão
      "00" +                                        // 157-158 (2) Instrução 1
      "00" +                                        // 159-160 (2) Instrução 2
      padNum(0, 13) +                               // 161-173 (13) Juros por dia
      "000000" +                                    // 174-179 (6) Data desconto
      padNum(0, 13) +                               // 180-192 (13) Valor desconto
      padNum(0, 13) +                               // 193-205 (13) Valor IOF
      padNum(0, 13) +                               // 206-218 (13) Abatimento
      (isCnpj ? "02" : "01") +                      // 219-220 (2) Tipo inscrição pagador
      padNum(clientDoc || "00000000000", 14) +      // 221-234 (14) CPF/CNPJ pagador
      padAlpha(b.clientName || "PAGADOR", 40) +     // 235-274 (40) Nome pagador
      padAlpha("ENDERECO CADASTRADO", 40) +         // 275-314 (40) Endereço pagador
      padAlpha("", 12) +                            // 315-326 (12) 1a mensagem
      "01001000" +                                  // 327-334 (8) CEP
      padAlpha("", 60) +                            // 335-394 (60) Sacador / 2a mensagem
      padNum(lineSeq, 6);                           // 395-400 (6) Sequencial linha
    lines.push(assertExactLineLength(detail, 400, `Detalhe CNAB 400 #${idx + 1}`));
  }

  // 3. Trailer (Tipo 9) — 400 chars
  lineSeq += 1;
  const trailer =
    "9" +                               // 001-001 (1)
    padAlpha("", 393) +                 // 002-394 (393) Brancos
    padNum(lineSeq, 6);                 // 395-400 (6) Sequencial linha
  lines.push(assertExactLineLength(trailer, 400, "Trailer CNAB 400"));

  const fileName = `CB${formatDateDDMMAA(now)}_${bankCode}_400_${padNum(seqNum, 4)}.REM`;
  return {
    layout: "400",
    bankCode,
    sequenceNumber: seqNum,
    fileName,
    lineLength: 400,
    linesCount: lines.length,
    boletosCount: boletos.length,
    content: lines.join("\r\n"),
  };
}

/**
 * Gera um arquivo .RET sintético válido (CNAB 240 ou 400) para testes de retorno bancário.
 */
export function generateSampleCnabRetorno({
  config = {},
  company = {},
  boletos = [],
  occurrenceCode = "02",
  sequenceNumber = 1,
} = {}) {
  const layout = String(config.cnabLayout || "240");
  const bankCode = padNum(config.bankCode || "001", 3);
  const bankInfo = BANK_CNAB_MAP.get(bankCode);
  const bankName = config.bankName || bankInfo?.name || "BANCO CONVENIADO";
  const now = new Date();
  const cnpj = padNum(company.cnpj || "00000000000191", 14);
  const companyName = company.legalName || company.tradeName || "EMPRESA BENEFICIARIA";
  const occ = padNum(occurrenceCode || "02", 2);
  const seqNum = Math.max(1, Number(sequenceNumber || 1));

  if (layout === "400") {
    const lines = [];
    let lineSeq = 1;
    const header =
      "0" +
      "2" +
      padAlpha("RETORNO", 7) +
      "01" +
      padAlpha("COBRANCA", 15) +
      padAlpha(config.beneficiaryCode || "000001", 20) +
      padAlpha(companyName, 30) +
      bankCode +
      padAlpha(bankName, 15) +
      formatDateDDMMAA(now) +
      padAlpha("", 8) +
      "MX" +
      padNum(seqNum, 7) +
      padAlpha("", 277) +
      padNum(lineSeq, 6);
    lines.push(assertExactLineLength(header, 400, "Retorno 400 Header"));

    for (let i = 0; i < boletos.length; i += 1) {
      const b = boletos[i];
      lineSeq += 1;
      const nn = padNum(b.nossoNumero || i + 1, 11);
      const nnDv = padAlpha(b.nossoNumeroDv || "0", 1);
      const protocol = `RET400${padNum(seqNum, 4)}${padNum(i + 1, 4)}`;
      const rejReason = occ === "03" ? "REJEICAO DADOS PAGADOR" : "";
      const detail =
        "1" +
        "02" +
        cnpj +
        padAlpha("", 20) +
        padAlpha(b.id || nn, 25) +
        padAlpha("", 8) +
        nn +                              // 071-081 (11) Nosso Numero
        nnDv +                            // 082-082 (1) DV
        padAlpha("", 26) +                // 083-108 (26)
        occ +                             // 109-110 (2) Ocorrência
        formatDateDDMMAA(now) +           // 111-116 (6) Data ocorrência
        padAlpha(protocol, 10) +          // 117-126 (10) Protocolo/Documento
        padAlpha("", 26) +                // 127-152 (26)
        formatCents(b.amount, 13) +       // 153-165 (13) Valor título
        padAlpha("", 88) +                // 166-253 (88)
        formatCents(occ === "06" ? b.amount : 0, 13) + // 254-266 (13) Valor pago
        padAlpha("", 51) +                // 267-317 (51)
        padAlpha(rejReason, 30) +         // 318-347 (30) Motivo rejeição
        padAlpha("", 47) +                // 348-394 (47)
        padNum(lineSeq, 6);               // 395-400 (6)
      lines.push(assertExactLineLength(detail, 400, `Retorno 400 Detalhe #${i + 1}`));
    }

    lineSeq += 1;
    const trailer = "9" + padAlpha("", 393) + padNum(lineSeq, 6);
    lines.push(assertExactLineLength(trailer, 400, "Retorno 400 Trailer"));

    return {
      layout: "400",
      bankCode,
      fileName: `RET${formatDateDDMMAA(now)}_${bankCode}_400_${padNum(seqNum, 4)}.RET`,
      content: lines.join("\r\n"),
    };
  }

  // CNAB 240 Retorno
  const lines = [];
  const headerArq =
    bankCode +
    "0000" +
    "0" +
    padAlpha("", 9) +
    "2" +
    cnpj +
    padAlpha(config.agreement || "000001", 20) +
    padNum(config.agency || "0001", 5) +
    " " +
    padNum(config.account || "000001", 12) +
    padAlpha(config.accountDv || "0", 1) +
    " " +
    padAlpha(companyName, 30) +
    padAlpha(bankName, 30) +
    padAlpha("", 10) +
    "2" + // Retorno
    formatDateDDMMAAAA(now) +
    formatTimeHHMMSS(now) +
    padNum(seqNum, 6) +
    "103" +
    "00000" +
    padAlpha("", 69);
  lines.push(assertExactLineLength(headerArq, 240, "Retorno 240 Header Arquivo"));

  const headerLote =
    bankCode +
    "0001" +
    "1" +
    "T" +
    "01" +
    "  " +
    "060" +
    " " +
    "2" +
    padNum(cnpj, 15) +
    padAlpha(config.agreement || "000001", 20) +
    padNum(config.agency || "0001", 5) +
    " " +
    padNum(config.account || "000001", 12) +
    padAlpha(config.accountDv || "0", 1) +
    " " +
    padAlpha(companyName, 30) +
    padAlpha("", 80) +
    padNum(seqNum, 8) +
    formatDateDDMMAAAA(now) +
    formatDateDDMMAAAA(now) +
    padAlpha("", 33);
  lines.push(assertExactLineLength(headerLote, 240, "Retorno 240 Header Lote"));

  let lotSeq = 0;
  for (let i = 0; i < boletos.length; i += 1) {
    const b = boletos[i];
    const nn = padNum(b.nossoNumero || i + 1, 11);
    const nnDv = padAlpha(b.nossoNumeroDv || "0", 1);
    const protocol = `PROT240${padNum(seqNum, 4)}${padNum(i + 1, 4)}`;
    const rejReason = occ === "03" ? "03REJEICAO" : "";

    lotSeq += 1;
    const segT =
      bankCode +
      "0001" +
      "3" +
      padNum(lotSeq, 5) +
      "T" +
      " " +
      occ +                             // 016-017 (2) Código movimento retorno
      padNum(config.agency || "0001", 5) +
      " " +
      padNum(config.account || "000001", 12) +
      padAlpha(config.accountDv || "0", 1) +
      " " +
      padAlpha(`${nn}${nnDv}`, 20) +    // 038-057 (20) Nosso Número
      "1" +
      padAlpha(protocol, 15) +          // 059-073 (15) Protocolo / Documento
      formatDateDDMMAAAA(b.dueDate) +
      formatCents(b.amount, 15) +
      padAlpha("", 117) +
      padAlpha(rejReason, 10) +         // 214-223 (10) Motivos rejeição
      padAlpha("", 17);
    lines.push(assertExactLineLength(segT, 240, `Retorno 240 Segmento T #${i + 1}`));

    lotSeq += 1;
    const segU =
      bankCode +
      "0001" +
      "3" +
      padNum(lotSeq, 5) +
      "U" +
      " " +
      occ +
      padNum(0, 60) +                   // 018-077 (60) Juros/desconto/abatimento/IOF
      formatCents(occ === "06" ? b.amount : 0, 15) + // 078-092 (15) Valor pago
      formatCents(occ === "06" ? b.amount : 0, 15) + // 093-107 (15) Valor líquido creditado
      padNum(0, 30) +                   // 108-137 (30) Outras despesas/créditos
      formatDateDDMMAAAA(now) +         // 138-145 (8) Data ocorrência
      formatDateDDMMAAAA(now) +         // 146-153 (8) Data efetivação crédito
      padAlpha("", 87);
    lines.push(assertExactLineLength(segU, 240, `Retorno 240 Segmento U #${i + 1}`));
  }

  const trailerLote =
    bankCode +
    "0001" +
    "5" +
    padAlpha("", 9) +
    padNum(lotSeq + 2, 6) +
    padAlpha("", 217);
  lines.push(assertExactLineLength(trailerLote, 240, "Retorno 240 Trailer Lote"));

  const trailerArq =
    bankCode +
    "9999" +
    "9" +
    padAlpha("", 9) +
    padNum(1, 6) +
    padNum(lines.length + 1, 6) +
    padAlpha("", 211);
  lines.push(assertExactLineLength(trailerArq, 240, "Retorno 240 Trailer Arquivo"));

  return {
    layout: "240",
    bankCode,
    fileName: `RET${formatDateDDMMAA(now)}_${bankCode}_240_${padNum(seqNum, 4)}.RET`,
    content: lines.join("\r\n"),
  };
}

/**
 * Detecta automaticamente layout CNAB 240 ou 400 e interpreta ocorrências de retorno bancário:
 * - 02: Entrada Confirmada / Autorizado
 * - 03: Entrada Rejeitada
 * - 06: Liquidação
 * - 09 / 10: Baixa
 */
export function parseCnabRetorno(content) {
  const raw = String(content || "");
  const lines = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new AppError("Arquivo de retorno CNAB vazio ou incompleto.", "CNAB_RET_INVALID", 422);
  }

  const firstLen = lines[0].length;
  let layout = null;
  if (firstLen === 240) layout = "240";
  else if (firstLen === 400) layout = "400";
  else {
    throw new AppError(
      `Layout CNAB não reconhecido: linha 1 possui ${firstLen} caracteres (esperado 240 ou 400).`,
      "CNAB_RET_UNSUPPORTED_LAYOUT",
      422,
    );
  }

  const bankCode = layout === "240" ? lines[0].slice(0, 3) : lines[0].slice(76, 79);
  const sequenceNumber =
    layout === "240"
      ? Number.parseInt(lines[0].slice(157, 163), 10) || 1
      : Number.parseInt(lines[0].slice(110, 117), 10) || 1;

  const occurrences = [];

  if (layout === "240") {
    let pendingT = null;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const regType = line[7];
      const segCode = line[13];

      if (regType === "3" && segCode === "T") {
        const occCode = line.slice(15, 17).trim();
        const rawNossoNumero = line.slice(37, 57).trim();
        const nossoNumeroDigits = digitsOnly(rawNossoNumero);
        const nossoNumero = nossoNumeroDigits.length > 1 ? nossoNumeroDigits.slice(0, -1) : nossoNumeroDigits;
        const protocol = line.slice(58, 73).trim() || `CNAB240-${sequenceNumber}-${i + 1}`;
        const rejectionRaw = line.slice(213, 223).trim();

        pendingT = {
          lineNumber: i + 1,
          nossoNumero,
          rawNossoNumero,
          occurrenceCode: occCode,
          occurrenceLabel: CNAB_OCCURRENCE_LABELS[occCode] || `Ocorrência ${occCode}`,
          paidAmount: 0,
          occurredAt: new Date(),
          protocol,
          rejectionReason: occCode === "03" ? (rejectionRaw || "Entrada rejeitada pelo banco (ocorrência 03)") : null,
        };
      } else if (regType === "3" && segCode === "U" && pendingT) {
        const paidCents = Number.parseInt(digitsOnly(line.slice(77, 92)) || "0", 10);
        const occDate = parseDateDDMMAAAA(line.slice(137, 145)) || new Date();
        pendingT.paidAmount = Math.round(paidCents) / 100;
        pendingT.occurredAt = occDate;
        occurrences.push(pendingT);
        pendingT = null;
      }
    }
    if (pendingT) {
      occurrences.push(pendingT);
    }
  } else {
    // CNAB 400
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line[0] !== "1") continue;
      const nossoNumero = digitsOnly(line.slice(70, 81));
      const occCode = line.slice(108, 110).trim();
      const occDate = parseDateDDMMAA(line.slice(110, 116)) || new Date();
      const protocol = line.slice(116, 126).trim() || `CNAB400-${sequenceNumber}-${i + 1}`;
      const paidCents = Number.parseInt(digitsOnly(line.slice(253, 266)) || "0", 10);
      const rejectionRaw = line.slice(317, 347).trim();

      occurrences.push({
        lineNumber: i + 1,
        nossoNumero,
        rawNossoNumero: line.slice(70, 82).trim(),
        occurrenceCode: occCode,
        occurrenceLabel: CNAB_OCCURRENCE_LABELS[occCode] || `Ocorrência ${occCode}`,
        paidAmount: Math.round(paidCents) / 100,
        occurredAt: occDate,
        protocol,
        rejectionReason: occCode === "03" ? (rejectionRaw || "Entrada rejeitada pelo banco (ocorrência 03)") : null,
      });
    }
  }

  return {
    layout,
    bankCode,
    sequenceNumber,
    linesCount: lines.length,
    occurrences,
  };
}
