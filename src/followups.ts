// Pulls follow-ups out of meeting notes.
//
// It is rule-based: a line counts as a follow-up when it has action wording
// ("will", "to confirm", "needs to", "TODO"...). Each suggestion keeps the
// sentence it came from and the reasons it was picked, so the person deciding
// whether to add it can see exactly what the rules saw.

export type Confidence = 'high' | 'medium' | 'low';
export interface FollowUp {
  task: string;
  owner: string;
  dueDate: string;
  source: string;
  reasons: string[];
  confidence: Confidence;
}

const CUE = /\b(will|to (?:do|confirm|send|book|fix|draft|review|schedule|share|update|check|ask|call|email|finish|prepare|set up|try|write|follow up)|needs? to|should|has to|must|action item|todo|follow up on)\b/i;
const MARKER = /^\s*(?:[-*]\s*\[ \]|todo:|ai:|action:)\s*/i;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (from: Date, n: number) => { const d = new Date(from); d.setDate(d.getDate() + n); return d; };

/** A due date named in the text, and the words that named it. */
export function dueIn(text: string, today = new Date()): [string, string] | null {
  if (/\btoday\b|\beod\b/i.test(text)) return [iso(today), 'today'];
  if (/\btomorrow\b/i.test(text)) return [iso(plus(today, 1)), 'tomorrow'];
  if (/\bnext week\b/i.test(text)) return [iso(plus(today, 7)), 'next week'];
  const day = DAYS.findIndex(d => new RegExp(`\\b${d}\\b`, 'i').test(text));
  if (day >= 0) return [iso(plus(today, (day - today.getDay() + 7) % 7 || 7)), DAYS[day][0].toUpperCase() + DAYS[day].slice(1)];
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
  if (m) {
    let d = new Date(today.getFullYear(), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]));
    if (iso(d) < iso(today)) d = new Date(today.getFullYear() + 1, d.getMonth(), d.getDate());
    return [iso(d), m[0]];
  }
  return null;
}

/** Follow-ups found in a note. `people` is the roster, by full name. */
export function findFollowUps(note: string, people: string[], today = new Date()): FollowUp[] {
  const lines = note.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(l => l.trim()).filter(Boolean);
  const out: FollowUp[] = [];
  for (const raw of lines) {
    const marked = MARKER.test(raw);
    const line = raw.replace(MARKER, '').replace(/^[-*•]\s*/, '').trim();
    const cue = CUE.exec(line);
    if (!marked && !cue) continue;
    const reasons: string[] = [marked ? 'marked as an action' : `says “${cue![0]}”`];

    const full = people.find(n => new RegExp(`\\b${n.split(' ')[0]}\\b`, 'i').test(line));
    if (full) reasons.push(`names ${full.split(' ')[0]}, matched to ${full}`);
    const due = dueIn(line, today);
    if (due) reasons.push(`mentions ${due[1]}`);

    // "Marisol to confirm ten playtesters" becomes "Confirm ten playtesters".
    let task = line.replace(/\.$/, '');
    if (full) task = task.replace(new RegExp(`^${full.split(' ')[0]}\\s+(?:will|to|needs? to|should|has to|must)\\s+`, 'i'), '');
    task = task.charAt(0).toUpperCase() + task.slice(1);

    const score = (marked || cue ? 1 : 0) + (full ? 1 : 0) + (due ? 1 : 0);
    out.push({ task, owner: full ?? '', dueDate: due?.[0] ?? '', source: raw.replace(/^[-*•]\s*/, ''), reasons, confidence: score >= 3 ? 'high' : score === 2 ? 'medium' : 'low' });
  }
  return out;
}
