/**
 * GST billing calculation - the server is the source of truth for every invoice.
 * This is the same algorithm as the frontend preview (src/lib/gst.ts), so what the
 * shopkeeper sees while billing is exactly what gets saved.
 *
 *  - Prices are ex-GST.
 *  - A flat bill discount is shared across items in proportion to their value,
 *    so tax is always charged on the discounted (taxable) value.
 *  - Same-state sale  -> tax split equally into CGST + SGST.
 *  - Other-state sale -> full tax as IGST.
 *  - Grand total is rounded to the nearest rupee; the difference is the round-off.
 */
export interface BillLineInput {
  quantity: number;
  price: number;
  gstRate: number;
}

export interface BillLineResult {
  gross: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface BillResult {
  lines: BillLineResult[];
  grossAmount: number;
  discount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  roundOff: number;
  total: number;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function calcBill(items: BillLineInput[], discount: number, isInterState: boolean): BillResult {
  const grossAmount = items.reduce((s, i) => s + i.quantity * i.price, 0);
  const disc = Math.min(Math.max(discount || 0, 0), grossAmount);

  const lines: BillLineResult[] = items.map((i) => {
    const gross = i.quantity * i.price;
    const share = grossAmount > 0 ? (disc * gross) / grossAmount : 0;
    const taxable = gross - share;
    const tax = (taxable * i.gstRate) / 100;
    const cgst = isInterState ? 0 : tax / 2;
    const sgst = isInterState ? 0 : tax / 2;
    const igst = isInterState ? tax : 0;
    return {
      gross: round2(gross),
      taxable: round2(taxable),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      total: round2(taxable + tax),
    };
  });

  const taxable = round2(lines.reduce((s, l) => s + l.taxable, 0));
  const cgst = round2(lines.reduce((s, l) => s + l.cgst, 0));
  const sgst = round2(lines.reduce((s, l) => s + l.sgst, 0));
  const igst = round2(lines.reduce((s, l) => s + l.igst, 0));
  const totalTax = round2(cgst + sgst + igst);
  const raw = taxable + totalTax;
  const total = Math.round(raw);
  const roundOff = round2(total - raw);

  return { lines, grossAmount: round2(grossAmount), discount: round2(disc), taxable, cgst, sgst, igst, totalTax, roundOff, total };
}
