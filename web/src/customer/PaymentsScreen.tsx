import { useMemo, useState } from 'react';
import type { Payment } from '../../../module_bindings/types';
import { Link, caseHref } from './router';
import { PageTitle, type LedgerRows } from './Screens';
import { dollars } from './statement';
import { RELEASED_WORD, bankWord, dateForDay, dayDate, namesFrom, paidForWord, plural } from './model';

// Every payment row, newest first. The totals and the CSV are built in the browser from the same rows the
// table shows (every row of the view, no paging), with integer cents by string arithmetic; nothing here can pay.

type Line = { p: Payment; date: string; forWord: string; released: string; bank: string; isCase: boolean };

export function PaymentsScreen({ rows }: { rows: LedgerRows }) {
  const { payments, matches, holds } = rows;
  const [day, setDay] = useState('all');
  const [how, setHow] = useState('all');
  const names = useMemo(() => namesFrom(matches), [matches]);
  const matchByRef = useMemo(() => new Map(matches.map(m => [m.txnRef, m])), [matches]);
  const held = useMemo(() => new Set(holds.map(h => h.txnRef)), [holds]);
  const days = useMemo(() => [...new Set(payments.map(p => p.day))].sort((a, b) => b - a), [payments]);
  const lines = useMemo<Line[]>(
    () =>
      payments
        .filter(p => (day === 'all' || p.day === Number(day)) && (how === 'all' || p.releasedRole === how))
        .sort((a, b) => b.day - a.day || Number(b.at.microsSinceUnixEpoch - a.at.microsSinceUnixEpoch) || a.txnRef.localeCompare(b.txnRef))
        .map(p => ({
          p,
          date: dateForDay(p.day),
          forWord: paidForWord(matchByRef.get(p.txnRef), names) || `Charge ${p.txnRef}`,
          released: RELEASED_WORD[p.releasedRole] ?? 'Released',
          bank: bankWord(p.bankTxnId),
          isCase: held.has(p.txnRef),
        })),
    [payments, day, how, matchByRef, names, held],
  );
  const totals = useMemo(() => {
    const by = new Map<string, { n: number; cents: bigint }>();
    let cents = 0n;
    for (const l of lines) {
      cents += l.p.cents;
      const t = by.get(l.released) ?? { n: 0, cents: 0n };
      t.n++;
      t.cents += l.p.cents;
      by.set(l.released, t);
    }
    return { cents, by: [...by.entries()] };
  }, [lines]);

  const download = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const head = ['date', 'charge', 'paid_for', 'released', 'bank', 'amount'];
    const body = lines.map(l => [l.date, l.p.txnRef, l.forWord, l.released, l.bank, dollars(l.p.cents).replace(/[$,]/g, '')].map(esc).join(','));
    const blob = new Blob([[head.join(','), ...body].join('\n') + '\n'], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caliber-payments_${day === 'all' ? 'all-days' : dateForDay(Number(day))}${how === 'all' ? '' : `_${how}`}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <PageTitle title="Paid for you" sub="Every payment Caliber released, how it was released, and what the bank recorded." />
      <div className="cv-toolbar">
        <label className="cv-select">
          <span>Day</span>
          <select
            value={day}
            onChange={e => {
              setDay(e.target.value);
            }}
          >
            <option value="all">All days</option>
            {days.map(d => (
              <option key={d} value={String(d)}>
                {dayDate(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="cv-select">
          <span>Released</span>
          <select
            value={how}
            onChange={e => {
              setHow(e.target.value);
            }}
          >
            <option value="all">Any way</option>
            {Object.entries(RELEASED_WORD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="cv-button cv-csv" onClick={download} disabled={!lines.length}>
          Download CSV
        </button>
      </div>
      <div className="cv-totals" data-testid="totals">
        <div>
          <div className="cv-tile-label">Total</div>
          <div className="cv-money cv-totals-big">{dollars(totals.cents)}</div>
          <div className="cv-tile-sub">{plural(lines.length, 'payment')}</div>
        </div>
        {totals.by.map(([k, t]) => (
          <div key={k}>
            <div className="cv-tile-label">{k}</div>
            <div className="cv-money cv-totals-mid">{dollars(t.cents)}</div>
            <div className="cv-tile-sub">{plural(t.n, 'payment')}</div>
          </div>
        ))}
      </div>
      {lines.length === 0 ? (
        <p className="cv-empty">No payments {payments.length ? 'match this view' : 'yet'}.</p>
      ) : (
        <>
          <div className="cv-tablewrap">
            <table className="cv-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Paid for</th>
                  <th>Charge</th>
                  <th>Released</th>
                  <th>Bank</th>
                  <th className="cv-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map(l => (
                  <tr key={l.p.txnRef}>
                    <td className="cv-nowrap">{dayDate(l.p.day)}</td>
                    <td>{l.forWord}</td>
                    <td className="cv-nowrap">{l.isCase ? <Link to={caseHref(l.p.txnRef)}>{l.p.txnRef}</Link> : l.p.txnRef}</td>
                    <td>{l.released}</td>
                    <td className={l.bank.startsWith('Recorded') || l.bank.startsWith('Not') ? 'cv-quietcell' : 'cv-bankid'}>{l.bank}</td>
                    <td className="cv-num cv-money">{dollars(l.p.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="cv-note">
            Download CSV saves exactly the {plural(lines.length, 'payment')} in this table. Bank ids come from the mock bank the demo settles to; no real money moves.
          </p>
        </>
      )}
    </>
  );
}
