import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { config } from "../config.js";
import { rupeesInWords } from "../lib/words.js";
import type { ShopRow } from "../lib/mappers.js";
import type { loadInvoice } from "./invoiceService.js";

type Invoice = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>;

// The built-in PDF fonts have no rupee sign, so the invoice embeds Noto Sans (SIL Open Font License, see
// assets/fonts/OFL.txt). Use the COMPLETE font files: PDFKit de-duplicates fonts by name, so mixing Noto's
// separate "latin" and "latin-ext" subset files silently drops one of them and the rupee sign shows as a box.
// The path is the same from src/ (dev) and dist/ (build): both sit two levels below the project root.
const fontDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../assets/fonts");
const FONT = {
  regular: path.join(fontDir, "NotoSans_400Regular.ttf"),
  bold: path.join(fontDir, "NotoSans_700Bold.ttf"),
};

const BRAND = "#0f766e";
const INK = "#0f172a";
const MUTED = "#64748b";
const LINE = "#e2e8f0";

const numberFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: config.timezone, dateStyle: "medium", timeStyle: "short" });

export function buildUpiLink(upiId: string, shopName: string, amount: number, invoiceNo: string) {
  return (
    `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(shopName)}` +
    `&am=${amount.toFixed(2)}&tn=${encodeURIComponent("Invoice " + invoiceNo)}&cu=INR`
  );
}

export async function renderInvoicePdf(inv: Invoice, shop: ShopRow): Promise<Buffer> {
  const upiLink = inv.paymentStatus === "unpaid" && shop.upi_id ? buildUpiLink(shop.upi_id, shop.name, inv.total, inv.invoiceNo) : "";
  const qr = upiLink ? await QRCode.toBuffer(upiLink, { width: 220, margin: 1, errorCorrectionLevel: "M" }) : null;

  const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `Invoice ${inv.invoiceNo}`, Author: shop.name } });
  doc.registerFont("R", FONT.regular);
  doc.registerFont("B", FONT.bold);

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = 40;
  const right = 555;
  const width = right - left;

  /** Right-aligns "₹1,234.00" so it ends at xRight. */
  const money = (amount: number, xRight: number, y: number, size: number, bold = false, color = INK, sign = "") => {
    const text = `${sign}₹${numberFmt.format(Math.abs(amount))}`;
    doc.fontSize(size).font(bold ? "B" : "R");
    doc.fillColor(color).text(text, xRight - doc.widthOfString(text), y, { lineBreak: false });
  };

  /* ---------- Header ---------- */
  doc.fillColor(INK).font("B").fontSize(17).text(shop.name, left, 40, { width: 330 });
  doc.font("R").fontSize(9).fillColor(MUTED);
  if (shop.address) doc.text(shop.address, left, doc.y + 2, { width: 300 });
  if (shop.phone) doc.text(`Phone: ${shop.phone}`);
  if (shop.gstin) doc.fillColor(INK).font("B").text(`GSTIN: ${shop.gstin}`);
  const headerBottom = doc.y;

  doc.fillColor(BRAND).font("B").fontSize(15).text("TAX INVOICE", 380, 40, { width: right - 380, align: "right" });
  doc.fillColor(INK).font("B").fontSize(10).text(inv.invoiceNo, 380, 62, { width: right - 380, align: "right" });
  doc.fillColor(MUTED).font("R").fontSize(9).text(dateFmt.format(new Date(inv.date)), 380, 77, { width: right - 380, align: "right" });
  const paid = inv.paymentStatus === "paid";
  doc.fillColor(paid ? "#047857" : "#b45309").font("B").fontSize(10).text(paid ? "PAID" : "UNPAID", 380, 93, { width: right - 380, align: "right" });

  let y = Math.max(headerBottom, 112) + 10;
  doc.moveTo(left, y).lineTo(right, y).strokeColor(LINE).lineWidth(1).stroke();

  /* ---------- Bill to ---------- */
  y += 10;
  doc.fillColor(MUTED).font("B").fontSize(8).text("BILL TO", left, y);
  doc.fillColor(INK).font("B").fontSize(11).text(inv.customerName, left, y + 12, { width: 280 });
  doc.font("R").fontSize(9).fillColor(MUTED);
  if (inv.customerPhone) doc.text(`Phone: ${inv.customerPhone}`);
  if (inv.customerGstin) doc.text(`GSTIN: ${inv.customerGstin}`);
  const billToBottom = doc.y;

  doc.fillColor(MUTED).font("B").fontSize(8).text("PLACE OF SUPPLY", 340, y, { width: right - 340, align: "right" });
  doc.fillColor(INK).font("R").fontSize(10).text(inv.customerState, 340, y + 12, { width: right - 340, align: "right" });
  doc.fillColor(MUTED).fontSize(8.5).text(inv.isInterState ? "Inter-state supply (IGST)" : "Intra-state supply (CGST + SGST)", 340, y + 26, {
    width: right - 340,
    align: "right",
  });
  y = Math.max(billToBottom, y + 42) + 12;

  /* ---------- Items table ---------- */
  const cols = [
    { key: "no", label: "#", w: 20, align: "left" as const },
    { key: "name", label: "Item", w: 135, align: "left" as const },
    { key: "hsn", label: "HSN", w: 42, align: "left" as const },
    { key: "qty", label: "Qty", w: 48, align: "right" as const },
    { key: "rate", label: "Rate", w: 55, align: "right" as const },
    { key: "taxable", label: "Taxable", w: 62, align: "right" as const },
    { key: "gst", label: "GST", w: 30, align: "right" as const },
    { key: "tax", label: "Tax", w: 56, align: "right" as const },
    { key: "total", label: "Total", w: 67, align: "right" as const },
  ];

  const drawTableHead = () => {
    doc.rect(left, y, width, 20).fillColor("#f1f5f9").fill();
    let x = left;
    doc.fillColor(MUTED).font("B").fontSize(8);
    for (const c of cols) {
      doc.text(c.label.toUpperCase(), x + 4, y + 6, { width: c.w - 8, align: c.align, lineBreak: false });
      x += c.w;
    }
    y += 24;
  };
  drawTableHead();

  inv.items.forEach((it, idx) => {
    if (y > 690) {
      doc.addPage();
      y = 40;
      drawTableHead();
    }
    let x = left;
    const cell = (i: number, text: string, bold = false) => {
      const c = cols[i]!;
      doc.fillColor(INK).font(bold ? "B" : "R").fontSize(8.5);
      doc.text(text, x + 4, y, { width: c.w - 8, align: c.align, height: 11, ellipsis: true });
      x += c.w;
    };
    const moneyCell = (i: number, v: number, bold = false) => {
      const c = cols[i]!;
      money(v, x + c.w - 4, y, 8.5, bold);
      x += c.w;
    };
    cell(0, String(idx + 1));
    cell(1, it.name, true);
    cell(2, it.hsn);
    cell(3, `${it.quantity} ${it.unit}`);
    moneyCell(4, it.price);
    moneyCell(5, it.taxable);
    cell(6, `${it.gstRate}%`);
    moneyCell(7, it.cgst + it.sgst + it.igst);
    moneyCell(8, it.total, true);
    y += 19;
    doc.moveTo(left, y - 4).lineTo(right, y - 4).strokeColor(LINE).lineWidth(0.5).stroke();
  });

  /* ---------- Totals ---------- */
  const rows: { label: string; value: number; sign?: string; bold?: boolean }[] = [
    { label: "Subtotal", value: inv.grossAmount },
    ...(inv.discount > 0 ? [{ label: "Discount", value: inv.discount, sign: "- " }] : []),
    { label: "Taxable value", value: inv.taxable },
    ...(inv.isInterState
      ? [{ label: "IGST", value: inv.igst }]
      : [
          { label: "CGST", value: inv.cgst },
          { label: "SGST", value: inv.sgst },
        ]),
    { label: "Round-off", value: inv.roundOff, sign: inv.roundOff < 0 ? "- " : "" },
  ];

  if (y > 640) {
    doc.addPage();
    y = 40;
  }
  y += 8;
  const totalsTop = y;
  const labelX = 340;
  for (const r of rows) {
    doc.fillColor(MUTED).font("R").fontSize(9).text(r.label, labelX, y, { lineBreak: false });
    money(r.value, right, y, 9, false, INK, r.sign ?? "");
    y += 16;
  }
  doc.moveTo(labelX, y + 2).lineTo(right, y + 2).strokeColor("#94a3b8").lineWidth(1).stroke();
  y += 8;
  doc.fillColor(INK).font("B").fontSize(12).text("Grand total", labelX, y, { lineBreak: false });
  money(inv.total, right, y, 12, true);
  y += 22;

  doc.fillColor(MUTED).font("B").fontSize(8).text("AMOUNT IN WORDS", left, totalsTop);
  doc.fillColor(INK).font("R").fontSize(9.5).text(`Rupees ${rupeesInWords(inv.total)} Only`, left, totalsTop + 12, { width: 270 });

  /* ---------- UPI QR for unpaid bills ---------- */
  if (qr) {
    const qrTop = Math.max(y, doc.y) + 14;
    doc.image(qr, left, qrTop, { width: 96 });
    doc.fillColor(INK).font("B").fontSize(10).text("Scan to pay with any UPI app", left + 108, qrTop + 22, { width: 300 });
    doc.fillColor(MUTED).font("R").fontSize(9).text(`UPI ID: ${shop.upi_id}`, left + 108, qrTop + 38, { width: 300 });
    doc.text(`Amount: ₹${numberFmt.format(inv.total)}`, left + 108, qrTop + 52, { width: 300 });
  }

  doc.fillColor(MUTED).font("R").fontSize(8).text(
    "This is a computer generated invoice and does not require a signature. Thank you for shopping with us!",
    left, 790, { width: width, align: "center", lineBreak: false }
  );

  doc.end();
  return done;
}
