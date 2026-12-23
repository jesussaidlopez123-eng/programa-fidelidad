import type { Platform, Prisma } from "@prisma/client";
import { barcodeSearchNeedles } from "@/lib/utils";

export const SIN_DATO = "Sin dato";

export type AltaUserRef = {
  createdByName?: string | null;
  createdBy?: { name?: string | null } | null;
};

/** Nombre del operador que dio de alta. Sin dato si el registro es anterior o se perdió el usuario. */
export function createdByLabel(customer: AltaUserRef): string {
  const stored = customer.createdByName?.trim();
  if (stored) return stored;
  const live = customer.createdBy?.name?.trim();
  if (live) return live;
  return SIN_DATO;
}

export function selectedAltaUserIds(userId1?: string | null, userId2?: string | null): string[] {
  const ids: string[] = [];
  for (const raw of [userId1, userId2]) {
    const id = raw?.trim();
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, 2);
}

export type RegistroFilterInput = {
  query?: string | null;
  userIds?: string[] | null;
  /** Nombres actuales de los usuarios elegidos, para cruzar altas sin `createdById`. */
  userNamesById?: Record<string, string>;
  platform?: string | null;
  /** Número de semanas, `"none"` para clientes sin plazo, o vacío para no filtrar. */
  totalWeeks?: string | number | null;
};

function parsePlatform(value: string | null | undefined): Platform | undefined {
  const raw = value?.trim().toUpperCase();
  if (raw === "PAYJOY" || raw === "KREDIYA") return raw;
  return undefined;
}

function parsePlazo(value: string | number | null | undefined): number | "none" | undefined {
  if (value == null || value === "") return undefined;
  if (value === "none") return "none";
  const n = typeof value === "number" ? value : Number(String(value).trim());
  if (Number.isInteger(n) && n > 0) return n;
  return undefined;
}

function searchWhere(query: string): Prisma.CustomerWhereInput {
  const q = query.trim();
  const platform = parsePlatform(q);
  const barcodeNeedles = barcodeSearchNeedles(q);
  return {
    OR: [
      { fullName: { contains: q, mode: "insensitive" } },
      ...barcodeNeedles.map((needle) => ({
        barcodeId: { contains: needle, mode: "insensitive" as const },
      })),
      { phone: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
      { imei: { contains: q, mode: "insensitive" } },
      { tagCurp: { contains: q, mode: "insensitive" } },
      { createdByName: { contains: q, mode: "insensitive" } },
      { createdBy: { name: { contains: q, mode: "insensitive" } } },
      ...(platform ? [{ platform }] : []),
    ],
  };
}

/**
 * Filtros de Registro combinados con AND:
 * búsqueda de texto + hasta dos usuarios de alta + plataforma + plazo.
 */
export function buildRegistroWhere(input: RegistroFilterInput): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [];
  const altaIds = selectedAltaUserIds(input.userIds?.[0], input.userIds?.[1]);

  if (altaIds.length > 0) {
    const names = altaIds
      .map((id) => input.userNamesById?.[id]?.trim())
      .filter((name): name is string => Boolean(name));
    const or: Prisma.CustomerWhereInput[] = [{ createdById: { in: altaIds } }];
    if (names.length > 0) {
      or.push({ createdByName: { in: names, mode: "insensitive" } });
    }
    and.push({ OR: or });
  }

  const platform = parsePlatform(input.platform);
  if (platform) and.push({ platform });

  const plazo = parsePlazo(input.totalWeeks);
  if (plazo === "none") {
    and.push({
      OR: [{ credits: { none: {} } }, { credits: { every: { totalWeeks: null } } }],
    });
  } else if (typeof plazo === "number") {
    and.push({ credits: { some: { totalWeeks: plazo } } });
  }

  const query = input.query?.trim() ?? "";
  if (query) and.push(searchWhere(query));

  if (and.length === 0) return {};
  if (and.length === 1) return and[0]!;
  return { AND: and };
}
