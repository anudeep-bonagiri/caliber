// The vendor check (README "Vendor checks"): an agent_task of kind vendor_check, run on a bank change and on a
// vendor's first invoice. Only the business name goes out; nothing about people. The finding is rule-based.
// D-3: a hand-authored file is FIXTURE, never a replay; only a recorded sandbox response (recorded: true) replays.
import type { AgentTask } from '../../../module_bindings/types';
import { parseJson } from '../lib/types';

type VendorEvidence = { source?: string; ref?: string; quote?: string };
type VendorFinding = { evidence?: VendorEvidence[]; recommendation?: string; reasons?: string[]; status?: string; fixtureNote?: string };
type VendorBrief = { trigger?: string; day?: number; vendor?: { id?: number; name?: string; bankChangedDay?: number } };

export type VendorCheck = {
  task: AgentTask;
  vendorId?: number;
  vendorName?: string;
  bankChangedDay?: number;
  trigger: 'bank_change' | 'first_invoice' | 'other';
  day?: number;
  done: boolean;
  label?: 'FIXTURE' | 'replay of a recorded check' | 'live check' | 'placeholder, no check was run';
  rows: Array<{ what: string; quote?: string }>;
  recommendation?: string;
  reasons: string[];
  fixtureNote?: string;
};

const ROWS: Array<{ source: string; what: string }> = [
  { source: 'crs:business_credit', what: 'Business credit' },
  { source: 'crs:public_records', what: 'Public records' },
  { source: 'crs:ofac', what: 'OFAC screen' },
];

export const VENDOR_RECOMMENDATION: Record<string, string> = {
  approve: 'Clean on all three. Approve only with a note of who you called back on a number you already had.',
  escalate: 'Needs a person: turn it down, or call the vendor back before you approve.',
  reject: 'Recommends turning it down.',
};

export function vendorCheckOf(task: AgentTask): VendorCheck {
  const brief = parseJson<VendorBrief>(task.briefJson, {});
  const raw = task.findingJson && task.findingJson !== '{}' ? parseJson<VendorFinding | null>(task.findingJson, null) : null;
  const f = raw && Object.keys(raw).length ? raw : undefined;
  const done = !!f && task.status !== 'open' && task.status !== 'claimed';
  let label: VendorCheck['label'];
  if (done) {
    if (f?.status === 'fixture') label = 'FIXTURE';
    else if (task.source === 'live') label = 'live check';
    else if (task.source === 'replayed' || f?.status === 'replayed') label = 'replay of a recorded check';
    else label = 'placeholder, no check was run';
  }
  // live and recorded rows carry the crs:* source; hand-authored rows carry the call name in ref
  const rows = ROWS.map(({ source, what }) => {
    const e = f?.evidence?.find(x => x.source === source || (x.ref ?? '').toLowerCase().startsWith(what.toLowerCase()));
    return { what, quote: e?.quote };
  });
  return {
    task,
    vendorId: brief.vendor?.id,
    vendorName: brief.vendor?.name,
    bankChangedDay: brief.vendor?.bankChangedDay,
    trigger: brief.trigger === 'bank_change' ? 'bank_change' : brief.trigger === 'first_invoice' ? 'first_invoice' : 'other',
    day: brief.day,
    done,
    label,
    rows,
    recommendation: f?.recommendation,
    reasons: f?.reasons ?? [],
    fixtureNote: f?.fixtureNote,
  };
}

export function vendorChecks(tasks: readonly AgentTask[]): VendorCheck[] {
  return tasks.filter(t => t.kind === 'vendor_check').sort((a, b) => Number(b.id - a.id)).map(vendorCheckOf);
}
