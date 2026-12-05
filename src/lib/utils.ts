import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDay(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(date);
}

export function formatMoney(amount: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  }).format(amount);
}

const MAX_BARCODE_LENGTH = 64;

/**
 * Canonicaliza el código de tarjeta CREDICEL a `CRD-######`.
 * Quita basura de lectores USB (CR/LF/NUL/tab), mayúsculas, dígitos sueltos
 * y ceros a la izquierda incompletos (`crd-123` → `CRD-000123`).
 */
export function normalizeBarcode(raw: string): string {
  if (!raw) return "";

  let s = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\u00A0/g, " ")
    .trim()
    .toUpperCase();

  if (!s) return "";

  // Lectores a veces envían el código + basura o un segundo campo.
  s = (s.split(/[\s,;|]+/)[0] ?? "").trim();
  if (!s) return "";

  // Solo dígitos (p. ej. el lector mandó 000123 o 123).
  if (/^\d+$/.test(s)) {
    const sequence = Number(s);
    if (!Number.isInteger(sequence) || sequence < 1) return s;
    return `CRD-${String(sequence).padStart(6, "0")}`;
  }

  // CRD000123 sin guion.
  const glued = /^CRD0*(\d+)$/.exec(s);
  if (glued) {
    const sequence = Number(glued[1]);
    if (!Number.isInteger(sequence) || sequence < 1) return s;
    return `CRD-${String(sequence).padStart(6, "0")}`;
  }

  // CRD-123 / CRD-000123 / CRD-0000123
  const dashed = /^CRD-0*(\d+)$/.exec(s);
  if (dashed) {
    const sequence = Number(dashed[1]);
    if (!Number.isInteger(sequence) || sequence < 1) return s;
    return `CRD-${String(sequence).padStart(6, "0")}`;
  }

  // Si hay un CRD-###### embebido en basura residual, úsalo.
  const embedded = /\bCRD-?0*(\d{1,12})\b/.exec(s);
  if (embedded) {
    const sequence = Number(embedded[1]);
    if (Number.isInteger(sequence) && sequence >= 1) {
      return `CRD-${String(sequence).padStart(6, "0")}`;
    }
  }

  return s.slice(0, MAX_BARCODE_LENGTH);
}

export type BarcodeParseResult =
  | { ok: true; barcodeId: string }
  | { ok: false; error: string; reason: "empty" | "format" | "too_long" };

/** Valida y normaliza un código de Alta / Recepción al formato oficial. */
export function parseLoyaltyBarcode(raw: string): BarcodeParseResult {
  const visible = (raw ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();

  if (!visible) {
    return {
      ok: false,
      reason: "empty",
      error: "Escanea o escribe el código de la tarjeta.",
    };
  }

  const barcodeId = normalizeBarcode(raw);
  if (!barcodeId) {
    return {
      ok: false,
      reason: "empty",
      error: "Escanea o escribe el código de la tarjeta.",
    };
  }

  if (barcodeId.length > MAX_BARCODE_LENGTH) {
    return {
      ok: false,
      reason: "too_long",
      error: `El código es demasiado largo (máximo ${MAX_BARCODE_LENGTH}).`,
    };
  }

  // Formato oficial de impresión/alta: CRD- + al menos 6 dígitos.
  if (!/^CRD-\d{6,12}$/.test(barcodeId)) {
    const preview = visible.length > 40 ? `${visible.slice(0, 40)}…` : visible;
    return {
      ok: false,
      reason: "format",
      error: `Formato de código no válido («${preview}»). Debe ser CRD-###### (ejemplo: CRD-000123). Revisa que el lector no haya metido basura y vuelve a escanear.`,
    };
  }

  return { ok: true, barcodeId };
}
