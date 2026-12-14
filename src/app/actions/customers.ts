"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { Prisma, type Platform } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/session";
import { formatBarcode, parseBarcodeSequence } from "@/lib/barcode";
import { barcodeSearchNeedles, normalizeBarcode, parseLoyaltyBarcode } from "@/lib/utils";

const customerListInclude = {
  credits: {
    orderBy: { createdAt: "desc" as const },
    include: {
      _count: { select: { payments: true } },
      payments: {
        orderBy: { paymentDate: "desc" as const },
        take: 1,
        select: { paymentDate: true },
      },
    },
  },
  rewards: {
    select: {
      id: true,
      rewardName: true,
      status: true,
    },
  },
};

export async function listCustomers() {
  await requireUser(["ADMIN"]);
  return prisma.customer.findMany({
    orderBy: { createdAt: "desc" },
    include: customerListInclude,
  });
}

/** Búsqueda de Registro: contains case-insensitive en Postgres (mode: insensitive). */
export async function searchCustomers(query: string) {
  await requireUser(["ADMIN"]);
  const q = query.trim();
  if (!q) return listCustomers();

  const platform =
    q.toUpperCase() === "PAYJOY" || q.toUpperCase() === "KREDIYA"
      ? (q.toUpperCase() as Platform)
      : undefined;

  const barcodeNeedles = barcodeSearchNeedles(q);

  return prisma.customer.findMany({
    where: {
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
        ...(platform ? [{ platform }] : []),
      ],
    },
    orderBy: { createdAt: "desc" },
    include: customerListInclude,
  });
}

export async function getCustomer(id: string) {
  await requireUser();
  return prisma.customer.findUnique({
    where: { id },
    include: {
      credits: { orderBy: { createdAt: "desc" } },
      rewards: { orderBy: { unlockedAt: "desc" } },
    },
  });
}

export type BarcodeCheck =
  | { ok: true; barcodeId: string }
  | {
      ok: false;
      error: string;
      reason: "empty" | "format" | "too_long" | "taken";
    };

export async function checkBarcode(raw: string): Promise<BarcodeCheck> {
  await requireUser();
  const parsed = parseLoyaltyBarcode(raw);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, reason: parsed.reason };
  }
  const { barcodeId } = parsed;

  // Exacto primero; fallback insensitive por datos viejos con distinta capitalización.
  const owner =
    (await prisma.customer.findUnique({
      where: { barcodeId },
      select: { fullName: true },
    })) ??
    (await prisma.customer.findFirst({
      where: { barcodeId: { equals: barcodeId, mode: "insensitive" } },
      select: { fullName: true },
    }));

  if (owner) {
    return {
      ok: false,
      reason: "taken",
      error: `Código ya registrado: ${barcodeId} pertenece a ${owner.fullName}. Usa otra tarjeta, o ve a Recepción de abono si buscabas a ese cliente.`,
    };
  }
  return { ok: true, barcodeId };
}

export async function generateBarcode(): Promise<{ ok: true; barcodeId: string }> {
  await requireUser();
  return { ok: true, barcodeId: await nextBarcodeId() };
}

export type CreateCustomerResult =
  | { ok: true; customerId: string; barcodeId: string }
  | { ok: false; error: string; needsImeiConfirm?: boolean };

export async function createCustomerWithCredit(formData: FormData): Promise<CreateCustomerResult> {
  const user = await requireUser();

  const parsedBarcode = parseLoyaltyBarcode(String(formData.get("barcodeId") ?? ""));
  const barcodeId = parsedBarcode.ok ? parsedBarcode.barcodeId : "";
  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const platformRaw = String(formData.get("platform") ?? "");
  const model = String(formData.get("model") ?? "").trim();
  const imei = String(formData.get("imei") ?? "").replace(/[\s-]/g, "");
  const tagCurp = String(formData.get("tagCurp") ?? "").trim().toUpperCase();
  const installmentAmount = Number(formData.get("installmentAmount") ?? 0);
  const totalWeeksRaw = String(formData.get("totalWeeks") ?? "").trim();
  const totalWeeks = Number(totalWeeksRaw);
  const imeiConfirmed = formData.get("imeiConfirmed") === "1";

  if (!parsedBarcode.ok) {
    return {
      ok: false,
      error:
        parsedBarcode.reason === "empty"
          ? "Falta el código de la tarjeta. Escanéala primero."
          : parsedBarcode.error,
    };
  }
  if (!fullName) return { ok: false, error: "El nombre es obligatorio." };
  if (!phone) return { ok: false, error: "El número de teléfono es obligatorio." };
  if (platformRaw !== "PAYJOY" && platformRaw !== "KREDIYA") {
    return { ok: false, error: "Elige la plataforma (PAYJOY o KREDIYA)." };
  }
  const platform: Platform = platformRaw;
  if (!model) return { ok: false, error: "El modelo es obligatorio." };
  if (!imei) return { ok: false, error: "El IMEI es obligatorio." };
  if (!tagCurp) return { ok: false, error: "El TAG/CURP es obligatorio." };
  if (!Number.isFinite(installmentAmount) || installmentAmount <= 0) {
    return { ok: false, error: "Indica un monto de abono válido." };
  }
  if (!totalWeeksRaw || !Number.isInteger(totalWeeks) || totalWeeks <= 0) {
    return { ok: false, error: "Indica las semanas totales del crédito (número entero positivo)." };
  }

  if (!/^\d{15}$/.test(imei) && !imeiConfirmed) {
    return {
      ok: false,
      needsImeiConfirm: true,
      error: "El IMEI normalmente tiene 15 dígitos numéricos. Revísalo o confirma que es correcto.",
    };
  }

  try {
    const customer = await prisma.customer.create({
      data: {
        fullName,
        phone,
        barcodeId,
        platform,
        model,
        imei,
        tagCurp,
        createdById: user.id,
        createdByName: user.name,
        credits: {
          create: {
            concept: `${platform} · ${model}`,
            totalAmount: 0,
            balance: 0,
            installmentAmount,
            totalInstallments: 0,
            totalWeeks,
            paidInstallments: 0,
            currentStreak: 0,
            status: "ACTIVE",
          },
        },
      },
    });

    revalidatePath("/customers");
    revalidatePath("/");
    return { ok: true, customerId: customer.id, barcodeId };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const owner = await prisma.customer.findUnique({
        where: { barcodeId },
        select: { fullName: true },
      });
      return {
        ok: false,
        error: owner
          ? `El código ${barcodeId} ya pertenece al cliente ${owner.fullName}.`
          : `El código ${barcodeId} ya está en uso.`,
      };
    }
    throw error;
  }
}

export async function deleteCustomer(
  customerId: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireUser(["ADMIN"]);
  if (!password) return { ok: false, error: "Escribe tu contraseña para confirmar." };

  const account = await prisma.user.findUnique({
    where: { id: admin.id },
    select: { passwordHash: true },
  });
  const valid = account ? await bcrypt.compare(password, account.passwordHash) : false;
  if (!valid) return { ok: false, error: "Contraseña incorrecta. No se eliminó nada." };

  try {
    // Créditos, pagos y premios se eliminan en cascada (onDelete: Cascade en el esquema).
    await prisma.customer.delete({ where: { id: customerId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return { ok: false, error: "El cliente ya no existe." };
    }
    throw error;
  }

  revalidatePath("/customers");
  revalidatePath("/rewards");
  revalidatePath("/");
  return { ok: true };
}

async function nextBarcodeId() {
  const [customers, settings] = await Promise.all([
    prisma.customer.findMany({ select: { barcodeId: true } }),
    prisma.appSettings.findUnique({
      where: { id: "default" },
      select: { nextCardSequence: true },
    }),
  ]);
  const used = new Set(customers.map((item) => item.barcodeId));
  let maxUsed = 0;
  for (const customer of customers) {
    const sequence = parseBarcodeSequence(customer.barcodeId);
    if (sequence != null && sequence > maxUsed) maxUsed = sequence;
  }
  // Respeta códigos ya reservados por lotes impresos (sin cliente aún).
  const reservedNext = settings?.nextCardSequence ?? 1;
  let sequence = Math.max(maxUsed + 1, reservedNext, 1);
  let candidate = formatBarcode(sequence);
  while (used.has(candidate)) {
    sequence += 1;
    candidate = formatBarcode(sequence);
  }
  return normalizeBarcode(candidate);
}
