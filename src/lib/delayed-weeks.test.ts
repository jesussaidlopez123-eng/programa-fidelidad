import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { delayedWeeks } from "@/lib/delayed-weeks";

/** Mediodía UTC cae el mismo día de calendario en America/Hermosillo. */
function atNoonUtc(isoDate: string) {
  return new Date(`${isoDate}T12:00:00.000Z`);
}

describe("delayedWeeks — ciclo semanal desde alta o último abono", () => {
  it("alta un martes: el martes siguiente todavía es 0; al día siguiente es 1", () => {
    // 2026-03-03 es martes.
    const alta = atNoonUtc("2026-03-03");
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-09") }), 0);
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-10") }), 0);
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-11") }), 1);
  });

  it("sigue sumando cada martes vencido sin abono", () => {
    const alta = atNoonUtc("2026-03-03");
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-17") }), 1);
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-18") }), 2);
    assert.equal(delayedWeeks({ altaAt: alta, now: atNoonUtc("2026-03-25") }), 3);
  });

  it("al abonar, reinicia a 0 y el ciclo parte de ese pago", () => {
    const alta = atNoonUtc("2026-03-03");
    const paidLate = atNoonUtc("2026-03-20");
    assert.equal(
      delayedWeeks({ altaAt: alta, lastPaymentAt: paidLate, now: atNoonUtc("2026-03-20") }),
      0,
    );
    assert.equal(
      delayedWeeks({ altaAt: alta, lastPaymentAt: paidLate, now: atNoonUtc("2026-03-27") }),
      0,
    );
    assert.equal(
      delayedWeeks({ altaAt: alta, lastPaymentAt: paidLate, now: atNoonUtc("2026-03-28") }),
      1,
    );
  });

  it("crédito completado muestra 0", () => {
    assert.equal(
      delayedWeeks({
        altaAt: atNoonUtc("2026-01-06"),
        now: atNoonUtc("2026-03-20"),
        creditStatus: "COMPLETED",
      }),
      0,
    );
  });
});
