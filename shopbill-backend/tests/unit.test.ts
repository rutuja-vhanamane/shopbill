import { describe, expect, it } from "vitest";
import { calcBill } from "../src/lib/gst.js";
import { rupeesInWords } from "../src/lib/words.js";

describe("calcBill (GST)", () => {
  it("splits intra-state tax into CGST + SGST", () => {
    const b = calcBill([{ quantity: 2, price: 100, gstRate: 18 }], 0, false);
    expect(b).toMatchObject({ taxable: 200, cgst: 18, sgst: 18, igst: 0, total: 236, roundOff: 0 });
  });

  it("charges the full tax as IGST for inter-state sales", () => {
    const b = calcBill([{ quantity: 2, price: 100, gstRate: 18 }], 0, true);
    expect(b).toMatchObject({ taxable: 200, cgst: 0, sgst: 0, igst: 36, total: 236 });
  });

  it("shares a discount across items in proportion and taxes the discounted value", () => {
    const b = calcBill(
      [
        { quantity: 1, price: 100, gstRate: 5 },
        { quantity: 1, price: 300, gstRate: 18 },
      ],
      40,
      false
    );
    expect(b.taxable).toBe(360);
    expect(b.cgst + b.sgst).toBeCloseTo(53.1, 2); // 4.50 + 48.60
    expect(b.total).toBe(413);
    expect(b.roundOff).toBe(-0.1);
  });

  it("rounds the grand total to the nearest rupee and reports the round-off", () => {
    const b = calcBill(
      [
        { quantity: 3, price: 24, gstRate: 18 },
        { quantity: 2, price: 14, gstRate: 12 },
        { quantity: 5, price: 25, gstRate: 0 },
      ],
      0,
      false
    );
    const raw = 72 * 1.18 + 28 * 1.12 + 125; // 241.32
    expect(b.total).toBe(241);
    expect(b.roundOff).toBeCloseTo(241 - raw, 2);
  });

  it("caps the discount at the bill amount", () => {
    const b = calcBill([{ quantity: 1, price: 50, gstRate: 18 }], 999, false);
    expect(b.discount).toBe(50);
    expect(b.total).toBe(0);
  });
});

describe("rupeesInWords (Indian numbering)", () => {
  it.each([
    [0, "Zero"],
    [44, "Forty Four"],
    [236, "Two Hundred Thirty Six"],
    [1000, "One Thousand"],
    [12_345, "Twelve Thousand Three Hundred Forty Five"],
    [100_000, "One Lakh"],
    [123_456, "One Lakh Twenty Three Thousand Four Hundred Fifty Six"],
    [10_000_000, "One Crore"],
    [25_050_505, "Two Crore Fifty Lakh Fifty Thousand Five Hundred Five"],
  ])("%i -> %s", (n, words) => {
    expect(rupeesInWords(n)).toBe(words);
  });
});
