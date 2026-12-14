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
 * El lector USB (teclado ES vs US) suele escribir el guion de `CRD-######`
 * como acento agudo, apóstrofo u otra comilla/acento parecido.
 * También cubre guiones tipográficos que un operador puede pegar.
 */
const SCANNER_HYPHEN_LOOKALIKES = new RegExp(
  "[" +
    [
      "'", // U+0027 APOSTROPHE (tecla ES del guion US)
      "`", // U+0060 GRAVE ACCENT
      "´", // U+00B4 ACUTE ACCENT
      "‘",
      "’",
      "‚",
      "‛",
      "′",
      "‵",
      "ʹ",
      "ʻ",
      "ʼ",
      "ʽ",
      "ˊ",
      "ˋ",
      "ˈ",
      "ʾ",
      "＇",
      "｀",
      "˴",
      "´",
      "΄",
      "`",
      "՚",
      '"',
      "“",
      "”",
      "„",
      "‟",
      "″",
      "¨",
      "ʺ",
      "ˮ",
      "˝",
      "^",
      "ˆ",
      "~",
      "˜",
      "¯",
      "ˉ",
      "\u0300", // combining grave
      "\u0301", // combining acute
      "\u0341",
      "\u030D",
      "‐",
      "‑",
      "‒",
      "–",
      "—",
      "―",
      "−",
      "﹘",
      "﹣",
      "－",
      "\u00AD",
      "⁃",
    ]
      .map((ch) => ch.replace(/[\\^\-\]]/g, "\\$&"))
      .join("") +
    "]",
  "g",
);

/** Sustituye acentos/comillas (y guiones tipográficos) por el guion ASCII del código. */
export function replaceScannerHyphenLookalikes(value: string): string {
  return value.replace(SCANNER_HYPHEN_LOOKALIKES, "-");
}

/**
 * Variantes de búsqueda en Registro: el texto tal cual, el mismo con `´`/`'`
 * convertidos a guion, y el código canónico `CRD-######` si se puede leer.
 */
export function barcodeSearchNeedles(query: string): string[] {
  const q = query.trim();
  if (!q) return [];

  const needles = new Set<string>([q]);
  const dashed = replaceScannerHyphenLookalikes(q).normalize("NFKC");
  if (dashed) needles.add(dashed);

  const canonical = normalizeBarcode(q);
  if (/^CRD-\d{6,12}$/.test(canonical)) needles.add(canonical);

  return Array.from(needles);
}

/**
 * Canonicaliza el código de tarjeta CREDICEL a `CRD-######`.
 * Quita basura de lectores USB (CR/LF/NUL/tab), mayúsculas, dígitos sueltos
 * y ceros a la izquierda incompletos (`crd-123` → `CRD-000123`).
 * Trata `´`, `'` y acentos/comillas parecidos como el guion impreso.
 */
export function normalizeBarcode(raw: string): string {
  if (!raw) return "";

  // `´` (U+00B4) en NFKC se descompone a espacio + acento combinado; sustituir antes.
  let s = replaceScannerHyphenLookalikes(
    replaceScannerHyphenLookalikes(
      raw.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\u00A0/g, " "),
    )
      .normalize("NFKC")
      .trim()
      .toUpperCase(),
  );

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
