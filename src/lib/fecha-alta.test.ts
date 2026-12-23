import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatBusinessDate } from "./business-time";

describe("fecha de alta dd/mm/aaaa", () => {
  it("usa el día de calendario del negocio, no el día UTC", () => {
    // 04 mar 2026 05:30 UTC = 03 mar 2026 22:30 en Hermosillo (UTC-7).
    assert.equal(formatBusinessDate("2026-03-04T05:30:00.000Z"), "03/03/2026");
  });

  it("rellena día y mes con cero", () => {
    assert.equal(formatBusinessDate("2026-01-06T19:00:00.000Z"), "06/01/2026");
  });
});
