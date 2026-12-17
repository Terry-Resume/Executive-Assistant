// The assistant behind the chat panel.
//
// The published site has no server to hold a model key, so replies follow
// written rules instead of coming from a language model. It still works through
// the same tool loop: it asks for a tool, the app runs it on the shared action
// list, and the result comes back here to be described.
import { read, routes } from '../studio/index'
import type { ActionItem } from './actionSchema'

type Block = { type: string; text?: string; name?: string; id?: string; input?: unknown; content?: unknown }
type Message = { role: string; content: string | Block[] }

const say = (text: string) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' })
const use = (name: string, input: unknown) => ({ content: [{ type: 'tool_use', id: `tool_${Date.now()}`, name, input }], stop_reason: 'tool_use' })
const textOf = (m: Message) => (typeof m.content === 'string' ? m.content : m.content.map(b => b.text ?? '').join(' '))
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nice = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'no date')

const person = (text: string) => read<{ name: string; status: string }[]>('people').find(p => p.status !== 'former' && new RegExp(`\\b${p.name.split(' ')[0]}\\b`, 'i').test(text))?.name

function dueFrom(text: string) {
  if (/\btoday\b/i.test(text)) return inDays(0)
  if (/\btomorrow\b/i.test(text)) return inDays(1)
  if (/\bnext week\b/i.test(text)) return inDays(7)
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const i = days.findIndex(d => new RegExp(`\\b${d}\\b`, 'i').test(text))
  return i < 0 ? '' : inDays((i - new Date().getDay() + 7) % 7 || 7)
}

export function reply(messages: Message[]) {
  const last = messages[messages.length - 1]
  const result = Array.isArray(last.content) ? last.content.find(b => b.type === 'tool_result') : undefined

  if (result) {
    const data = JSON.parse(String(result.content)) as { actions?: ActionItem[]; action?: ActionItem }
    if (data.action) return say(`Added **${data.action.task}** for ${data.action.owner || 'nobody yet'}, due ${nice(data.action.dueDate)}.`)
    if (data.actions) {
      const open = data.actions.filter(a => a.status !== 'done').sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'))
      if (!open.length) return say('Nothing matches. You are clear.')
      const lines = open.slice(0, 6).map(a => `- **${a.task}** (${a.owner || 'unassigned'}, ${a.dueDate && a.dueDate < inDays(0) ? 'overdue since' : 'due'} ${nice(a.dueDate)})`)
      return say(`${open.length} open ${open.length === 1 ? 'item' : 'items'}:\n\n${lines.join('\n')}${open.length > 6 ? `\n\nand ${open.length - 6} more.` : ''}`)
    }
    return say('Done.')
  }

  const ask = textOf(last).trim()
  const create = /^(?:please )?(?:add|create|remind me to|remind \w+ to)\s+(?:a (?:task|reminder) to )?(.+)/i.exec(ask)
  if (create) {
    const task = create[1].replace(/\s+(?:by|on|for)?\s*(today|tomorrow|next week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b.*$/i, '').replace(/\.$/, '')
    return use('create_action', { task: task[0].toUpperCase() + task.slice(1), owner: person(ask) ?? 'Maren Sato', dueDate: dueFrom(ask), areaTag: 'overall', priority: /urgent|asap/i.test(ask) ? 'urgent' : 'normal' })
  }
  const finish = /^(?:mark|finish|complete|close)\s+(.+?)(?:\s+(?:as\s+)?(?:done|complete|finished))?\.?$/i.exec(ask)
  if (finish) {
    const words = finish[1].toLowerCase().split(/\s+/).filter(w => w.length > 3)
    const hit = read<ActionItem[]>('actions').filter(a => a.status !== 'done').map(a => ({ a, n: words.filter(w => a.task.toLowerCase().includes(w)).length })).sort((x, y) => y.n - x.n)[0]
    return hit?.n ? use('update_action', { id: hit.a.id, status: 'done' }) : say('I could not find an open item like that. Try a few words from its title.')
  }
  const owner = person(ask)
  if (/in progress/i.test(ask)) return use('list_actions', { status: 'in-progress' })
  if (/overdue|late/i.test(ask)) return use('list_actions', { dueBefore: inDays(-1) })
  if (/urgent|priority/i.test(ask)) return use('list_actions', { priority: 'urgent' })
  if (/decision|decide/i.test(ask)) return use('list_actions', { priority: 'decision' })
  if (/this week|next 7/i.test(ask)) return use('list_actions', { dueBefore: inDays(7) })
  if (owner) return use('list_actions', { owner })
  if (/open|list|show|what|due|to-?do|task/i.test(ask)) return use('list_actions', {})
  return say('I work from a short set of rules in this demo. Try “What is urgent?”, “What does Anselm have open?”, “Add call the festival by Friday” or “Mark press kit done”.')
}

routes({ 'POST /api/assistant': ({ body }) => reply(body.messages) })
