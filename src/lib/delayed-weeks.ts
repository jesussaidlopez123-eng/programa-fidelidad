import { addBusinessCalendarDays, startOfBusinessDay } from "@/lib/business-time";

export type DelayedWeeksInput = {
  now?: Date;
  /** Fecha de alta del cliente. Ancla si todavía no hay abono. */
  altaAt: Date | string;
  /** Último abono registrado. Si existe, el ciclo arranca de nuevo desde ese día. */
  lastPaymentAt?: Date | string | null;
  /** Días del ciclo semanal (por defecto 7). */
  cycleDays?: number;
  creditStatus?: "ACTIVE" | "COMPLETED" | "DEFAULTED" | null;
};

function asDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

/**
 * Semanas atrasadas: semanas completas cuyo día de vencimiento ya pasó sin abono.
 *
 * - Sin abonos, el vencimiento cae cada `cycleDays` desde el alta (mismo día de la semana).
 * - Tras un abono, el conteo vuelve a 0 y el siguiente vencimiento es `cycleDays` después de ese abono.
 * - El día del vencimiento todavía cuenta como a tiempo (0 si es el primer vencimiento).
 * - No usa los días de gracia de puntualidad: Said pidió semanas completas desde el día de cobro.
 * - Crédito completado → 0.
 */
export function delayedWeeks(input: DelayedWeeksInput): number {
  if (input.creditStatus === "COMPLETED") return 0;

  const cycleDays = Math.max(1, input.cycleDays ?? 7);
  const today = startOfBusinessDay(input.now ?? new Date());
  const anchor = startOfBusinessDay(
    input.lastPaymentAt ? asDate(input.lastPaymentAt) : asDate(input.altaAt),
  );

  let missed = 0;
  // Tope amplio: créditos de varios años no deberían pasar de esto en la UI.
  for (let week = 1; week <= 520; week += 1) {
    const due = addBusinessCalendarDays(anchor, cycleDays * week);
    if (due.getTime() < today.getTime()) missed += 1;
    else break;
  }
  return missed;
}
