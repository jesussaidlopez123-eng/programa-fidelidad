import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeBarcode, parseLoyaltyBarcode } from "@/lib/utils";

describe("normalizeBarcode", () => {
  it("trim + uppercase", () => {
    assert.equal(normalizeBarcode("  crd-000123  "), "CRD-000123");
  });

  it("strips scanner CR/LF/NUL/tab", () => {
    assert.equal(normalizeBarcode("CRD-000123\r\n"), "CRD-000123");
    assert.equal(normalizeBarcode("CRD-000123\u0000"), "CRD-000123");
    assert.equal(normalizeBarcode("CRD-000123\t"), "CRD-000123");
  });

  it("pads leading zeros for short sequences", () => {
    assert.equal(normalizeBarcode("CRD-123"), "CRD-000123");
    assert.equal(normalizeBarcode("crd-12"), "CRD-000012");
    assert.equal(normalizeBarcode("123"), "CRD-000123");
    assert.equal(normalizeBarcode("000123"), "CRD-000123");
  });

  it("accepts CRD without hyphen", () => {
    assert.equal(normalizeBarcode("CRD000123"), "CRD-000123");
  });

  it("takes first token if scanner appends junk", () => {
    assert.equal(normalizeBarcode("CRD-000123 EXTRA"), "CRD-000123");
  });
});

describe("parseLoyaltyBarcode", () => {
  it("accepts canonical codes", () => {
    const result = parseLoyaltyBarcode("crd-123\r");
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.barcodeId, "CRD-000123");
  });

  it("rejects empty", () => {
    const result = parseLoyaltyBarcode("   ");
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "empty");
  });

  it("rejects invalid format with clear Spanish error", () => {
    const result = parseLoyaltyBarcode("ABC-ZZZ");
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.reason, "format");
      assert.match(result.error, /Formato de código no válido/);
      assert.match(result.error, /CRD-######/);
    }
  });
});
