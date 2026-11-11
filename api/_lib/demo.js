// A small scripted assistant for demo mode: it really drives the tool loop (list/create), so the public showcase shows
// the agent reading and changing the action list, with no key and no model call. Everything it says is canned.

const text = t => ({ id: 'msg_demo', type: 'message', role: 'assistant', content: [{ type: 'text', text: t }], stop_reason: 'end_turn' })
const toolUse = (name, input) => ({ id: 'msg_demo', type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: `toolu_demo_${name}`, name, input }], stop_reason: 'tool_use' })

const userText = m => (typeof m.content === 'string' ? m.content : m.content.filter(b => b.type === 'text').map(b => b.text).join(' '))

export function demoTurn(messages) {
  const last = messages.at(-1)
  const result = Array.isArray(last.content) ? last.content.find(b => b.type === 'tool_result') : null

  if (result) {
    let data = {}
    try { data = JSON.parse(typeof result.content === 'string' ? result.content : result.content?.[0]?.text || '{}') } catch { /* canned fallback below */ }
    if (Array.isArray(data.actions) && !data.action) {
      const rows = data.actions.slice(0, 5).map(a => `- **${a.task}** (${a.owner}, due ${a.dueDate}, ${a.priority})`)
      return text(`Demo mode: I found **${data.actions.length}** matching item${data.actions.length === 1 ? '' : 's'}.\n\n${rows.join('\n') || '_Nothing matches._'}\n\n_This reply is scripted; the list is read from the live action tracker._`)
    }
    if (data.action) return text(`Demo mode: added **${data.action.task}** as ${data.action.priority} priority.`)
    return text('Demo mode: done.')
  }

  const ask = userText(last).trim()
  const lower = ask.toLowerCase()
  const create = /^(add|create|remind me to)\s+(.+)/i.exec(ask)
  if (create) return toolUse('create_action', { task: create[2].slice(0, 200), owner: 'Terry Teng', dueDate: '2026-12-01', areaTag: 'overall', priority: 'normal' })
  if (/urgent|overdue|priority/.test(lower)) return toolUse('list_actions', { priority: 'urgent', status: 'open' })
  if (/open|list|show|what|due|todo|to-do|tasks?/.test(lower)) return toolUse('list_actions', { status: 'open' })
  return text('Demo mode: I answer from a fixed script. Try "What is urgent?", "Show open tasks" or "Add review the press kit".')
}
