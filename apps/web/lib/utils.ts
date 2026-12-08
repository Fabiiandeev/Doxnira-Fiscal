import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);

export const formatDate = (value: string, withTime = false) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(value));

export const maskCnpj = (value: string) =>
  value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

export const normalizeCnpj = (value: string) =>
  String(value || "").replace(/\D/g, "");

export function isValidCnpj(value: string) {
  const cnpj = normalizeCnpj(value);
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;

  const calculateDigit = (length: number) => {
    let sum = 0;
    let weight = length - 7;
    for (let index = 0; index < length; index += 1) {
      sum += Number(cnpj[index]) * weight;
      weight -= 1;
      if (weight < 2) weight = 9;
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  return calculateDigit(12) === Number(cnpj[12]) && calculateDigit(13) === Number(cnpj[13]);
}

export const normalizeCpf = (value: string) => String(value || "").replace(/\D/g, "");
export const maskCpf = (value: string) => String(value || "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

export function isValidCpf(value: string): boolean {
  const cpf = normalizeCpf(value);
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;

  const calculateDigit = (length: number) => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(cpf[index]) * (length + 1 - index);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return calculateDigit(9) === Number(cpf[9]) && calculateDigit(10) === Number(cpf[10]);
}

export const maskCep = (value: string) => {
  const digits = String(value || "").replace(/\D/g, "").slice(0, 8);
  return digits.length === 8 ? digits.replace(/^(\d{5})(\d{3})$/, "$1-$2") : digits;
};

export function formatPhone(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length === 8) return d.replace(/^(\d{4})(\d{4})$/, "$1-$2");
  if (d.length === 9) return d.replace(/^(\d{5})(\d{4})$/, "$1-$2");
  if (d.length === 10) return d.replace(/^(\d{2})(\d{4})(\d{4})$/, "($1) $2-$3");
  if (d.length === 11) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
  return raw;
}

const PT_BR_WORD_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bnao cadastrado\b/gi, "não cadastrado"],
  [/\bnao cadastrada\b/gi, "não cadastrada"],
  [/\bnao\b/gi, "não"],
  [/\bsincronizacao\b/gi, "sincronização"],
  [/\bintegracao\b/gi, "integração"],
  [/\bmanifestacao\b/gi, "manifestação"],
  [/\bdivergencia\b/gi, "divergência"],
  [/\bapos\b/gi, "após"],
  [/\bdisponivel\b/gi, "disponível"],
  [/\boperacao\b/gi, "operação"],
];

function matchWordCase(source: string, target: string): string {
  if (source === source.toUpperCase()) return target.toUpperCase();
  if (source[0] && source[0] === source[0].toUpperCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

export function normalizePtBrText(text: string | null | undefined): string {
  if (!text) return "";
  let normalized = text;
  for (const [pattern, replacement] of PT_BR_WORD_REPLACEMENTS) {
    normalized = normalized.replace(pattern, (matched) =>
      matchWordCase(matched, replacement),
    );
  }
  return normalized;
}
