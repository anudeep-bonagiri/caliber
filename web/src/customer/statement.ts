// A statement file read in the browser before it is sent: which layout, how many rows, the date range and the
// total. Layouts and units are docs/CONNECTORS.md: money is dollars with exactly two decimals, converted to integer
// cents by string arithmetic (BigInt), never a float. The upload service and the watcher check the file again;
// this preview only tells the controller what they are about to send.

export type Layout = 'card' | 'toll' | 'invoice';

const HEADERS: Record<Layout, string[]> = {
  card: ['transaction_id', 'posting_date', 'transaction_time_utc', 'card_number', 'driver_id', 'merchant_name', 'site_name', 'site_lat', 'site_lon', 'gallons', 'total_amount'],
  toll: ['transaction_id', 'posting_date', 'transaction_time_utc', 'plate', 'plaza_id', 'plaza_name', 'amount'],
  invoice: ['invoice_number', 'vendor_id', 'po_number', 'received_date', 'item', 'quantity', 'unit_price', 'total_amount', 'document_ref'],
};
const ID_COL: Record<Layout, string> = { card: 'transaction_id', toll: 'transaction_id', invoice: 'invoice_number' };
const DATE_COL: Record<Layout, string> = { card: 'posting_date', toll: 'posting_date', invoice: 'received_date' };
const AMOUNT_COL: Record<Layout, string> = { card: 'total_amount', toll: 'amount', invoice: 'total_amount' };

export const LAYOUT_WORD: Record<Layout, string> = { card: 'Fuel card statement', toll: 'Toll statement', invoice: 'Repair invoices' };
export const ROW_WORD: Record<Layout, [string, string]> = { card: ['fuel charge', 'fuel charges'], toll: ['toll', 'tolls'], invoice: ['invoice', 'invoices'] };

export type Preview =
  | { ok: true; layout: Layout; rows: number; ids: string[]; firstDate: string; lastDate: string; totalCents: bigint; problems: string[] }
  | { ok: false; reason: string };

/** RFC 4180: commas, quoted fields with doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

/** "412.00" -> 41200n; anything without exactly two decimals is null (the watcher rejects it too). */
export function centsOf(text: string): bigint | null {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const v = BigInt(m[2]) * 100n + BigInt(m[3]);
  return m[1] ? -v : v;
}

/** 41200n -> "$412.00", by string arithmetic. */
export function dollars(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}$${whole}.${frac}`;
}

export function previewOf(text: string): Preview {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const header = (rows[0] ?? []).map(h => h.trim());
  const layout = (Object.keys(HEADERS) as Layout[]).find(k => HEADERS[k].length === header.length && HEADERS[k].every((h, i) => h === header[i]));
  if (!layout) {
    return { ok: false, reason: "The first row isn't one of the three statements Caliber reads (fuel card, toll statement, repair invoices). Download a sample to see the columns." };
  }
  const col = (name: string) => header.indexOf(name);
  const [ci, cd, ca] = [col(ID_COL[layout]), col(DATE_COL[layout]), col(AMOUNT_COL[layout])];
  const ids: string[] = [];
  const problems: string[] = [];
  let total = 0n;
  let first = '';
  let last = '';
  rows.slice(1).forEach((cells, k) => {
    if (cells.every(c => c.trim() === '')) return;
    const line = k + 2;
    if (cells.length !== header.length) {
      problems.push(`Line ${line} has ${cells.length} columns; the header has ${header.length}.`);
      return;
    }
    ids.push(cells[ci]);
    const d = cells[cd].trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      if (!first || d < first) first = d;
      if (!last || d > last) last = d;
    } else problems.push(`Line ${line}: the date "${d}" is not YYYY-MM-DD.`);
    const c = centsOf(cells[ca]);
    if (c === null) problems.push(`Line ${line}: the amount "${cells[ca]}" needs exactly two decimals.`);
    else total += c;
  });
  if (ids.length === 0) return { ok: false, reason: 'The file has a header but no rows.' };
  return { ok: true, layout, rows: ids.length, ids, firstDate: first, lastDate: last, totalCents: total, problems: problems.slice(0, 3) };
}
