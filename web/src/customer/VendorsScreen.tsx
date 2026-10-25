import { useMemo } from 'react';
import type { Hold } from '../../../module_bindings/types';
import { VendorCheckBlock } from './CaseScreen';
import { Link, caseHref } from './router';
import { PageTitle, type LedgerRows } from './Screens';
import { vendorChecks, type VendorCheck } from './vendorCheck';
import { dayDate, evidenceOf, holdStatusWord, money, plural } from './model';

// Vendors as the ledger knows them from public rows: invoice match rows (name, totals), vendor-check tasks
// (name, the day the bank details changed) and bank-change holds. Bank account numbers are never public (G12).
type VendorView = {
  id: number;
  name: string;
  invoices: number;
  cents: bigint;
  held: number;
  bankChangedDay?: number;
  bankHolds: Hold[];
  checks: VendorCheck[];
};

export function VendorsScreen({ rows }: { rows: LedgerRows }) {
  const { matches, tasks, holds, events, today } = rows;
  const vendors = useMemo(() => {
    const by = new Map<number, VendorView>();
    const get = (id: number, name?: string) => {
      let v = by.get(id);
      if (!v) {
        v = { id, name: name ?? `Vendor ${id}`, invoices: 0, cents: 0n, held: 0, bankHolds: [], checks: [] };
        by.set(id, v);
      } else if (name && v.name.startsWith('Vendor ')) v.name = name;
      return v;
    };
    const holdByRef = new Map(holds.map(h => [h.txnRef, h]));
    for (const m of matches) {
      if (m.kind !== 'invoice') continue;
      const ev = evidenceOf(m);
      if (typeof ev.vendorId !== 'number') continue;
      const v = get(ev.vendorId, ev.vendorName);
      v.invoices++;
      v.cents += m.cents;
      const h = holdByRef.get(m.txnRef);
      if (h) v.held++;
      if (h && h.code === 'vendor_bank_change') {
        v.bankHolds.push(h);
        if (ev.bankChangedDay !== undefined) v.bankChangedDay = Math.max(v.bankChangedDay ?? 0, ev.bankChangedDay);
      }
    }
    for (const c of vendorChecks(tasks)) {
      if (c.vendorId === undefined) continue;
      const v = get(c.vendorId, c.vendorName);
      v.checks.push(c);
      // a change dated after today is not on file yet as far as the controller can see
      if (c.bankChangedDay !== undefined && today !== undefined && c.bankChangedDay <= today) v.bankChangedDay = Math.max(v.bankChangedDay ?? 0, c.bankChangedDay);
    }
    // a bank change recorded in the audit trail, ref = vendor id, detail "day <n>"
    for (const e of events) {
      if (e.action !== 'vendor_bank_change') continue;
      const id = Number(e.ref);
      const d = Number(/day (\d+)/.exec(e.detail)?.[1]);
      if (Number.isInteger(id) && Number.isFinite(d) && (today === undefined || d <= today)) {
        const v = get(id);
        v.bankChangedDay = Math.max(v.bankChangedDay ?? 0, d);
      }
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [matches, tasks, holds, events, today]);

  return (
    <>
      <PageTitle
        title="Vendors"
        sub="The repair shops and parts vendors that bill you, what Caliber has read from them, and every bank change it caught."
      />
      <p className="cv-note cv-vendor-scope">
        Business only, nothing on people: Caliber sends the vendor's business name for a business credit report, public records (liens, judgments,
        bankruptcy) and an OFAC screen. No consumer credit, no driver or person data. Checks marked FIXTURE are hand-authored while the credit bureau's sandbox is pending.
      </p>
      {vendors.length === 0 ? (
        <p className="cv-empty">No vendor invoices yet. Send a repair invoice statement and the vendors on it show here.</p>
      ) : (
        <ul className="cv-vendors">
          {vendors.map(v => (
            <VendorCard key={v.id} v={v} />
          ))}
        </ul>
      )}
    </>
  );
}

function VendorCard({ v }: { v: VendorView }) {
  // newest check per trigger: the bank-change check first, then the first-invoice check
  const shown = useMemo(() => {
    const seen = new Set<string>();
    return v.checks
      .filter(c => (seen.has(c.trigger) ? false : (seen.add(c.trigger), true)))
      .sort((a, b) => (a.trigger === 'bank_change' ? -1 : b.trigger === 'bank_change' ? 1 : 0));
  }, [v.checks]);
  return (
    <li className="cv-vendor" data-vendor={v.id}>
      <div className="cv-vendor-top">
        <h2 className="cv-vendor-name">{v.name}</h2>
        <span className="cv-vendor-stats">
          {v.invoices ? (
            <>
              {plural(v.invoices, 'invoice')} read, <span className="cv-money">{money(v.cents)}</span>
              {v.held ? `, ${v.held} held` : ''}
            </>
          ) : (
            'No invoices read yet'
          )}
        </span>
      </div>
      <p className="cv-vendor-bank">
        {v.bankChangedDay !== undefined && v.bankChangedDay > 0 ? (
          <>Bank details changed on {dayDate(v.bankChangedDay)}. Caliber holds every invoice that arrives soon after a change until you confirm it by a call-back.</>
        ) : (
          <>No bank change on file.</>
        )}
      </p>
      {v.bankHolds.length ? (
        <ul className="cv-held">
          {v.bankHolds.map(h => (
            <li key={h.txnRef}>
              <Link to={caseHref(h.txnRef)} className="cv-held-link">
                <span className="cv-held-ref">Invoice {h.txnRef}</span>
                <span className="cv-held-text">Held after the bank change, {dayDate(h.day)}.</span>
                <span className="cv-held-status">{holdStatusWord(h.status)}</span>
                <span className="cv-money cv-held-amt">{money(h.cents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {shown.map(c => (
        <VendorCheckBlock key={String(c.task.id)} check={c} scopeNote={false} title={c.trigger === 'bank_change' ? 'Vendor check after the bank change' : c.trigger === 'first_invoice' ? 'Vendor check on the first invoice' : 'Vendor check'} />
      ))}
    </li>
  );
}
