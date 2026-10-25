import { useMemo } from 'react';
import { CONTROLLER_AGENT_URL, INVESTIGATOR_AGENT_URL } from './carrier';
import { CopyCommand } from './CopyCommand';
import { Link } from './router';
import { PageTitle, type LedgerRows } from './Screens';
import { LAYOUT_WORD, type Layout } from './statement';
import { plural } from './model';

// What Caliber is connected to, said plainly: one file connector, no API connectors, the phone seat on ASI:One,
// and team feeds that only post outward. Statements are read from the public ingest_log table.
type Received = { name: string; kind: string; rows: number; matched: number; skipped: number; at: Date };

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
// the upload service and the inbox add a "<YYYYmmddTHHMMSS>-" prefix; the person sent the rest
const shownName = (name: string) => name.replace(/^\d{8}T\d{6}-(\d+-)?/, '');

export function ConnectionsScreen({ rows, now }: { rows: LedgerRows; now: Date }) {
  const files = useMemo(() => {
    const by = new Map<string, Received>();
    for (const l of rows.ingests) {
      const at = new Date(Number(l.at.microsSinceUnixEpoch / 1000n));
      const f = by.get(l.fileName) ?? { name: l.fileName, kind: l.kind, rows: 0, matched: 0, skipped: 0, at };
      f.rows += l.rows;
      f.matched += l.matched;
      f.skipped += l.skipped;
      if (at > f.at) f.at = at;
      by.set(l.fileName, f);
    }
    return [...by.values()].sort((a, b) => b.at.getTime() - a.at.getTime());
  }, [rows.ingests]);
  const today = files.filter(f => sameDay(f.at, now));
  const earlier = files.length - today.length;

  return (
    <>
      <PageTitle title="Connections" sub="Where Caliber gets your statements, where you answer it, and what it tells your team." />

      <section className="cv-conn-sec" aria-labelledby="cv-files-h">
        <h2 id="cv-files-h" className="cv-h2">Statements received today</h2>
        <p className="cv-conn-lead">
          File connector, working. Caliber reads the statements you send on <Link to="/upload">Send statements</Link> or drop in its inbox folder: fuel card, toll and repair
          invoice exports as CSV.
        </p>
        {today.length ? (
          <div className="cv-tablewrap">
            <table className="cv-table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>File</th>
                  <th>Kind</th>
                  <th className="cv-num">Rows</th>
                  <th className="cv-num">Matched now</th>
                  <th className="cv-num" title="Rows dated after today wait for their day">Waiting</th>
                  <th className="cv-num" title="Rows already on file are skipped">Skipped</th>
                </tr>
              </thead>
              <tbody>
                {today.map(f => (
                  <tr key={f.name}>
                    <td className="cv-nowrap">{f.at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</td>
                    <td className="cv-filecell">{shownName(f.name)}</td>
                    <td>{LAYOUT_WORD[f.kind as Layout] ?? 'Statement'}</td>
                    <td className="cv-num">{f.rows.toLocaleString('en-US')}</td>
                    <td className="cv-num">{f.matched.toLocaleString('en-US')}</td>
                    <td className="cv-num">{(f.rows - f.matched - f.skipped).toLocaleString('en-US')}</td>
                    <td className="cv-num">{f.skipped.toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="cv-empty">No statements have arrived today.</p>
        )}
        <p className="cv-note">
          Waiting: rows dated after today, kept for their day. Skipped: rows already on file, so sending a file twice is safe.
          {earlier ? ` ${plural(earlier, 'statement')} arrived on earlier days.` : ''}
        </p>
      </section>

      <section className="cv-conn-sec" aria-labelledby="cv-api-h">
        <h2 id="cv-api-h" className="cv-h2">API connections</h2>
        <p className="cv-conn-plain">API connections (fuel card, tolls, telematics, accounting): not built.</p>
        <p className="cv-note">Caliber does not log in to your card provider, toll authority, GPS provider or accounting system. Statements come in as files only.</p>
      </section>

      <section className="cv-conn-sec" aria-labelledby="cv-phone-h">
        <h2 id="cv-phone-h" className="cv-h2">Your phone seat, on ASI:One</h2>
        <ul className="cv-seats">
          <li>
            <div className="cv-seat-name">@caliber-controller</div>
            <p>Where you answer Caliber's questions, approve or turn down payments, and approve the rules it proposes. It acts only for people on your list; anyone else is refused and the refusal is recorded.</p>
            <div className="cv-actions">
              <a className="cv-answer" href={CONTROLLER_AGENT_URL} target="_blank" rel="noreferrer">
                Open in ASI:One
              </a>
              <CopyCommand command="what needs me" label="Copy command" />
            </div>
          </li>
          <li>
            <div className="cv-seat-name">@caliber-investigator</div>
            <p>Explains any held charge ("why 2231") and reports the day ("status"). It cannot pay: the ledger refuses every payment it asks for and records the refusal.</p>
            <div className="cv-actions">
              <a className="cv-answer cv-answer-quiet" href={INVESTIGATOR_AGENT_URL} target="_blank" rel="noreferrer">
                Open in ASI:One
              </a>
              <CopyCommand command="status" label="Copy command" />
            </div>
          </li>
        </ul>
      </section>

      <section className="cv-conn-sec" aria-labelledby="cv-feeds-h">
        <h2 id="cv-feeds-h" className="cv-h2">Team feeds</h2>
        <p className="cv-conn-plain">Discord and Slack: outbound only, cannot approve.</p>
        <p className="cv-note">
          When a team channel is set up, Caliber posts one plain line for each thing it does, such as a charge held or a payment sent. Nothing typed in Discord or Slack
          reaches Caliber; answers and approvals happen only from your phone seat.
        </p>
      </section>
    </>
  );
}
