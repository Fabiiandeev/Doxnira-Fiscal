import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";

export const CONSTRUCOES_VALIDAS = Object.freeze([
  "Cimentada",
  "Strobel",
  "Cimentada/Strobel",
  "Blake",
  "Goodyear",
  "Vulcanizada",
  "Injecao",
]);

export const COMPLEXIDADES_BANCA = Object.freeze(["simples", "medio", "complexo"]);

export const ETAPAS_PRODUCAO = Object.freeze([
  "corte",
  "pesponto",
  "montagem",
  "acabamento",
  "expedicao",
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RASTER_EXT_REGEX = /\.(jpe?g|png)(\?.*)?$/i;
const VECTOR_EXT_REGEX = /\.(ai|eps|svg)(\?.*)?$/i;

export function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function round4(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

export function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

export function assertUuid(value, fieldName = "id") {
  if (!value || !UUID_REGEX.test(String(value))) {
    throw new AppError(`Identificador inválido para ${fieldName}.`, "INVALID_UUID", 422, [], {
      field: fieldName,
    });
  }
  return String(value);
}

export function slugifyCode(value, maxLen = 16) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase()
    .slice(0, maxLen);
}

export function generateEan13(seed) {
  let hash = 0;
  const text = String(seed || Date.now());
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000000000;
  }
  const base12 = `789${String(Math.abs(hash)).padStart(9, "0").slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export function isValidPantone(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  return (
    /(TCX|TPG|TPX)/i.test(text) ||
    /^PANTONE\s+[A-Z0-9-]+/i.test(text) ||
    /^\d{2}-\d{4}(\s+[A-Z]+)?$/i.test(text)
  );
}

export function normalizeConstrucao(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (text.toLowerCase() === "injeção" || text.toLowerCase() === "injecao") {
    return "Injecao";
  }
  const match = CONSTRUCOES_VALIDAS.find((item) => item.toLowerCase() === text.toLowerCase());
  return match || "";
}

export function validateModelPayload(body) {
  const nomeModelo = String(body?.nomeModelo || "").trim();
  const corNome = String(body?.corNome || "").trim();
  const corPantone = String(body?.corPantone || "").trim();
  const formaId = String(body?.formaId || "").trim();
  const construcao = normalizeConstrucao(body?.construcao);
  const toleranciaDeltaE =
    body?.toleranciaDeltaE === undefined || body?.toleranciaDeltaE === null || body?.toleranciaDeltaE === ""
      ? 1.5
      : Number(body.toleranciaDeltaE);
  const baseTamanho = Number(body?.baseTamanho);
  const gradeInicio = Number(body?.gradeInicio);
  const gradeFim = Number(body?.gradeFim);

  if (
    !Number.isInteger(gradeInicio) ||
    !Number.isInteger(gradeFim) ||
    gradeInicio <= 0 ||
    gradeFim < gradeInicio
  ) {
    throw new AppError(
      "Grade de numeração obrigatória (gradeInicio > 0 e gradeFim >= gradeInicio). Modelo não salvo.",
      "GRADE_REQUIRED",
      422,
      [],
      { field: "gradeInicio" },
    );
  }

  if (!nomeModelo) {
    throw new AppError("Nome do modelo é obrigatório.", "MODEL_NAME_REQUIRED", 422, [], {
      field: "nomeModelo",
    });
  }
  if (!corNome) {
    throw new AppError("Nome da cor é obrigatório.", "COLOR_NAME_REQUIRED", 422, [], {
      field: "corNome",
    });
  }
  if (!isValidPantone(corPantone)) {
    throw new AppError(
      "Código Pantone inválido. Informe formato Pantone (ex.: 19-4005 TCX, TPG ou TPX).",
      "PANTONE_INVALID",
      422,
      [],
      { field: "corPantone" },
    );
  }
  if (!Number.isFinite(toleranciaDeltaE) || toleranciaDeltaE <= 0 || toleranciaDeltaE > 1.5) {
    throw new AppError(
      "Tolerância de cor Delta E deve ser maior que 0 e no máximo 1.5.",
      "DELTA_E_EXCEEDED",
      422,
      [],
      { field: "toleranciaDeltaE" },
    );
  }
  if (!formaId) {
    throw new AppError("Identificador da forma (formaId) é obrigatório.", "FORMA_REQUIRED", 422, [], {
      field: "formaId",
    });
  }
  if (!Number.isInteger(baseTamanho) || baseTamanho <= 0) {
    throw new AppError("Tamanho base (baseTamanho) inválido.", "BASE_SIZE_INVALID", 422, [], {
      field: "baseTamanho",
    });
  }
  if (!construcao) {
    throw new AppError(
      `Construção inválida. Valores permitidos: ${CONSTRUCOES_VALIDAS.join(", ")}.`,
      "INVALID_CONSTRUCTION",
      422,
      [],
      { field: "construcao" },
    );
  }

  const complexidadeBanca = String(body?.complexidadeBanca || "medio").trim().toLowerCase();
  if (!COMPLEXIDADES_BANCA.includes(complexidadeBanca)) {
    throw new AppError(
      "Complexidade de banca inválida. Use simples, medio ou complexo.",
      "INVALID_COMPLEXITY",
      422,
      [],
      { field: "complexidadeBanca" },
    );
  }

  const code =
    String(body?.code || "").trim()
      ? slugifyCode(body.code, 36)
      : slugifyCode(nomeModelo, 12) || `MOD-${Date.now().toString().slice(-4)}`;

  return {
    code,
    nomeModelo,
    corNome,
    corPantone,
    toleranciaDeltaE: round2(toleranciaDeltaE),
    formaId,
    baseTamanho,
    gradeInicio,
    gradeFim,
    construcao,
    goldenSampleFoto: body?.goldenSampleFoto ? String(body.goldenSampleFoto) : null,
    complexidadeBanca,
    leadTimeCorteDias: Math.max(0, Number.parseInt(body?.leadTimeCorteDias ?? 1, 10) || 1),
    leadTimePespontoDias: Math.max(0, Number.parseInt(body?.leadTimePespontoDias ?? 3, 10) || 3),
    leadTimeMontagemDias: Math.max(0, Number.parseInt(body?.leadTimeMontagemDias ?? 2, 10) || 2),
    leadTimeAcabamentoDias: Math.max(0, Number.parseInt(body?.leadTimeAcabamentoDias ?? 1, 10) || 1),
    detectorMetalObrig: Boolean(body?.detectorMetalObrig),
    precoVendaSugerido:
      body?.precoVendaSugerido !== undefined &&
      body?.precoVendaSugerido !== null &&
      body?.precoVendaSugerido !== ""
        ? round2(body.precoVendaSugerido)
        : null,
    status: String(body?.status || "Ativo").trim() || "Ativo",
  };
}

export function buildDefaultTechSpec(model) {
  return {
    desenhosJson: {
      vistas: {
        lateralExterna: "",
        lateralInterna: "",
        frontal: "",
        traseira: "",
        sola: "",
        vistaSuperior: "",
      },
    },
    bomSummaryRef: `BOM-${model.code}-v1`,
    coresPantoneJson: [
      {
        area: "Cabedal",
        corNome: model.corNome,
        pantone: model.corPantone,
        toleranciaDeltaE: Number(model.toleranciaDeltaE || 1.5),
      },
    ],
    medidasJson: {
      baseTamanho: model.baseTamanho,
      comprimentoPalmilhaMm: 0,
      alturaSaltoMm: 0,
      larguraBolaMm: 0,
    },
    construcaoDetalhe: `Construção ${model.construcao} | Forma ${model.formaId}`,
    montagemJson: {
      tipo: model.construcao,
      adesivo: "",
      temperaturaPrensaC: null,
      tempoPrensaSeg: null,
    },
    logoJson: {
      arquivo: "",
      formato: "svg",
      aplicacao: "",
      posicao: "",
    },
    gradingJson: {
      sistema: "EU",
      incrementoMm: 6.67,
      baseTamanho: model.baseTamanho,
      gradeInicio: model.gradeInicio,
      gradeFim: model.gradeFim,
    },
    embalagemJson: {
      caixaIndividual: true,
      papelSeda: true,
      etiquetaGrade: true,
      paresPorCaixaMaster: 12,
    },
    testesJson: {
      descolamentoSola: false,
      flexao: false,
      solidezCor: false,
      detectorMetal: Boolean(model.detectorMetalObrig),
    },
  };
}

export function validateLogoVector(logoJson) {
  if (!logoJson || typeof logoJson !== "object") {
    throw new AppError(
      "Logo obrigatório em formato vetorial (.ai, .eps ou .svg).",
      "LOGO_VECTOR_REQUIRED",
      422,
      [],
      { field: "logoJson" },
    );
  }

  const candidates = [];
  const inspect = (obj) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      for (const item of obj) inspect(item);
      return;
    }
    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === "string" && val.trim()) {
        const lowerKey = key.toLowerCase();
        if (
          lowerKey.includes("arquivo") ||
          lowerKey.includes("file") ||
          lowerKey.includes("url") ||
          lowerKey.includes("path") ||
          lowerKey.includes("formato") ||
          lowerKey.includes("mime") ||
          lowerKey.includes("ext")
        ) {
          candidates.push(val.trim());
        }
      } else if (typeof val === "object") {
        inspect(val);
      }
    }
  };
  inspect(logoJson);

  for (const val of candidates) {
    const lower = val.toLowerCase();
    if (
      RASTER_EXT_REGEX.test(lower) ||
      lower === "jpg" ||
      lower === "jpeg" ||
      lower === "png" ||
      lower === "image/jpeg" ||
      lower === "image/png"
    ) {
      throw new AppError(
        "Arquivo de logo em formato raster (JPG/JPEG/PNG) é proibido. Envie vetor (.ai, .eps ou .svg).",
        "LOGO_VECTOR_REQUIRED",
        422,
        [],
        { field: "logoJson" },
      );
    }
  }

  const hasValidVector = candidates.some((val) => {
    const lower = val.toLowerCase();
    return (
      VECTOR_EXT_REGEX.test(lower) ||
      lower === "ai" ||
      lower === "eps" ||
      lower === "svg" ||
      lower === "image/svg+xml" ||
      lower === "application/postscript"
    );
  });

  if (!hasValidVector) {
    throw new AppError(
      "Logo deve informar arquivo vetorial válido (.ai, .eps ou .svg).",
      "LOGO_VECTOR_REQUIRED",
      422,
      [],
      { field: "logoJson" },
    );
  }
}

export function validateTechSpecPayload(body) {
  const requiredObjectField = (val, field, label) => {
    if (!val || typeof val !== "object" || Object.keys(val).length === 0) {
      throw new AppError(`Item obrigatório da ficha técnica ausente: ${label}.`, "TECH_SPEC_INCOMPLETE", 422, [], {
        field,
      });
    }
  };

  // 1. desenhosJson (6 vistas)
  const desenhosJson = body?.desenhosJson;
  let vistasCount = 0;
  if (Array.isArray(desenhosJson)) {
    vistasCount = desenhosJson.length;
  } else if (desenhosJson && typeof desenhosJson === "object") {
    if (desenhosJson.vistas && typeof desenhosJson.vistas === "object") {
      vistasCount = Array.isArray(desenhosJson.vistas)
        ? desenhosJson.vistas.length
        : Object.keys(desenhosJson.vistas).length;
    } else {
      vistasCount = Object.keys(desenhosJson).length;
    }
  }
  if (vistasCount < 6) {
    throw new AppError(
      "Item 1 (desenhosJson) deve conter as 6 vistas técnicas do calçado.",
      "TECH_SPEC_INCOMPLETE",
      422,
      [],
      { field: "desenhosJson" },
    );
  }

  // 2. bomSummaryRef
  const bomSummaryRef = String(body?.bomSummaryRef || "").trim();
  if (!bomSummaryRef) {
    throw new AppError("Item 2 (bomSummaryRef) é obrigatório na ficha técnica.", "TECH_SPEC_INCOMPLETE", 422, [], {
      field: "bomSummaryRef",
    });
  }

  // 3. coresPantoneJson
  requiredObjectField(body?.coresPantoneJson, "coresPantoneJson", "Cores Pantone");

  // 4. medidasJson
  requiredObjectField(body?.medidasJson, "medidasJson", "Medidas");

  // 5. construcaoDetalhe
  const construcaoDetalhe = String(body?.construcaoDetalhe || "").trim();
  if (!construcaoDetalhe) {
    throw new AppError("Item 5 (construcaoDetalhe) é obrigatório na ficha técnica.", "TECH_SPEC_INCOMPLETE", 422, [], {
      field: "construcaoDetalhe",
    });
  }

  // 6. montagemJson
  requiredObjectField(body?.montagemJson, "montagemJson", "Montagem");

  // 7. logoJson (TRAVA vetorial)
  validateLogoVector(body?.logoJson);

  // 8. gradingJson (incremento EU 6.67mm)
  requiredObjectField(body?.gradingJson, "gradingJson", "Grading");
  const rawIncrement =
    body.gradingJson.incrementoMm ?? body.gradingJson.incremento ?? body.gradingJson.incrementMm;
  const parsedIncrement = Number(String(rawIncrement ?? "").replace(",", ".").replace(/mm/i, "").trim());
  if (!Number.isFinite(parsedIncrement) || Math.abs(parsedIncrement - 6.67) > 0.02) {
    throw new AppError(
      "Item 8 (gradingJson) deve informar incremento EU de 6,67 mm (incrementoMm: 6.67).",
      "GRADING_INCREMENT_INVALID",
      422,
      [],
      { field: "gradingJson" },
    );
  }

  // 9. embalagemJson
  requiredObjectField(body?.embalagemJson, "embalagemJson", "Embalagem");

  // 10. testesJson
  requiredObjectField(body?.testesJson, "testesJson", "Testes");

  return {
    desenhosJson,
    bomSummaryRef,
    coresPantoneJson: body.coresPantoneJson,
    medidasJson: body.medidasJson,
    construcaoDetalhe,
    montagemJson: body.montagemJson,
    logoJson: body.logoJson,
    gradingJson: {
      ...body.gradingJson,
      incrementoMm: 6.67,
    },
    embalagemJson: body.embalagemJson,
    testesJson: body.testesJson,
    changedBy: body?.changedBy ? String(body.changedBy).trim() : null,
    changeNote: body?.changeNote ? String(body.changeNote).trim() : null,
  };
}

export function validateBomItems(items, model) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError("A BOM deve conter ao menos um item de insumo.", "BOM_ITEMS_REQUIRED", 422, [], {
      field: "items",
    });
  }

  const gradeSizes = [];
  for (let t = Number(model.gradeInicio); t <= Number(model.gradeFim); t += 1) {
    gradeSizes.push(t);
  }

  const normalizedItems = [];
  const missingCoverage = [];

  for (let i = 0; i < items.length; i += 1) {
    const raw = items[i] || {};
    const material = String(raw.material || "").trim();
    const unidadeCanonica = String(raw.unidadeCanonica || "").trim();
    const categoriaInsumo = String(raw.categoriaInsumo || "geral").trim().toLowerCase();

    if (!material) {
      throw new AppError(`Item ${i + 1}: nome do material é obrigatório.`, "BOM_ITEM_INVALID", 422, [], {
        field: `items[${i}].material`,
      });
    }
    if (!unidadeCanonica) {
      throw new AppError(
        `Item ${i + 1} (${material}): unidade canônica é obrigatória.`,
        "BOM_ITEM_INVALID",
        422,
        [],
        { field: `items[${i}].unidadeCanonica` },
      );
    }

    // TRAVA: perdaPct obrigatório
    if (raw.perdaPct === null || raw.perdaPct === undefined || raw.perdaPct === "") {
      throw new AppError(
        `Item "${material}" sem percentual de perda (perdaPct). Informe a perda obrigatória.`,
        "BOM_LOSS_REQUIRED",
        422,
        [],
        { field: `items[${i}].perdaPct` },
      );
    }
    const perdaPct = Number(raw.perdaPct);
    if (!Number.isFinite(perdaPct) || perdaPct < 0) {
      throw new AppError(
        `Item "${material}" com perdaPct inválido (${raw.perdaPct}). Deve ser >= 0.`,
        "BOM_LOSS_REQUIRED",
        422,
        [],
        { field: `items[${i}].perdaPct` },
      );
    }

    // TRAVA: sola/palmilha exige equivalenciaInsumoJson
    if (categoriaInsumo === "sola" || categoriaInsumo === "palmilha") {
      const eq = raw.equivalenciaInsumoJson;
      const hasEquiv =
        eq &&
        typeof eq === "object" &&
        (Array.isArray(eq) ? eq.length > 0 : Object.keys(eq).length > 0);
      if (!hasEquiv) {
        throw new AppError(
          `Item "${material}" (${categoriaInsumo}) exige equivalenciaInsumoJson (tabela de equivalência de forma/sola/palmilha).`,
          "EQUIVALENCE_REQUIRED",
          422,
          [],
          { field: `items[${i}].equivalenciaInsumoJson` },
        );
      }
    }

    const consumoPorParBase = Number(raw.consumoPorParBase ?? 0);
    if (!Number.isFinite(consumoPorParBase) || consumoPorParBase < 0) {
      throw new AppError(
        `Item "${material}" com consumoPorParBase inválido.`,
        "BOM_ITEM_INVALID",
        422,
        [],
        { field: `items[${i}].consumoPorParBase` },
      );
    }

    const consumoPorTamanhoJson =
      raw.consumoPorTamanhoJson && typeof raw.consumoPorTamanhoJson === "object" && !Array.isArray(raw.consumoPorTamanhoJson)
        ? raw.consumoPorTamanhoJson
        : {};

    const tamanhosFaltantes = [];
    for (const tam of gradeSizes) {
      const val = Number(consumoPorTamanhoJson[String(tam)]);
      if (!Number.isFinite(val) || val <= 0) {
        tamanhosFaltantes.push(tam);
      }
    }
    if (tamanhosFaltantes.length > 0) {
      missingCoverage.push({ material, tamanhosFaltantes });
    }

    normalizedItems.push({
      material,
      categoriaInsumo,
      espessuraGramatura: raw.espessuraGramatura ? String(raw.espessuraGramatura).trim() : null,
      corPantone: raw.corPantone ? String(raw.corPantone).trim() : null,
      fornecedorId: raw.fornecedorId && UUID_REGEX.test(String(raw.fornecedorId)) ? String(raw.fornecedorId) : null,
      unidadeCanonica,
      consumoPorParBase: round4(consumoPorParBase),
      consumoPorTamanhoJson,
      perdaPct: round2(perdaPct),
      custoUnitario: round4(Number(raw.custoUnitario || 0)),
      materialSubstituto: raw.materialSubstituto ? String(raw.materialSubstituto).trim() : null,
      equivalenciaInsumoJson: raw.equivalenciaInsumoJson ?? null,
    });
  }

  const status = missingCoverage.length === 0 ? "COMPLETA" : "INCOMPLETA";
  return { normalizedItems, status, missingCoverage };
}

export function calculateBomRequirements(bomItems, qtdPorNumeracao) {
  if (!qtdPorNumeracao || typeof qtdPorNumeracao !== "object" || Array.isArray(qtdPorNumeracao)) {
    throw new AppError(
      "qtdPorNumeracao deve ser um objeto mapeando tamanho -> quantidade.",
      "INVALID_GRADE_QUANTITY",
      422,
      [],
      { field: "qtdPorNumeracao" },
    );
  }

  const entries = Object.entries(qtdPorNumeracao)
    .map(([tam, qtd]) => [Number(tam), Number(qtd)])
    .filter(([tam, qtd]) => Number.isFinite(tam) && Number.isFinite(qtd) && qtd > 0)
    .sort((a, b) => a[0] - b[0]);

  const totalPares = entries.reduce((acc, [, qtd]) => acc + qtd, 0);
  if (totalPares <= 0) {
    throw new AppError("Informe ao menos 1 par em qtdPorNumeracao.", "INVALID_GRADE_QUANTITY", 422, [], {
      field: "qtdPorNumeracao",
    });
  }

  let custoTotalEstimado = 0;
  const itensCalculados = bomItems.map((item) => {
    const mapa =
      item.consumoPorTamanhoJson && typeof item.consumoPorTamanhoJson === "object"
        ? item.consumoPorTamanhoJson
        : {};
    const detalhePorTamanho = [];
    let consumoLiquidoRaw = 0;

    for (const [tam, qtd] of entries) {
      const consumoUnitario = Number(mapa[String(tam)] ?? item.consumoPorParBase ?? 0);
      const subtotal = round4(qtd * consumoUnitario);
      consumoLiquidoRaw += subtotal;
      detalhePorTamanho.push({
        tamanho: tam,
        qtd,
        consumoUnitario: round4(consumoUnitario),
        subtotal,
      });
    }

    const consumoLiquido = round4(consumoLiquidoRaw);
    const perdaPct = round2(Number(item.perdaPct || 0));
    const perdaValor = round4(consumoLiquido * (perdaPct / 100));
    const totalCompra = round2(consumoLiquido + perdaValor);
    const custoUnitario = round4(Number(item.custoUnitario || 0));
    const custoEstimado = round2(totalCompra * custoUnitario);
    custoTotalEstimado = round2(custoTotalEstimado + custoEstimado);

    return {
      itemId: item.id,
      material: item.material,
      categoriaInsumo: item.categoriaInsumo,
      unidadeCanonica: item.unidadeCanonica,
      detalhePorTamanho,
      consumoLiquido: round2(consumoLiquido),
      consumoLiquidoExato: consumoLiquido,
      perdaPct,
      perdaValor: round2(perdaValor),
      totalCompra,
      custoUnitario,
      custoEstimado,
    };
  });

  return {
    totalPares,
    itensCalculados,
    custoTotalEstimado,
  };
}

export function sumGradeQuantities(qtdMap) {
  if (!qtdMap) return 0;
  if (Array.isArray(qtdMap)) {
    return qtdMap.reduce((acc, item) => {
      const qtd = Number(item?.qtd ?? item?.quantidade ?? 0);
      return acc + (Number.isFinite(qtd) ? qtd : 0);
    }, 0);
  }
  if (typeof qtdMap === "object") {
    return Object.values(qtdMap).reduce((acc, val) => {
      const qtd = Number(val || 0);
      return acc + (Number.isFinite(qtd) ? qtd : 0);
    }, 0);
  }
  return 0;
}

export function validateProductionOrderRules({
  qtdTotalPares,
  qtdPorNumeracao,
  excecaoGradeMinima,
  excecaoAprovador,
  excecaoMotivo,
  bom,
}) {
  const total = Number(qtdTotalPares);
  if (!Number.isInteger(total) || total <= 0) {
    throw new AppError("qtdTotalPares deve ser um inteiro positivo.", "GRADE_SUM_MISMATCH", 422, [], {
      field: "qtdTotalPares",
    });
  }

  if (!qtdPorNumeracao || typeof qtdPorNumeracao !== "object" || Array.isArray(qtdPorNumeracao)) {
    throw new AppError("qtdPorNumeracao é obrigatório.", "GRADE_SUM_MISMATCH", 422, [], {
      field: "qtdPorNumeracao",
    });
  }

  for (const [tam, qtd] of Object.entries(qtdPorNumeracao)) {
    const num = Number(qtd);
    if (!Number.isInteger(num) || num < 0) {
      throw new AppError(
        `Quantidade inválida para o tamanho ${tam}.`,
        "GRADE_SUM_MISMATCH",
        422,
        [],
        { field: "qtdPorNumeracao" },
      );
    }
  }

  const somaGrade = sumGradeQuantities(qtdPorNumeracao);
  if (somaGrade !== total) {
    throw new AppError(
      `Soma da grade (${somaGrade}) difere de qtdTotalPares (${total}).`,
      "GRADE_SUM_MISMATCH",
      422,
      [],
      { field: "qtdPorNumeracao" },
    );
  }

  // TRAVA: grade mínima 12 pares
  if (total < 12) {
    const temExcecao =
      Boolean(excecaoGradeMinima) &&
      Boolean(String(excecaoAprovador || "").trim()) &&
      Boolean(String(excecaoMotivo || "").trim());
    if (!temExcecao) {
      throw new AppError(
        "Grade mínima de produção é 12 pares. Para quantidades menores, informe excecaoGradeMinima=true, excecaoAprovador e excecaoMotivo.",
        "MIN_GRADE_12_REQUIRED",
        422,
        [],
        { field: "qtdTotalPares" },
      );
    }
  }

  // TRAVA: BOM completa obrigatória
  if (!bom || bom.status !== "COMPLETA") {
    throw new AppError(
      "BOM incompleta ou inexistente para este modelo. Complete todos os consumos por numeração antes de abrir a OP.",
      "BOM_INCOMPLETE_BLOCKS_OP",
      422,
      [],
      { field: "modelId" },
    );
  }
}

export function detectBottleneckStage(model) {
  const stages = [
    { etapa: "Corte", dias: Number(model.leadTimeCorteDias || 0) },
    { etapa: "Pesponto", dias: Number(model.leadTimePespontoDias || 0) },
    { etapa: "Montagem", dias: Number(model.leadTimeMontagemDias || 0) },
    { etapa: "Acabamento", dias: Number(model.leadTimeAcabamentoDias || 0) },
  ];
  stages.sort((a, b) => b.dias - a.dias);
  return stages[0]?.etapa || "Pesponto";
}

export function buildQrKits(talaoNumero, model, qtdPorNumeracao) {
  const codeSlug = slugifyCode(model.code || model.nomeModelo, 12);
  const corSlug = slugifyCode(model.corNome, 12);
  const kits = [];

  const entries = Object.entries(qtdPorNumeracao)
    .map(([tam, qtd]) => [Number(tam), Number(qtd)])
    .filter(([, qtd]) => qtd > 0)
    .sort((a, b) => a[0] - b[0]);

  for (const [tamanho, qtd] of entries) {
    for (let i = 1; i <= qtd; i += 1) {
      kits.push({
        kitCode: `${talaoNumero}|${codeSlug}|${corSlug}|${tamanho}|${String(i).padStart(2, "0")}-ED`,
        tamanho,
        parIndex: i,
        lado: "E/D",
      });
    }
  }
  return kits;
}

export function evaluateCutReleaseByStock(qtdPorNumeracao, stockRecords) {
  const stockByCatSize = new Map();
  const hasCouroBySize = new Set();

  for (const rec of stockRecords || []) {
    const cat = String(rec.categoria || "").trim().toLowerCase();
    if (cat !== "sola" && cat !== "couro") continue;
    if (rec.tamanho === null || rec.tamanho === undefined) continue;
    const tam = Number(rec.tamanho);
    const key = `${cat}:${tam}`;
    stockByCatSize.set(key, round4((stockByCatSize.get(key) || 0) + Number(rec.saldo || 0)));
    if (cat === "couro") hasCouroBySize.add(tam);
  }

  const liberados = [];
  const bloqueados = [];

  const entries = Object.entries(qtdPorNumeracao || {})
    .map(([tam, qtd]) => [Number(tam), Number(qtd)])
    .filter(([, qtd]) => qtd > 0)
    .sort((a, b) => a[0] - b[0]);

  for (const [tam, precisa] of entries) {
    const motivos = [];
    const saldoSola = stockByCatSize.get(`sola:${tam}`) ?? 0;
    if (saldoSola < precisa) {
      motivos.push({
        categoria: "sola",
        tamanho: tam,
        precisa,
        tem: saldoSola,
        mensagem: `Falta sola ${tam}: precisa ${precisa}, tem ${saldoSola}`,
      });
    }

    if (hasCouroBySize.has(tam)) {
      const saldoCouro = stockByCatSize.get(`couro:${tam}`) ?? 0;
      if (saldoCouro < precisa) {
        motivos.push({
          categoria: "couro",
          tamanho: tam,
          precisa,
          tem: saldoCouro,
          mensagem: `Falta couro ${tam}: precisa ${precisa}, tem ${saldoCouro}`,
        });
      }
    }

    if (motivos.length > 0) {
      bloqueados.push({
        tamanho: tam,
        qtd: precisa,
        mensagem: motivos.map((m) => m.mensagem).join("; "),
        detalhes: motivos,
      });
    } else {
      liberados.push({ tamanho: tam, qtd: precisa });
    }
  }

  return {
    liberados,
    bloqueados,
    podeGerarCompra: bloqueados.length > 0,
  };
}

export function validateWorkshopPrices(precosComplexidadeJson) {
  if (!precosComplexidadeJson || typeof precosComplexidadeJson !== "object") {
    throw new AppError(
      "Tabela de preços por complexidade (simples, medio, complexo > 0) é obrigatória.",
      "WORKSHOP_PRICE_REQUIRED",
      422,
      [],
      { field: "precosComplexidadeJson" },
    );
  }
  const simples = Number(precosComplexidadeJson.simples);
  const medio = Number(precosComplexidadeJson.medio);
  const complexo = Number(precosComplexidadeJson.complexo);

  if (
    !Number.isFinite(simples) ||
    simples <= 0 ||
    !Number.isFinite(medio) ||
    medio <= 0 ||
    !Number.isFinite(complexo) ||
    complexo <= 0
  ) {
    throw new AppError(
      "Preços por complexidade inválidos: simples, medio e complexo devem ser maiores que zero.",
      "WORKSHOP_PRICE_REQUIRED",
      422,
      [],
      { field: "precosComplexidadeJson" },
    );
  }
  return {
    simples: round2(simples),
    medio: round2(medio),
    complexo: round2(complexo),
  };
}

export function validateDispatchCreation({
  banca,
  talao,
  kitsEnviadosJson,
  jaEnviado,
  cfopRemessa,
  cfopRetorno,
}) {
  const modelosAtendidos = Array.isArray(banca.modelosAtendidosJson)
    ? banca.modelosAtendidosJson.map(String)
    : [];
  if (!modelosAtendidos.includes(String(talao.modelId))) {
    throw new AppError(
      `A banca "${banca.nome}" não atende o modelo deste talão.`,
      "WORKSHOP_DOES_NOT_SERVE_MODEL",
      422,
      [],
      { field: "bancaId" },
    );
  }

  const totalEnviado = sumGradeQuantities(kitsEnviadosJson);
  const saldoNaoEnviado = Math.max(0, Number(talao.qtdTotalPares) - Number(jaEnviado || 0));
  if (totalEnviado <= 0 || totalEnviado !== saldoNaoEnviado) {
    throw new AppError(
      `Soma dos kits enviados (${totalEnviado}) não confere com o saldo disponível do talão (${saldoNaoEnviado} de ${talao.qtdTotalPares}).`,
      "KITS_SUM_MISMATCH",
      422,
      [],
      { field: "kitsEnviadosJson" },
    );
  }

  // TRAVA FISCAL: NUNCA inventar CFOP
  if (!String(cfopRemessa || "").trim() || !String(cfopRetorno || "").trim()) {
    throw new AppError(
      "CFOP de remessa/retorno vazio — Validar com contador antes de emitir.",
      "CFOP_VALIDATE_WITH_ACCOUNTANT",
      422,
      [],
      { field: "cfopRemessa" },
    );
  }

  return {
    totalEnviado,
    cfopRemessa: String(cfopRemessa).trim(),
    cfopRetorno: String(cfopRetorno).trim(),
  };
}

export function validateDispatchReturn(remessa, body) {
  const aprovados = Number(body?.aprovados ?? 0);
  const retrabalho = Number(body?.retrabalho ?? 0);
  const reprovados = Number(body?.reprovados ?? 0);
  const perda = Number(body?.perda ?? 0);

  if (
    !Number.isInteger(aprovados) ||
    aprovados < 0 ||
    !Number.isInteger(retrabalho) ||
    retrabalho < 0 ||
    !Number.isInteger(reprovados) ||
    reprovados < 0 ||
    !Number.isInteger(perda) ||
    perda < 0
  ) {
    throw new AppError("Quantidades de conferência QC devem ser inteiros >= 0.", "QC_SUM_MISMATCH", 422);
  }

  const somaQc = aprovados + retrabalho + reprovados + perda;
  const totalRetornado =
    body?.paresRetornadosJson !== undefined && body?.paresRetornadosJson !== null
      ? sumGradeQuantities(body.paresRetornadosJson)
      : body?.totalRetornado !== undefined
        ? Number(body.totalRetornado)
        : somaQc;

  if (totalRetornado > Number(remessa.totalEnviado)) {
    throw new AppError(
      `Total retornado (${totalRetornado}) excede o total enviado na remessa (${remessa.totalEnviado}).`,
      "RETURN_EXCEEDS_SENT",
      422,
      [],
      { field: "paresRetornadosJson" },
    );
  }

  if (somaQc !== totalRetornado) {
    throw new AppError(
      `Soma do QC (aprovados=${aprovados} + retrabalho=${retrabalho} + reprovados=${reprovados} + perda=${perda} = ${somaQc}) difere do total retornado (${totalRetornado}).`,
      "QC_SUM_MISMATCH",
      422,
    );
  }

  if (retrabalho > 0 || reprovados > 0) {
    const motivos = body?.motivosDefeitoJson;
    const hasMotivos =
      motivos &&
      typeof motivos === "object" &&
      (Array.isArray(motivos) ? motivos.length > 0 : Object.keys(motivos).length > 0);
    if (!hasMotivos) {
      throw new AppError(
        "Motivos de defeito (motivosDefeitoJson) são obrigatórios quando houver retrabalho ou reprovados.",
        "DEFECT_REASON_REQUIRED",
        422,
        [],
        { field: "motivosDefeitoJson" },
      );
    }
  }

  const saldoBanca = Math.max(0, Number(remessa.totalEnviado) - aprovados - reprovados - perda);
  const valorAPagar = round2(aprovados * Number(remessa.precoPorPar));
  const qcConcluido = Boolean(body?.qcConcluido);
  let status = "RETORNADA_PARCIAL";
  if (saldoBanca === 0 && qcConcluido) {
    status = "FECHADA";
  } else if (retrabalho > 0) {
    status = "EM_RETRABALHO";
  }

  return {
    paresRetornadosJson: body?.paresRetornadosJson ?? remessa.paresRetornadosJson ?? null,
    totalRetornado,
    aprovados,
    retrabalho,
    reprovados,
    perda,
    motivosDefeitoJson: body?.motivosDefeitoJson ?? null,
    qcConcluido,
    saldoBanca,
    valorAPagar,
    status,
  };
}

export function validateStageLogRules({ talao, model, body }) {
  const etapa = String(body?.etapa || "").trim().toLowerCase();
  if (!ETAPAS_PRODUCAO.includes(etapa)) {
    throw new AppError(
      `Etapa inválida. Ordem permitida: ${ETAPAS_PRODUCAO.join(" -> ")}.`,
      "INVALID_STAGE",
      422,
      [],
      { field: "etapa" },
    );
  }

  const operadorId = String(body?.operadorId || "").trim();
  if (!operadorId) {
    throw new AppError("operadorId é obrigatório para registrar apontamento.", "OPERATOR_REQUIRED", 422, [], {
      field: "operadorId",
    });
  }

  // Ordem obrigatória: corte -> pesponto -> montagem -> acabamento -> expedicao
  if (etapa === "pesponto" && Number(talao.cortados || 0) === 0) {
    throw new AppError(
      "Ordem de etapas violada: não é possível apontar pesponto antes do corte.",
      "STAGE_ORDER_VIOLATION",
      422,
      [],
      { field: "etapa" },
    );
  }
  if (etapa === "montagem" && Number(talao.retornados || 0) === 0) {
    throw new AppError(
      "Ordem de etapas violada: não é possível apontar montagem antes do retorno/pesponto.",
      "STAGE_ORDER_VIOLATION",
      422,
      [],
      { field: "etapa" },
    );
  }
  if (etapa === "acabamento" && Number(talao.montados || 0) === 0) {
    throw new AppError(
      "Ordem de etapas violada: não é possível apontar acabamento antes da montagem.",
      "STAGE_ORDER_VIOLATION",
      422,
      [],
      { field: "etapa" },
    );
  }
  if (etapa === "expedicao" && Number(talao.acabados || 0) === 0) {
    throw new AppError(
      "Ordem de etapas violada: não é possível apontar expedição antes do acabamento.",
      "STAGE_ORDER_VIOLATION",
      422,
      [],
      { field: "etapa" },
    );
  }

  const qtdApontada = Number(body?.qtdApontada);
  const currentByStage = {
    corte: Number(talao.cortados || 0),
    pesponto: Number(talao.retornados || 0),
    montagem: Number(talao.montados || 0),
    acabamento: Number(talao.acabados || 0),
    expedicao: Number(talao.expedidos || 0),
  };

  if (
    !Number.isInteger(qtdApontada) ||
    qtdApontada <= 0 ||
    currentByStage[etapa] + qtdApontada > Number(talao.qtdTotalPares)
  ) {
    throw new AppError(
      `Quantidade apontada (${qtdApontada}) inválida ou acumulado (${currentByStage[etapa] + (Number.isFinite(qtdApontada) ? qtdApontada : 0)}) excede o total do talão (${talao.qtdTotalPares}).`,
      "QUANTITY_EXCEEDS_TALAO",
      422,
      [],
      { field: "qtdApontada" },
    );
  }

  const loteMaterial = body?.loteMaterial ? String(body.loteMaterial).trim() : "";
  if (etapa === "corte" && !loteMaterial) {
    throw new AppError(
      "loteMaterial é obrigatório no apontamento de corte para rastreabilidade.",
      "MATERIAL_LOT_REQUIRED",
      422,
      [],
      { field: "loteMaterial" },
    );
  }

  const defeito = Boolean(body?.defeito);
  const observacao = body?.observacao ? String(body.observacao).trim() : "";
  const fotoDefeito = body?.fotoDefeito ? String(body.fotoDefeito).trim() : "";
  if (defeito && (!observacao || !fotoDefeito)) {
    throw new AppError(
      "Quando defeito=true, observacao e fotoDefeito são obrigatórios.",
      "DEFECT_PHOTO_REQUIRED",
      422,
      [],
      { field: "fotoDefeito" },
    );
  }

  const detalhesJson =
    body?.detalhesJson && typeof body.detalhesJson === "object" ? body.detalhesJson : {};

  if (etapa === "acabamento" && model?.detectorMetalObrig && !detalhesJson.detectorMetalOk) {
    throw new AppError(
      "Este modelo exige aprovação no detector de metais (detalhesJson.detectorMetalOk = true) no acabamento.",
      "METAL_DETECTOR_REQUIRED",
      422,
      [],
      { field: "detalhesJson.detectorMetalOk" },
    );
  }

  if (etapa === "expedicao" && !detalhesJson.bipagemCaixaOk) {
    throw new AppError(
      "Bipagem da caixa (detalhesJson.bipagemCaixaOk = true) é obrigatória na expedição.",
      "BOX_SCAN_REQUIRED",
      422,
      [],
      { field: "detalhesJson.bipagemCaixaOk" },
    );
  }

  return {
    etapa,
    operadorId,
    operadorNome: body?.operadorNome ? String(body.operadorNome).trim() : null,
    qrCodeBipado: body?.qrCodeBipado ? String(body.qrCodeBipado).trim() : null,
    tamanho: body?.tamanho !== undefined && body?.tamanho !== null ? Number(body.tamanho) : null,
    qtdApontada,
    loteMaterial: loteMaterial || null,
    defeito,
    observacao: observacao || null,
    fotoDefeito: fotoDefeito || null,
    detalhesJson,
  };
}

export function buildWorkshopQualityRanking(dispatches, now = new Date()) {
  const totalRemessas = dispatches.length;
  let totalEnviado = 0;
  let totalRetornado = 0;
  let totalAprovados = 0;
  let totalRetrabalho = 0;
  let totalReprovados = 0;
  let totalPerda = 0;
  let remessasAtrasadas = 0;

  for (const d of dispatches) {
    totalEnviado += Number(d.totalEnviado || 0);
    totalRetornado += Number(d.totalRetornado || 0);
    totalAprovados += Number(d.aprovados || 0);
    totalRetrabalho += Number(d.retrabalho || 0);
    totalReprovados += Number(d.reprovados || 0);
    totalPerda += Number(d.perda || 0);
    if (d.status !== "FECHADA" && d.dataRetornoPrevista && new Date(d.dataRetornoPrevista) < now) {
      remessasAtrasadas += 1;
    }
  }

  const pctAprovados = totalRetornado > 0 ? round2((totalAprovados / totalRetornado) * 100) : 0;
  const pctRetrabalho = totalRetornado > 0 ? round2((totalRetrabalho / totalRetornado) * 100) : 0;
  const pctAtraso = totalRemessas > 0 ? round2((remessasAtrasadas / totalRemessas) * 100) : 0;
  const score =
    totalRemessas === 0
      ? 0
      : round2(Math.max(0, Math.min(100, pctAprovados - pctRetrabalho * 0.5 - pctAtraso * 0.5)));

  return {
    totalRemessas,
    totalEnviado,
    totalRetornado,
    totalAprovados,
    totalRetrabalho,
    totalReprovados,
    totalPerda,
    remessasAtrasadas,
    pctAprovados,
    pctRetrabalho,
    pctAtraso,
    score,
  };
}

export async function nextSequentialNumber(companyId, prefix, modelName, fieldName) {
  const year = new Date().getFullYear();
  const fullPrefix = `${prefix}-${year}-`;
  const latest = await prisma[modelName].findFirst({
    where: {
      companyId,
      [fieldName]: { startsWith: fullPrefix },
    },
    orderBy: { [fieldName]: "desc" },
    select: { [fieldName]: true },
  });

  let nextSeq = 1;
  if (latest && latest[fieldName]) {
    const suffix = String(latest[fieldName]).slice(fullPrefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      nextSeq = parsed + 1;
    }
  }
  return `${fullPrefix}${String(nextSeq).padStart(3, "0")}`;
}

export function buildDispatchReceiptHtml({ remessa, banca, talao, model }) {
  const kitsRows = Object.entries(remessa.kitsEnviadosJson || {})
    .map(
      ([tam, qtd]) =>
        `<tr><td style="padding:6px;border:1px solid #ccc;">${tam}</td><td style="padding:6px;border:1px solid #ccc;">${qtd} pares</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante de Remessa ${remessa.remessaNumero}</title>
</head>
<body style="font-family:Arial,sans-serif;padding:24px;color:#111;">
  <h2>Comprovante de Remessa para Banca de Pesponto</h2>
  <p><strong>AVISO FISCAL:</strong> Remessa para industrialização/pesponto — NÃO constitui operação de venda.</p>
  <hr />
  <p><strong>Remessa:</strong> ${remessa.remessaNumero} | <strong>Talão:</strong> ${talao?.talaoNumero || remessa.talaoId}</p>
  <p><strong>Modelo:</strong> ${model?.nomeModelo || talao?.modeloNomeSnapshot || "-"} (${talao?.corSnapshot || "-"})</p>
  <p><strong>Banca:</strong> ${banca?.nome || remessa.bancaId} | <strong>Telefone:</strong> ${banca?.telefone || "-"}</p>
  <p><strong>CFOP Remessa:</strong> ${remessa.cfopRemessa || "-"} | <strong>CFOP Retorno:</strong> ${remessa.cfopRetorno || "-"}</p>
  <p><strong>Data Envio:</strong> ${new Date(remessa.dataEnvio).toISOString().slice(0, 10)} | <strong>Retorno Previsto:</strong> ${new Date(remessa.dataRetornoPrevista).toISOString().slice(0, 10)}</p>
  <p><strong>Total Enviado:</strong> ${remessa.totalEnviado} pares | <strong>Preço por Par Aprovado:</strong> R$ ${Number(remessa.precoPorPar).toFixed(2)}</p>
  <table style="border-collapse:collapse;width:320px;margin-top:12px;">
    <thead>
      <tr>
        <th style="padding:6px;border:1px solid #ccc;text-align:left;">Numeração</th>
        <th style="padding:6px;border:1px solid #ccc;text-align:left;">Quantidade</th>
      </tr>
    </thead>
    <tbody>${kitsRows}</tbody>
  </table>
  <div style="margin-top:40px;">
    <p>______________________________________________</p>
    <p>Assinatura da Banca (${banca?.nome || ""}) — Conferência no recebimento</p>
  </div>
</body>
</html>`;
}
