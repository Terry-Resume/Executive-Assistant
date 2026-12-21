import { useCollection } from '../../studio/react';
import { toolUrl } from '../../studio/index';
import { useState } from 'react';
import type { MeetingNote, MeetingType, TeamKey } from '../actionSchema';
import { TEAM_META, MEETING_META } from '../actionSchema';
import { useMeetingNotes } from '../useMeetingNotes';
import MicButton from './MicButton';
import { findFollowUps, type FollowUp } from '../followups';
import { useStudioActions } from '../useStudioActions';

const nice = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// Suggestions from one note. Nothing is added until the person chooses Add.
function FollowUps({ note, area }: { note: string; area: string }) {
  const [people] = useCollection<{ name: string; status: string }[]>('people');
  const { addAction } = useStudioActions();
  const [handled, setHandled] = useState<Record<number, 'added' | 'skipped'>>({});
  const found = findFollowUps(note, people.filter(p => p.status !== 'former').map(p => p.name));
  if (!found.length) return <p className="followups-none">No follow-ups found. Lines with words like “will”, “to send” or “TODO” are picked up.</p>;
  const add = (f: FollowUp, i: number) => {
    addAction({ task: f.task, owner: f.owner, dueDate: f.dueDate, areaTag: area as never, priority: 'normal', notes: `From meeting notes: “${f.source}”` });
    setHandled(h => ({ ...h, [i]: 'added' }));
  };
  return (
    <ol className="followups">
      {found.map((f, i) => (
        <li key={i} className={handled[i] ? 'is-handled' : ''}>
          <div className="followup-main">
            <span className={`followup-conf ${f.confidence}`}>{f.confidence[0].toUpperCase() + f.confidence.slice(1)} confidence</span>
            <b>{f.task}</b>
            <span className="followup-meta">{f.owner || 'No owner found'} · {f.dueDate ? `due ${nice(f.dueDate)}` : 'no date found'}</span>
            <q className="followup-source">{f.source}</q>
            <span className="followup-why">Picked because it {f.reasons.join(', ')}.</span>
          </div>
          {handled[i] ? <span className="followup-done">{handled[i] === 'added' ? 'Added' : 'Skipped'}</span> : (
            <div className="followup-actions">
              <button className="btn btn-primary btn-sm" onClick={() => add(f, i)}>Add</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setHandled(h => ({ ...h, [i]: 'skipped' }))}>Skip</button>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

const TABS: { key: MeetingType; label: string }[] = [
  { key: 'studio-sync', label: 'Studio Sync' },
  { key: 'lead-sync',   label: 'Lead Sync' },
  { key: 'team-sync',   label: 'Team Syncs' },
];

const TEAMS = Object.entries(TEAM_META).map(([key, meta]) => ({
  key: key as TeamKey,
  ...meta,
}));

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function today(): string {
  return new Date().toISOString().split('T')[0];
}

// ─── Session card (inline-editable) ───────────────────────────────────────────

function SessionCard({
  note,
  area,
  onUpdate,
  onRemove,
}: {
  note: MeetingNote;
  area: string;
  onUpdate: (content: string) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState(note.content);
  const [expanded, setExpanded] = useState(note.content === '');
  const [pulling, setPulling] = useState(false);

  const dirty = draft !== note.content;

  const save = () => { if (dirty) onUpdate(draft); };

  const handleTranscript = (text: string) => {
    setDraft(d => d ? `${d} ${text}` : text);
    setExpanded(true);
  };

  return (
    <div className="session-card">
      <div className="session-header">
        <button
          className="session-toggle"
          onClick={() => setExpanded(e => !e)}
          aria-expanded={expanded}
        >
          <svg
            className={`session-chevron${expanded ? ' session-chevron-open' : ''}`}
            width="14" height="14" viewBox="0 0 14 14" fill="none"
          >
            <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span className="session-date">{formatDate(note.date)}</span>
          {note.content && !expanded && (
            <span className="session-preview">{note.content.slice(0, 60)}{note.content.length > 60 ? '…' : ''}</span>
          )}
        </button>
        <div className="session-header-actions">
          <MicButton onTranscript={handleTranscript} title="Speak notes" />
          <button
            className="icon-btn icon-btn-danger"
            onClick={onRemove}
            title="Delete session"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2 4h10M5 4V2.5h4V4M5.5 6.5v4M8.5 6.5v4M3 4l.5 7.5h7L11 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="session-body">
          <textarea
            className="form-input session-textarea"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={save}
            placeholder="Add meeting notes here… or use the mic button to dictate."
            rows={7}
          />
          <div className="session-save-row">
            {dirty && <button className="btn btn-primary btn-sm" onClick={save}>Save notes</button>}
            {draft.trim() && <button className="btn btn-ghost btn-sm" onClick={() => { save(); setPulling(p => !p); }} aria-expanded={pulling}>{pulling ? 'Hide follow-ups' : 'Pull out follow-ups'}</button>}
          </div>
          {pulling && <FollowUps note={draft} area={area} />}
        </div>
      )}
    </div>
  );
}

// ─── Meeting column (one meeting type) ────────────────────────────────────────

function MeetingColumn({
  type,
  team,
  label,
}: {
  type: MeetingType;
  team?: TeamKey;
  label: string;
}) {
  const { addNote, updateNote, removeNote, notesFor } = useMeetingNotes();
  const sessions = notesFor(type, team);

  const handleAdd = () => addNote(type, today(), team);

  return (
    <div className="meeting-column">
      <div className="meeting-column-header">
        <h3 className="meeting-column-title">{label}</h3>
        <button className="btn btn-primary btn-sm" onClick={handleAdd}>
          + New Session
        </button>
      </div>

      {sessions.length === 0 ? (
        <div className="sessions-empty">
          <p>No sessions yet.</p>
          <button className="btn btn-ghost btn-sm" onClick={handleAdd}>Add first session</button>
        </div>
      ) : (
        <div className="sessions-list">
          {sessions.map(note => (
            <SessionCard
              key={note.id}
              note={note}
              area={team ?? 'overall'}
              onUpdate={content => updateNote(note.id, content)}
              onRemove={() => removeNote(note.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main meetings section ─────────────────────────────────────────────────────

interface CalendarMeeting { id: string; title: string; date: string | null; start_hour: number | null; start_minute: number; organizer_id: string; meeting_invites: { display_name: string }[] }

/** The next few meetings booked in Calendar. */
function Upcoming() {
  const [meetings] = useCollection<CalendarMeeting[]>('meetings');
  const today = new Date().toLocaleDateString('en-CA');
  const next = meetings.filter(m => m.date && m.date >= today).sort((a, b) => `${a.date}${String(a.start_hour ?? 0).padStart(2, '0')}`.localeCompare(`${b.date}${String(b.start_hour ?? 0).padStart(2, '0')}`)).slice(0, 4);
  return (
    <section className="upcoming">
      <h2>Coming up</h2>
      {next.length === 0 && <p>Nothing is booked.</p>}
      <ul>{next.map(m => (
        <li key={m.id}><strong>{m.title}</strong><span>{new Date(`${m.date}T${String(m.start_hour ?? 12).padStart(2, '0')}:${String(m.start_minute).padStart(2, '0')}`).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(m.start_hour != null && { hour: 'numeric', minute: '2-digit' }) })}, {m.meeting_invites.length} invited</span></li>
      ))}</ul>
      <a href={toolUrl('calendar')}>Open Calendar</a>
    </section>
  );
}

export default function MeetingsSection() {
  const [activeTab, setActiveTab] = useState<MeetingType>('studio-sync');
  const [activeTeam, setActiveTeam] = useState<TeamKey>('ember-coast');

  return (
    <div className="meetings-section">
      <Upcoming />
      {/* Meeting type tabs */}
      <div className="meetings-tab-bar">
        {TABS.map(t => (
          <button
            key={t.key}
            className={`meetings-tab${activeTab === t.key ? ' meetings-tab-active' : ''}`}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Team sub-tabs (only for Team Syncs) */}
      {activeTab === 'team-sync' && (
        <div className="team-tab-bar">
          {TEAMS.map(t => (
            <button
              key={t.key}
              className={`team-tab${activeTeam === t.key ? ' team-tab-active' : ''}`}
              style={activeTeam === t.key
                ? { color: t.color, background: t.bg, borderColor: t.color }
                : {}}
              onClick={() => setActiveTeam(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      <div className="meetings-content">
        {activeTab === 'team-sync' ? (
          <MeetingColumn
            key={activeTeam}
            type="team-sync"
            team={activeTeam}
            label={TEAM_META[activeTeam].label}
          />
        ) : (
          <MeetingColumn
            key={activeTab}
            type={activeTab}
            label={MEETING_META[activeTab].label}
          />
        )}
      </div>
    </div>
  );
}
