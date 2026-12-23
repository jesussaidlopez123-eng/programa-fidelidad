import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SIN_DATO,
  buildRegistroWhere,
  createdByLabel,
  selectedAltaUserIds,
  summarizeRegistroCharts,
} from "@/lib/registro-filters";

describe("createdByLabel", () => {
  it("usa el nombre guardado al dar de alta", () => {
    assert.equal(createdByLabel({ createdByName: "HUATABAMPO" }), "HUATABAMPO");
  });

  it("cae al usuario vivo si no hay nombre guardado", () => {
    assert.equal(createdByLabel({ createdBy: { name: "ALLENDE" } }), "ALLENDE");
  });

  it("muestra Sin dato si no hay usuario de alta", () => {
    assert.equal(createdByLabel({}), SIN_DATO);
    assert.equal(createdByLabel({ createdByName: "  " }), SIN_DATO);
  });
});

describe("selectedAltaUserIds", () => {
  it("acepta uno o dos usuarios distintos", () => {
    assert.deepEqual(selectedAltaUserIds("a", ""), ["a"]);
    assert.deepEqual(selectedAltaUserIds("a", "b"), ["a", "b"]);
  });

  it("no duplica el mismo usuario", () => {
    assert.deepEqual(selectedAltaUserIds("a", "a"), ["a"]);
  });
});

describe("buildRegistroWhere", () => {
  it("combina usuario, plataforma, plazo y búsqueda con AND", () => {
    const where = buildRegistroWhere({
      query: "maria",
      userIds: ["u1", "u2"],
      userNamesById: { u1: "HUATABAMPO", u2: "ALLENDE" },
      platform: "PAYJOY",
      totalWeeks: "12",
    });
    assert.ok(where.AND && Array.isArray(where.AND));
    assert.equal(where.AND.length, 4);
  });

  it("un solo filtro no envuelve en AND", () => {
    const where = buildRegistroWhere({ platform: "KREDIYA" });
    assert.equal(where.platform, "KREDIYA");
    assert.equal(where.AND, undefined);
  });

  it("la búsqueda de código sigue aceptando acento del escáner", () => {
    const where = buildRegistroWhere({ query: "CRD´000123" });
    const or = where.OR ?? [];
    const needles = or
      .map((clause) => ("barcodeId" in clause ? clause.barcodeId : null))
      .filter(Boolean);
    assert.ok(
      needles.some(
        (needle) =>
          needle &&
          typeof needle === "object" &&
          "contains" in needle &&
          needle.contains === "CRD-000123",
      ),
    );
  });
});

describe("summarizeRegistroCharts", () => {
  it("cuenta abonos totales aunque la racha se haya cortado", () => {
    const summary = summarizeRegistroCharts([
      {
        createdByName: "HUATABAMPO",
        platform: "PAYJOY",
        credits: [{ currentStreak: 0, _count: { payments: 6 } }],
      },
      {
        createdByName: null,
        platform: "KREDIYA",
        credits: [{ currentStreak: 2, _count: { payments: 0 } }],
      },
    ]);
    assert.equal(summary.clientes, 2);
    assert.equal(summary.abonosTotales, 6);
    assert.equal(summary.clientesQueAbonaron, 1);
    assert.equal(summary.clientesConRacha, 1);
    assert.equal(summary.byUser[0]?.label, "HUATABAMPO");
    assert.equal(summary.byUser[0]?.abonos, 6);
    assert.ok(summary.byUser.some((bar) => bar.label === SIN_DATO));
  });
});
