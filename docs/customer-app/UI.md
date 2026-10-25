# Customer app: the UI

What a fleet controller opens every morning. Code in `web/src/customer/`; `/console` is the machine room and is unchanged. The app reads the same public tables as the console with the anonymous identity and holds no token. It makes one write: a statement file sent to the local upload service (`scripts/upload_service.py`, port 5175), which drops it in `inbox/` like a person dropping a file in a folder. Answers and approvals stay on the phone: "Answer in ASI:One" plus a button that copies the exact command. The footer on every page says "This screen can't pay anything. Approvals happen from your phone."

Routing is the History API (`router.ts`, no dependency): `main.tsx` sends `/console` to the console and every other path to `CustomerApp`, which picks the page from the path. The stack (database caliber-app, worker, inbox watcher, upload service, dev server on 5174) is described in `docs/CONNECTORS.md` and `docs/customer-app/STACK.md`.

## Routes

| Route | Page | Reads | Screenshot |
| --- | --- | --- | --- |
| `/` | Today: greeting, three tiles (Needs you, Paid for you today, Caught this quarter), one card per charge waiting for you with the question, map and receipt, and the latest activity | `hold`, `match_result`, `payment`, `agent_task`, `audit_event`, `business_day` | `screens/today.png` |
| `/upload` | Send statements: drop zone and file picker; a preview computed in the browser (kind of statement, rows, date range, total from integer cents by string arithmetic); Send to Caliber; then a live card per file (received, matched now, waiting for their day, skipped as already on file; paid, held, duplicates turned down) and the holds the file raised, each linking to its case; the service's reason when a file is refused; a plain note with the start command when the service is not reachable; Try a sample | `ingest_log` (by the `file` name the service returns), `hold`, `payment`, `match_result`, `audit_event` (`hold` rows after the send); `GET /health`, `POST /upload`, `GET /status` on 5175 | `screens/upload.png` |
| `/holds/<ref>` | Case page: the sentence and amount, the question, Answer in ASI:One and the copy command, the map and receipt quote where they exist, what Caliber checked (plain words from the match row), what Caliber found (the recorded quotes with their sources in words, and its advice), the provenance line (replay of a recorded investigation, or the fallback note), the vendor check with its FIXTURE chip, the history of the charge from the audit rows | `hold`, `match_result`, `agent_task` (investigate and vendor_check), `payment`, `rule`, `audit_event` | `screens/holds.png` (2231), `screens/holds-INV-1032.png` (bank change, vendor check) |
| `/payments` | Paid for you: every payment with day, what it was for, how it was released (automatically, by a rule you approved, by you), the bank transfer id or "Recorded offline, no bank called"; filters by day and by how; totals; Download CSV of exactly the rows in the table, built in the browser | `payment`, `match_result`, `hold` | `screens/payments.png` |
| `/learned` | What Caliber learned: each rule in plain words (who, which days, one time or standing, used or waiting for you) with the backtest line; candidates carry "approve rule <id>" to copy | `rule`, `hold`, `match_result`, `audit_event` | `screens/learned.png` |
| `/vendors` | Vendors: invoices read and their total, the bank change day, the invoices held after it, each vendor check (business credit, public records, OFAC screen) with its FIXTURE chip, under "Business only, nothing on people" | `match_result` (invoice rows), `agent_task` (vendor_check), `hold`, `audit_event` | `screens/vendors.png` |
| `/activity` | Activity: the record in plain sentences (`activitySentence`), newest first, filter by kind (payments, holds and questions, rules, statements, refused, setup and clock); a line about a held charge opens its case, any other opens the same row in `/console` | `audit_event`, `hold`, `payment`, `rule`, `ingest_log` | `screens/activity.png` |
| `/connections` | Connections: statements received today; "API connections (fuel card, tolls, telematics, accounting): not built."; the phone seat (`@caliber-controller`, `@caliber-investigator` on ASI:One); "Discord and Slack: outbound only, cannot approve." | `ingest_log` | `screens/connections.png` |

Any other path shows "Nothing here" with a link to Today.

## Rules the pages keep

- Every number is read from a row and formatted, never typed. Sentences are templates over structured fields (`model.ts`); the investigator's free prose is never shown, only its recorded quotes with their source.
- Honesty labels: SIMULATED CARRIER in the top bar on every page; "replay of a recorded investigation" or the fallback note on every investigated charge; FIXTURE on hand-authored vendor checks; "Recorded offline, no bank called" on offline settlement ids.
- Vocabulary: `npm run test:vocab` renders every route, full and quiet, and fails on any machine-room word (kernel, reducer, actor, seed, finding, MCP, stand-in, FACTS). It also checks the statement preview arithmetic, the case page, payments totals, vendors and connections wording.
- Brass only on the Needs you tile and the question text.
- Fonts are bundled; no request leaves 127.0.0.1. Every route fits 390 wide with no horizontal scroll (checked with Playwright).

## Not built

- No sign-in and no per-user view: the app shows one simulated carrier, Mesquite Freight.
- No answers, approvals or rule decisions in the browser, by design: they happen on the phone seat in ASI:One.
- No API connectors (fuel card, tolls, telematics, accounting): statements arrive as files only.
- The upload service answers pages on port 5174 only (CORS); there is no hosted upload.
- No vendor bank account details: the vendor table is private, so the Vendors page shows names, invoices and bank change days only.
- No search, no date picker beyond the day filter on Paid for you, no CSV export on other pages.
- Sample statements: `samples.ts` names the files C1's `scripts/export_samples.py` is to write to `web/public/samples/`; the page lists a sample only when its file is there. At 11:45 on 2026-10-25 none were, so "Try a sample" says so; update the names in `samples.ts` if C1's differ.
- No live push from the upload service: the page polls `/status` until the ledger's `ingest_log` row appears, then reads the ledger only.

## End-to-end run (2026-10-25 11:41, caliber-app on 5174, upload service on 5175)

A real Chromium session (Playwright) on `/upload` picked `mesquite-freight_fuel-card_2026-07-10.csv`, a one-day cut of `seed/fixtures/inbox/fuel_card_wex_sample.csv` (its 60 lines for 2026-07-10, verbatim; C1's samples were not there yet). Observed:

- Preview in the browser: Fuel card statement, 60 fuel charges, Jul 10, $11,812.03 (a Decimal recount of the file gives 60 rows, 11812.03; the service logged total 1181203 cents).
- After Send to Caliber, the live card read `ingest_log` (`20261025T114135-mesquite-freight_fuel-card_2026-07-10.csv`: card, 60 rows, 0 skipped, 60 matched): Received 60, Matched now 60, Waiting 0, Skipped 0; "Paid 58 charges automatically ($10,977.29). Held 2 charges for a closer look."; charges 1421 ($222.07) and 1468 ($612.67), both "Waiting for you", within 9 s of the click.
- Each hold link opened its case page: "Charge 1421, Waiting for you. Fuel card FC-1015 (Truck 15) paid $222.07 for 59.6 gallons at Stripes 1150, Three Rivers TX on Jul 10. Truck 15's GPS at that time put it 66.1 miles away ..." and the same for 1468 (Truck 19, 162.6 miles). The `hold` table agrees: both `location_mismatch`, `awaiting_controller`, 22207 and 61267 cents.
- A file with a foreign header was refused with the service's reason shown on its card. No page errors.

Screenshots: `screens/e2e-upload-sent.png`, `screens/e2e-case-1421.png`.
