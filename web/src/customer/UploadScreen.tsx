import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { PageTitle, Prose, type LedgerRows } from './Screens';
import { Link, caseHref } from './router';
import { SAMPLES } from './samples';
import { LAYOUT_WORD, ROW_WORD, dollars, previewOf, type Preview } from './statement';
import { holdSentenceShort, holdStatusWord, money, plural, shortDate } from './model';

// The one write this app makes: a statement file to the local upload service, which drops it in the inbox like a
// person dropping a file in a folder. No token, no ledger call; what happens next is read from public rows.
export const UPLOAD_URL: string = (import.meta.env.VITE_UPLOAD_URL ?? 'http://127.0.0.1:5175').replace(/\/$/, '');

type Reply = { file: string; layout: string; layoutLabel?: string; rows: number; firstDate: string; lastDate: string; totalCents: number | string };
type Sent = { at: number; reply: Reply };
type Item = { key: string; name: string; text: string; preview: Preview; state: 'ready' | 'sending' | 'sent' | 'refused'; sent?: Sent; error?: string };
type Service = 'checking' | 'up' | 'down';
type FileStatus = { state: 'waiting' | 'ingested' | 'failed' | 'unknown'; reason?: string };

async function checkService(): Promise<boolean> {
  try {
    const r = await fetch(`${UPLOAD_URL}/health`, { cache: 'no-store' });
    return r.ok;
  } catch {
    return false;
  }
}

// The files on this page outlive the page: opening a case and coming back keeps them, and sent files are kept in
// sessionStorage (without their text) so a reload still follows them through the ledger.
const SESSION_KEY = 'caliber.sentStatements';
let seq = 0;
let store: Item[] = loadSent();
const subs = new Set<() => void>();

function loadSent(): Item[] {
  try {
    const raw = typeof window === 'undefined' ? null : window.sessionStorage.getItem(SESSION_KEY);
    const list = raw ? (JSON.parse(raw) as Item[]) : [];
    return list.map(it => ({ ...it, key: `f${++seq}`, preview: it.preview.ok ? { ...it.preview, totalCents: BigInt(it.preview.totalCents as unknown as string) } : it.preview }));
  } catch {
    return [];
  }
}

function setItems(fn: (cur: Item[]) => Item[]) {
  store = fn(store);
  try {
    const sent = store.filter(it => it.state === 'sent').map(it => ({ ...it, text: '' }));
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(sent, (_k, v) => (typeof v === 'bigint' ? String(v) : v)));
  } catch {
    // storage blocked: the files still stay for this visit
  }
  subs.forEach(f => f());
}

function useItems(): Item[] {
  return useSyncExternalStore(
    cb => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => store,
    () => store,
  );
}

// A sample is listed only when its file is really there: a missing path gets the app's own page back (text/html).
function useAvailableSamples(): typeof SAMPLES | undefined {
  const [found, setFound] = useState<typeof SAMPLES | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    void Promise.all(
      SAMPLES.map(async s => {
        try {
          const r = await fetch(`/samples/${s.file}`, { method: 'HEAD', cache: 'no-store' });
          return r.ok && /csv|text\/plain|octet-stream/.test(r.headers.get('content-type') ?? '') ? s : null;
        } catch {
          return null;
        }
      }),
    ).then(list => {
      if (!stop) setFound(list.filter((s): s is (typeof SAMPLES)[number] => s !== null));
    });
    return () => {
      stop = true;
    };
  }, []);
  return found;
}

export function UploadScreen({ rows }: { rows: LedgerRows }) {
  const items = useItems();
  const samples = useAvailableSamples();
  const [service, setService] = useState<Service>('checking');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const recheck = useCallback(async () => {
    setService('checking');
    setService((await checkService()) ? 'up' : 'down');
  }, []);
  useEffect(() => {
    void recheck();
  }, [recheck]);

  const add = useCallback(async (files: FileList | File[]) => {
    const next: Item[] = [];
    for (const f of Array.from(files)) {
      const text = await f.text();
      next.push({ key: `f${++seq}`, name: f.name, text, preview: previewOf(text), state: 'ready' });
    }
    setItems(cur => [...next, ...cur]);
  }, []);

  const update = (key: string, patch: Partial<Item>) => setItems(cur => cur.map(it => (it.key === key ? { ...it, ...patch } : it)));

  const send = async (it: Item) => {
    update(it.key, { state: 'sending', error: undefined });
    const at = Date.now();
    try {
      const r = await fetch(`${UPLOAD_URL}/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv', 'X-Filename': encodeURIComponent(it.name) },
        body: it.text,
      });
      const body = (await r.json().catch(() => ({}))) as Partial<Reply> & { error?: string };
      if (!r.ok || !body.file) {
        update(it.key, { state: 'refused', error: body.error ?? `the upload service answered ${r.status}` });
        return;
      }
      update(it.key, { state: 'sent', sent: { at, reply: body as Reply } });
    } catch {
      setService('down');
      update(it.key, { state: 'ready', error: "The upload service didn't answer, so nothing was sent." });
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) void add(e.dataTransfer.files);
  };

  return (
    <>
      <PageTitle
        title="Send statements"
        sub="Drop the exports from your fuel card, toll and repair accounts. Caliber checks every line, pays what matches and asks you about the rest."
      />
      <ServiceNote service={service} onRetry={recheck} />
      <div className="cv-upload">
        <div className="cv-upload-main">
          <div
            className={`cv-drop ${over ? 'cv-drop-over' : ''}`}
            onDragOver={e => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
          >
            <p className="cv-drop-text">Drop statement files here</p>
            <p className="cv-drop-sub">CSV exports: fuel card statement, toll statement, repair invoices. Up to 2 MB each.</p>
            <button type="button" className="cv-button" onClick={() => input.current?.click()}>
              Choose files
            </button>
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              multiple
              hidden
              data-testid="statement-input"
              onChange={e => {
                if (e.target.files?.length) void add(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          {items.length ? (
            <ul className="cv-files">
              {items.map(it => (
                <FileCard key={it.key} it={it} rows={rows} canSend={service !== 'down'} onSend={() => void send(it)} onRemove={() => setItems(cur => cur.filter(x => x.key !== it.key))} />
              ))}
            </ul>
          ) : null}
        </div>
        <aside className="cv-upload-side">
          <h2 className="cv-h2">Try a sample</h2>
          {samples !== undefined && samples.length === 0 ? (
            <p className="cv-note">No sample statements are on this computer yet. They go in web/public/samples/.</p>
          ) : null}
          <ul className="cv-samples">
            {(samples ?? []).map(s => (
              <li key={s.file}>
                <a href={`/samples/${s.file}`} download className="cv-sample-name">
                  {s.title}
                </a>
                <p className="cv-sample-line">{s.line}</p>
              </li>
            ))}
          </ul>
          {samples?.length ? <p className="cv-note">Download one, then drop it on the left. Sending the same file twice is safe: rows already on file are skipped.</p> : null}
        </aside>
      </div>
    </>
  );
}

function ServiceNote({ service, onRetry }: { service: Service; onRetry: () => void }) {
  if (service !== 'down') return null;
  return (
    <div className="cv-notice" role="status">
      <p className="cv-notice-head">The upload service isn't answering at {UPLOAD_URL.replace(/^https?:\/\//, '')}, so files can't be sent from this page.</p>
      <p>Start it from the Caliber folder on this computer, then check again:</p>
      <pre className="cv-cmd">python3 scripts/upload_service.py</pre>
      <p>
        Or start the whole app with <code>bash scripts/customer_app_up.sh</code>. It answers pages opened on port 5174. You can still put a statement in the inbox folder by hand.
      </p>
      <button type="button" className="cv-more" onClick={onRetry}>
        Check again
      </button>
    </div>
  );
}

function PreviewFacts({ p }: { p: Extract<Preview, { ok: true }> }) {
  const [one, many] = ROW_WORD[p.layout];
  const range = p.firstDate === p.lastDate ? shortDate(p.firstDate) : `${shortDate(p.firstDate)} to ${shortDate(p.lastDate)}`;
  return (
    <dl className="cv-facts">
      <div>
        <dt>Kind</dt>
        <dd>{LAYOUT_WORD[p.layout]}</dd>
      </div>
      <div>
        <dt>Rows</dt>
        <dd>{plural(p.rows, one, many)}</dd>
      </div>
      <div>
        <dt>Dates</dt>
        <dd>{range || 'none'}</dd>
      </div>
      <div>
        <dt>Total</dt>
        <dd className="cv-money">{dollars(p.totalCents)}</dd>
      </div>
    </dl>
  );
}

function FileCard({ it, rows, canSend, onSend, onRemove }: { it: Item; rows: LedgerRows; canSend: boolean; onSend: () => void; onRemove: () => void }) {
  const p = it.preview;
  return (
    <li className="cv-file" data-file={it.name} data-state={it.state}>
      <div className="cv-file-top">
        <span className="cv-file-name">{it.name}</span>
        {it.state === 'sent' && it.sent ? <span className="cv-file-when">Sent {new Date(it.sent.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span> : null}
      </div>
      {p.ok ? <PreviewFacts p={p} /> : <p className="cv-file-problem">{p.reason}</p>}
      {p.ok && p.problems.length ? (
        <ul className="cv-file-problems">
          {p.problems.map(x => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : null}
      {it.state === 'refused' ? (
        <p className="cv-file-refused" data-testid="refused">
          Caliber refused this file: {it.error}
        </p>
      ) : null}
      {it.state === 'ready' && it.error ? <p className="cv-file-problem">{it.error}</p> : null}
      {it.state === 'ready' || it.state === 'refused' || it.state === 'sending' ? (
        <div className="cv-actions">
          <button type="button" className="cv-answer cv-send" disabled={!canSend || it.state === 'sending'} onClick={onSend}>
            {it.state === 'sending' ? 'Sending' : it.state === 'refused' ? 'Send again' : 'Send to Caliber'}
          </button>
          <button type="button" className="cv-more" onClick={onRemove}>
            Remove
          </button>
        </div>
      ) : null}
      {it.state === 'sent' && it.sent ? <Progress sent={it.sent} ids={p.ok ? p.ids : []} rows={rows} /> : null}
    </li>
  );
}

// What happened to a sent file, read live from public rows: ingest_log for the counts (one row per batch of 500),
// hold, payment and match_result for the rows whose ids were in the file.
function Progress({ sent, ids, rows }: { sent: Sent; ids: string[]; rows: LedgerRows }) {
  const name = sent.reply.file;
  const logs = useMemo(() => rows.ingests.filter(l => l.fileName === name), [rows.ingests, name]);
  const status = useFileStatus(name, logs.length > 0);
  const idSet = useMemo(() => new Set(ids), [ids]);
  const counts = useMemo(() => {
    let received = 0;
    let matched = 0;
    let skipped = 0;
    for (const l of logs) {
      received += l.rows;
      matched += l.matched;
      skipped += l.skipped;
    }
    return { received, matched, skipped, waiting: received - matched - skipped };
  }, [logs]);
  const outcome = useMemo(() => {
    const sinceMs = sent.at - 5000;
    const heldAt = new Map<string, number>();
    for (const e of rows.events) if (e.action === 'hold' && idSet.has(e.ref)) heldAt.set(e.ref, Number(e.at.microsSinceUnixEpoch / 1000n));
    const raised = rows.holds.filter(h => idSet.has(h.txnRef) && (heldAt.get(h.txnRef) ?? 0) >= sinceMs).sort((a, b) => a.day - b.day || a.txnRef.localeCompare(b.txnRef));
    const earlier = rows.holds.filter(h => idSet.has(h.txnRef) && (heldAt.get(h.txnRef) ?? 0) < sinceMs);
    let paid = 0;
    let paidCents = 0n;
    for (const pm of rows.payments) {
      if (idSet.has(pm.txnRef) && Number(pm.at.microsSinceUnixEpoch / 1000n) >= sinceMs) {
        paid++;
        paidCents += pm.cents;
      }
    }
    const dups = rows.matches.filter(m => m.code === 'duplicate_toll' && idSet.has(m.txnRef)).length;
    return { raised, earlier, paid, paidCents, dups };
  }, [rows.events, rows.holds, rows.payments, rows.matches, idSet, sent.at]);

  if (!logs.length) {
    if (status?.state === 'failed') {
      return (
        <p className="cv-file-refused" data-testid="refused">
          Caliber couldn't take this file: {status.reason || 'the inbox reader turned it down'}. Nothing in it was recorded.
        </p>
      );
    }
    return <p className="cv-file-wait">In the inbox. Caliber is reading it now.</p>;
  }
  return (
    <div className="cv-progress" data-testid="progress">
      <dl className="cv-facts cv-facts-live">
        <div>
          <dt>Received</dt>
          <dd>{plural(counts.received, 'row')}</dd>
        </div>
        <div>
          <dt>Matched now</dt>
          <dd>{counts.matched.toLocaleString('en-US')}</dd>
        </div>
        <div>
          <dt>Waiting for their day</dt>
          <dd>{counts.waiting.toLocaleString('en-US')}</dd>
        </div>
        <div>
          <dt>Skipped, already on file</dt>
          <dd>{counts.skipped.toLocaleString('en-US')}</dd>
        </div>
      </dl>
      <p className="cv-progress-line">
        <Prose
          text={[
            outcome.paid ? `Paid ${plural(outcome.paid, 'charge')} automatically (${money(outcome.paidCents)}).` : 'Nothing from this file has been paid yet.',
            outcome.raised.length ? `Held ${plural(outcome.raised.length, 'charge')} for a closer look.` : counts.matched > 0 ? 'Nothing held.' : '',
            outcome.dups ? `Turned down ${plural(outcome.dups, 'duplicate toll')}.` : '',
          ]
            .filter(Boolean)
            .join(' ')}
        />
      </p>
      {outcome.raised.length ? (
        <ul className="cv-held" data-testid="held">
          {outcome.raised.map(h => (
            <li key={h.txnRef}>
              <Link to={caseHref(h.txnRef)} className="cv-held-link">
                <span className="cv-held-ref">Charge {h.txnRef}</span>
                <span className="cv-held-text">{holdSentenceShort(h)}</span>
                <span className="cv-held-status">{holdStatusWord(h.status)}</span>
                <span className="cv-money cv-held-amt">{money(h.cents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {outcome.earlier.length ? (
        <p className="cv-note">
          {plural(outcome.earlier.length, 'charge')} in this file {outcome.earlier.length === 1 ? 'was' : 'were'} already held before you sent it:{' '}
          {outcome.earlier.slice(0, 8).map((h, i) => (
            <span key={h.txnRef}>
              {i ? ', ' : ''}
              <Link to={caseHref(h.txnRef)}>{h.txnRef}</Link>
            </span>
          ))}
          {outcome.earlier.length > 8 ? ' and more' : ''}.
        </p>
      ) : null}
    </div>
  );
}

// Polls the upload service for where the file is (inbox, done, failed) until the ledger shows it or it fails.
function useFileStatus(file: string, seen: boolean): FileStatus | undefined {
  const [status, setStatus] = useState<FileStatus | undefined>(undefined);
  useEffect(() => {
    if (seen || status?.state === 'failed') return;
    let stop = false;
    const started = Date.now();
    const tick = async () => {
      try {
        const r = await fetch(`${UPLOAD_URL}/status?file=${encodeURIComponent(file)}`, { cache: 'no-store' });
        if (r.ok && !stop) setStatus((await r.json()) as FileStatus);
      } catch {
        // the service may be restarting; keep reading the ledger
      }
    };
    void tick();
    const t = window.setInterval(() => {
      if (Date.now() - started > 120_000) window.clearInterval(t);
      else void tick();
    }, 1500);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [file, seen, status?.state]);
  return status;
}
