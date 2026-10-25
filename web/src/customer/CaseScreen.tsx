import { useMemo } from 'react';
import type { AuditEvent } from '../../../module_bindings/types';
import { CONTROLLER_AGENT_URL } from './carrier';
import { CopyCommand } from './CopyCommand';
import { MiniMap, hasMapPoints } from './MiniMap';
import { Link } from './router';
import { PageTitle, Prose, type LedgerRows } from './Screens';
import { VENDOR_RECOMMENDATION, vendorCheckOf, type VendorCheck } from './vendorCheck';
import {
  RECOMMENDATION_WORD,
  activitySentence,
  checksFor,
  dayDate,
  evidenceOf,
  findingOf,
  holdSentence,
  holdStatusWord,
  latestTask,
  lineRef,
  lookupsFrom,
  money,
  namesFrom,
  provenanceLine,
  receiptOf,
  sourceWord,
} from './model';

// One charge, everything the ledger holds about it, in the controller's words. Read-only like every page:
// the only actions are the ASI:One link and the exact command to paste there.
export function CaseScreen({ txnRef, rows }: { txnRef: string; rows: LedgerRows }) {
  const { holds, matches, tasks, payments, rules, ingests, events } = rows;
  const hold = useMemo(() => holds.find(h => h.txnRef === txnRef), [holds, txnRef]);
  const match = useMemo(() => matches.find(m => m.txnRef === txnRef), [matches, txnRef]);
  const payment = useMemo(() => payments.find(p => p.txnRef === txnRef), [payments, txnRef]);
  const names = useMemo(() => namesFrom(matches), [matches]);
  const task = useMemo(() => latestTask(tasks, txnRef), [tasks, txnRef]);
  const vendorTask = useMemo(() => latestTask(tasks, txnRef, 'vendor_check'), [tasks, txnRef]);
  const lk = useMemo(() => lookupsFrom(holds, payments, rules, ingests), [holds, payments, rules, ingests]);
  const history = useMemo(() => historyOf(txnRef, events, rules), [txnRef, events, rules]);
  const vendorTaskIds = useMemo(() => new Set(tasks.filter(t => t.kind === 'vendor_check' && t.txnRef === txnRef).map(t => String(t.id))), [tasks, txnRef]);

  if (!hold && !match) {
    return (
      <>
        <PageTitle title={`Charge ${txnRef}`} />
        <p className="cv-empty">
          Caliber has no charge with this number yet. If it is in a statement you just sent, it shows here once Caliber has read the file. <Link to="/">Back to Today</Link>.
        </p>
      </>
    );
  }

  const ev = evidenceOf(match);
  const finding = findingOf(task);
  const receipt = receiptOf(finding);
  const provenance = provenanceLine(task, finding);
  const code = hold?.code ?? match?.code ?? '';
  const kind = hold?.kind ?? match?.kind ?? '';
  const cents = hold?.cents ?? match?.cents ?? payment?.cents;
  const day = hold?.day ?? match?.day ?? payment?.day ?? 0;
  const checks = checksFor(code, kind, ev, names);
  const quotes = (finding?.evidence ?? []).filter(e => e.quote && e !== receipt);
  const waiting = hold?.status === 'awaiting_controller';
  const status = hold ? holdStatusWord(hold.status) : payment ? 'Paid automatically' : code === 'duplicate_toll' ? 'Turned down as a duplicate' : 'Matched';

  return (
    <article className="cv-case" data-txn={txnRef}>
      <PageTitle
        title={`${kind === 'invoice' ? 'Invoice' : kind === 'toll' ? 'Toll' : 'Charge'} ${txnRef}`}
        sub={
          <>
            {dayDate(day)}
            {cents !== undefined ? (
              <>
                {', '}
                <span className="cv-money">{money(cents)}</span>
              </>
            ) : null}
            {'. '}
            <span className="cv-case-status">{status}.</span>
          </>
        }
      />
      <div className="cv-case-grid">
        <div className="cv-case-main">
          {hold ? (
            <p className="cv-sentence cv-case-sentence">
              <Prose text={holdSentence(hold, ev, names)} />
            </p>
          ) : null}
          {hold?.question ? (
            <div className="cv-ask">
              <div className="cv-ask-label">Caliber asks</div>
              <p className="cv-question">{hold.question}</p>
            </div>
          ) : null}
          {hold?.answer ? (
            <div className="cv-answered">
              <div className="cv-ask-label">You answered</div>
              <p>{hold.answer}</p>
            </div>
          ) : null}
          {hold?.callbackNote ? (
            <div className="cv-answered">
              <div className="cv-ask-label">Your call-back note</div>
              <p>{hold.callbackNote}</p>
            </div>
          ) : null}
          {waiting ? (
            <div className="cv-actions">
              <a className="cv-answer" href={CONTROLLER_AGENT_URL} target="_blank" rel="noreferrer">
                Answer in ASI:One
              </a>
              <CopyCommand command={`answer ${hold.txnRef} `} label="Copy command" />
            </div>
          ) : null}
          {hasMapPoints(ev) || receipt ? (
            <div className="cv-evidence">
              {hasMapPoints(ev) ? <MiniMap ev={ev} /> : null}
              {receipt ? (
                <figure className="cv-receipt" aria-label="Receipt">
                  <figcaption className="cv-receipt-cap">Receipt</figcaption>
                  <pre>{receipt.quote}</pre>
                </figure>
              ) : null}
            </div>
          ) : null}

          {checks.length ? (
            <section className="cv-case-sec" aria-labelledby="cv-checked-h">
              <h2 id="cv-checked-h" className="cv-h2">What Caliber checked</h2>
              <ul className="cv-checks">
                {checks.map(c => (
                  <li key={c}>
                    <Prose text={c} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {finding ? (
            <section className="cv-case-sec" aria-labelledby="cv-found-h">
              <h2 id="cv-found-h" className="cv-h2">What Caliber found</h2>
              {quotes.length ? (
                <ul className="cv-quotes">
                  {quotes.map((q, i) => (
                    <li key={i}>
                      <div className="cv-quote-src">{sourceWord(q)}</div>
                      <pre className="cv-quote">{q.quote}</pre>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="cv-empty">No quotes were recorded for this charge.</p>
              )}
              {finding.recommendation && RECOMMENDATION_WORD[finding.recommendation] ? (
                <p className="cv-reco">
                  Caliber's advice: {RECOMMENDATION_WORD[finding.recommendation]}
                  {hold?.question ? ' The question above is the one it asks.' : ''}
                </p>
              ) : null}
              {provenance ? <p className="cv-replay">{provenance}</p> : null}
            </section>
          ) : provenance ? (
            <p className="cv-replay">{provenance}</p>
          ) : hold?.status === 'open' ? (
            <p className="cv-note">Caliber is looking into this charge. What it finds shows here.</p>
          ) : null}

          {vendorTask ? <VendorCheckBlock check={vendorCheckOf(vendorTask)} /> : null}
        </div>

        <aside className="cv-case-side">
          <section aria-labelledby="cv-history-h">
            <h2 id="cv-history-h" className="cv-h2">History of this charge</h2>
            {history.length ? (
              <ol className="cv-feed">
                {history.map(e => (
                  <li key={String(e.id)}>
                    <a href={`/console#event-${e.id}`} className="cv-feed-line">
                      <span className="cv-feed-day">{dayDate(e.day)}</span>
                      <span className="cv-feed-text">
                        <Prose text={vendorTaskIds.has(e.ref) && e.action === 'record_investigation' ? 'Caliber finished the vendor check on this invoice.' : activitySentence(e, lk)} />
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="cv-empty">Nothing recorded yet.</p>
            )}
          </section>
          {payment ? (
            <p className="cv-note">
              Paid <span className="cv-money">{money(payment.cents)}</span> on {dayDate(payment.day)}.{' '}
              {payment.bankTxnId === undefined ? 'Not sent to the bank yet.' : payment.bankTxnId.startsWith('offline-') ? 'Recorded offline, no bank called.' : `Bank transfer ${payment.bankTxnId}.`}
            </p>
          ) : null}
        </aside>
      </div>
    </article>
  );
}

// Every audit row about this charge, oldest first, plus the rule rows drafted from an answer about it.
// Claim rows are dropped as in the feed: the finished investigation or check follows each one.
function historyOf(txnRef: string, events: readonly AuditEvent[], rules: LedgerRows['rules']): AuditEvent[] {
  const ruleIds = new Set(rules.filter(r => r.sourceTxnRef === txnRef).map(r => String(r.id)));
  return events
    .filter(e => e.action !== 'claim_task')
    .filter(e => lineRef(e) === txnRef || (['create_rule', 'approve_rule', 'reject_rule'].includes(e.action) && ruleIds.has(e.ref)))
    .sort((a, b) => (a.id === b.id ? 0 : a.id < b.id ? -1 : 1));
}

export function VendorCheckBlock({ check, title = 'Vendor check', scopeNote = true }: { check: VendorCheck; title?: string; scopeNote?: boolean }) {
  const why = check.trigger === 'bank_change' ? `run because ${check.vendorName ?? 'the vendor'}'s bank details changed` : check.trigger === 'first_invoice' ? `run on ${check.vendorName ?? 'the vendor'}'s first invoice` : '';
  return (
    <section className="cv-vcheck" aria-label={title}>
      <div className="cv-vcheck-top">
        <span className="cv-vcheck-title">{title}</span>
        {check.label ? (
          <span
            className={`cv-chip ${check.label === 'FIXTURE' ? 'cv-chip-fixture' : ''}`}
            title={check.label === 'FIXTURE' ? 'Hand-authored in the shape of a sandbox response; the CRS sandbox is pending. No CRS call produced these values.' : undefined}
          >
            {check.label}
          </span>
        ) : null}
        {why ? <span className="cv-vcheck-why">{why}</span> : null}
      </div>
      {!check.done ? (
        <p className="cv-note">The check is still running.</p>
      ) : (
        <>
          <dl className="cv-vcheck-rows">
            {check.rows.map(r => (
              <div key={r.what}>
                <dt>{r.what}</dt>
                <dd>{r.quote ?? 'no result'}</dd>
              </div>
            ))}
          </dl>
          {check.recommendation ? <p className="cv-reco">{VENDOR_RECOMMENDATION[check.recommendation] ?? 'Needs a person.'}</p> : null}
          {check.fixtureNote ? <p className="cv-replay">Fixture note: {check.fixtureNote}</p> : null}
        </>
      )}
      {scopeNote ? <p className="cv-vcheck-scope">Business only, nothing on people: only the vendor's business name is sent. No consumer credit, no driver or person data.</p> : null}
    </section>
  );
}
