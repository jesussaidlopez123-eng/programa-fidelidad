import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  barcodeSearchNeedles,
  normalizeBarcode,
  parseLoyaltyBarcode,
  replaceScannerHyphenLookalikes,
} from "@/lib/utils";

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

  it("treats scanner acute accent as the printed hyphen", () => {
    assert.equal(normalizeBarcode("CRD´000123"), "CRD-000123");
    assert.equal(normalizeBarcode("crd´000123"), "CRD-000123");
    assert.equal(normalizeBarcode("  CRD´000123  "), "CRD-000123");
    assert.equal(normalizeBarcode("CRD´123"), "CRD-000123");
  });

  it("treats apostrophe and similar quote/accent chars as hyphen", () => {
    const variants = [
      "CRD'000123",
      "CRD`000123",
      "CRD‘000123",
      "CRD’000123",
      "CRD′000123",
      "CRDʼ000123",
      "CRDʹ000123",
      'CRD"000123',
      "CRD“000123",
      "CRD”000123",
      "CRD–000123",
      "CRD—000123",
      "CRD−000123",
      "CRD\u00B4000123",
      "CRD\u0301000123",
    ];
    for (const raw of variants) {
      assert.equal(normalizeBarcode(raw), "CRD-000123", raw);
    }
  });

  it("keeps canonical hyphen codes unchanged", () => {
    assert.equal(normalizeBarcode("CRD-000123"), "CRD-000123");
    assert.equal(replaceScannerHyphenLookalikes("CRD-000123"), "CRD-000123");
  });
});

describe("parseLoyaltyBarcode", () => {
  it("accepts canonical codes", () => {
    const result = parseLoyaltyBarcode("crd-123\r");
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.barcodeId, "CRD-000123");
  });

  it("accepts scanned CRD´000123 as printed CRD-000123", () => {
    for (const raw of ["CRD´000123", "crd´000123", "CRD'000123", "crd'000123", "CRD`000123"]) {
      const result = parseLoyaltyBarcode(raw);
      assert.equal(result.ok, true, raw);
      if (result.ok) assert.equal(result.barcodeId, "CRD-000123");
    }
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

describe("barcodeSearchNeedles", () => {
  it("adds hyphen form so Registro finds printed codes", () => {
    const needles = barcodeSearchNeedles("CRD´000123");
    assert.ok(needles.includes("CRD´000123"));
    assert.ok(needles.some((needle) => needle.includes("CRD-000123") || needle === "CRD-000123"));
    assert.ok(needles.includes("CRD-000123"));
  });

  it("maps typed apostrophe searches", () => {
    const needles = barcodeSearchNeedles("crd'000123");
    assert.ok(needles.includes("CRD-000123"));
  });
});
