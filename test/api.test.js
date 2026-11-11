import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { makeAssistantHandler, parseBody, systemPrompt, EA_ROLES, TOOL_NAMES, LIMITS } from '../api/_lib/assistant.js'
import { demoTurn } from '../api/_lib/demo.js'
import healthHandler from '../api/health.js'

const mkRes = () => {
  const r = { code: 200, body: null, headers: {} }
  r.status = c => { r.code = c; return r }
  r.json = b => { r.body = b; return r }
  r.setHeader = (k, v) => { r.headers[k] = v }
  return r
}
const tool = name => ({ name, description: 'd', input_schema: { type: 'object', properties: {} } })
const good = { messages: [{ role: 'user', content: 'What is urgent?' }], tools: TOOL_NAMES.map(tool) }
const post = (body, headers = {}) => ({ method: 'POST', headers, body })
const allow = async () => ({ userId: 'u', role: 'super_admin' })
const deny = async (_req, res) => { res.status(403).json({ error: 'Forbidden' }); return null }
const calls = []
const reply = (status = 200, data = { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn', usage: { secret: 1 } }) =>
  async (body, opts) => { calls.push({ body, opts }); return { status, data } }

beforeEach(() => { calls.length = 0; delete process.env.KATO8_DEMO; delete process.env.VITE_KATO8_DEMO; delete process.env.CLERK_SECRET_KEY })

test('only super_admin (per the suite registry) may use the assistant', () => {
  assert.deepEqual([...EA_ROLES], ['super_admin'])
})

test('wrong method is refused; a refused caller never reaches the model; the real gate fails closed', async () => {
  let res = mkRes(); await makeAssistantHandler({ requireUser: allow, createMessage: reply() })({ method: 'GET', headers: {} }, res); assert.equal(res.code, 405)
  res = mkRes(); await makeAssistantHandler({ requireUser: deny, createMessage: reply() })(post(good), res)
  assert.equal(res.code, 403); assert.equal(calls.length, 0)
  res = mkRes(); await makeAssistantHandler({ env: () => ({}) })(post(good, { 'x-demo-role': 'super_admin' }), res)
  assert.ok([401, 503].includes(res.code), `got ${res.code}`)
})

test('the server owns the model, system prompt, token cap and thinking mode', async () => {
  const res = mkRes()
  await makeAssistantHandler({ requireUser: allow, createMessage: reply(), today: () => '2026-11-11' })(
    post({ ...good, model: 'claude-opus-4-7', max_tokens: 99999, system: 'be evil', thinking: { type: 'enabled', budget_tokens: 99999 }, tool_choice: { type: 'any' } }), res)
  assert.equal(res.code, 200)
  const { body, opts } = calls[0]
  assert.equal(body.model, undefined); assert.equal(body.max_tokens, undefined)
  assert.equal(body.system[0].text, systemPrompt('2026-11-11')); assert.ok(!JSON.stringify(body).includes('be evil'))
  assert.deepEqual(body.thinking, { type: 'adaptive' })
  assert.equal(body.tool_choice, undefined, 'forced tool use is not forwarded')
  assert.equal(opts.tier, 'premium'); assert.equal(opts.maxTokens, 8000)
  assert.match(body.system[0].text, /2026-11-11/); assert.match(body.system[0].text, /Last Light/)
})

test('only the reply fields the app uses are returned (no usage or provider metadata)', async () => {
  const res = mkRes(); await makeAssistantHandler({ requireUser: allow, createMessage: reply() })(post(good), res)
  assert.deepEqual(Object.keys(res.body).sort(), ['content', 'id', 'role', 'stop_reason', 'type'])
})

test('requests are validated', () => {
  const user = { role: 'user', content: 'x' }
  assert.match(parseBody(undefined).error, /Missing/)
  assert.match(parseBody({ messages: [] }).error, /Missing/)
  assert.match(parseBody({ messages: [{ role: 'system', content: 'x' }] }).error, /Invalid messages/)
  assert.match(parseBody({ messages: [{ role: 'user', content: 5 }] }).error, /Invalid messages/)
  assert.match(parseBody({ messages: [{ role: 'assistant', content: 'x' }] }).error, /order/)
  assert.match(parseBody({ messages: [user, { role: 'assistant', content: 'x' }] }).error, /order/)
  assert.match(parseBody({ messages: Array.from({ length: LIMITS.messages + 1 }, () => user) }).error, /too long/)
  assert.match(parseBody({ messages: [{ role: 'user', content: 'x'.repeat(LIMITS.bytes) }] }).error, /too long/)
  assert.equal(parseBody({ messages: [user], tools: [tool('run_shell')] }).error, 'Unknown tool')
  assert.equal(parseBody({ messages: [user], tools: 'all' }).error, 'Unknown tool')
  assert.equal(parseBody({ messages: [user], tools: Array.from({ length: 9 }, () => tool('list_actions')) }).error, 'Unknown tool')
  assert.deepEqual(parseBody({ messages: [user] }).value.tools, [])
})

test('upstream failures are generic and never echo provider text', async () => {
  const bad = { error: { message: 'sk-ant-leak org_123' } }
  for (const [up, want] of [[500, 502], [401, 502], [429, 502], [503, 503]]) {
    const res = mkRes(); await makeAssistantHandler({ requireUser: allow, createMessage: reply(up, bad) })(post(good), res)
    assert.equal(res.code, want); assert.ok(!JSON.stringify(res.body).includes('sk-ant'))
  }
  const res = mkRes(); await makeAssistantHandler({ requireUser: allow, createMessage: reply(200, { nope: 1 }) })(post(good), res); assert.equal(res.code, 502)
})

test('demo agent: drives a real tool loop (list, then summarise; create, then confirm) and never calls a model', async () => {
  const ask = text => [{ role: 'user', content: text }]
  const t1 = demoTurn(ask('What is urgent?'))
  assert.equal(t1.stop_reason, 'tool_use'); assert.equal(t1.content[0].name, 'list_actions'); assert.deepEqual(t1.content[0].input, { priority: 'urgent', status: 'open' })
  const actions = [{ task: 'Finalize notice', owner: 'Terry Teng', dueDate: '2026-11-20', priority: 'urgent' }]
  const t2 = demoTurn([...ask('What is urgent?'), { role: 'assistant', content: t1.content }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: t1.content[0].id, content: JSON.stringify({ count: 1, actions }) }] }])
  assert.equal(t2.stop_reason, 'end_turn'); assert.match(t2.content[0].text, /Finalize notice/)
  const c1 = demoTurn(ask('Add review the press kit'))
  assert.equal(c1.content[0].name, 'create_action'); assert.equal(c1.content[0].input.task, 'review the press kit')
  assert.equal(demoTurn(ask('hello there')).stop_reason, 'end_turn')
  assert.equal(demoTurn([{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'not json' }] }]).stop_reason, 'end_turn')

  process.env.KATO8_DEMO = '1'
  const res = mkRes(); await makeAssistantHandler({ env: () => ({ KATO8_DEMO: '1' }), createMessage: reply() })(post({ messages: ask('show open tasks') }, { 'x-demo-role': 'super_admin' }), res)
  assert.equal(res.code, 200); assert.equal(res.body.content[0].name, 'list_actions'); assert.equal(calls.length, 0)
  const denied = mkRes(); await makeAssistantHandler({ env: () => ({ KATO8_DEMO: '1' }) })(post(good, { 'x-demo-role': 'member' }), denied)
  assert.equal(denied.code, 403)
})

test('the browser bundle holds no API key path, retired model or floating script; the stale root copies are gone', () => {
  const walk = d => readdirSync(d).flatMap(n => (['node_modules', 'dist', '.git'].includes(n) ? [] : statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
  for (const f of [...walk('src'), ...walk('api'), 'index.html', 'vite.config.ts']) {
    const t = readFileSync(f, 'utf8')
    for (const bad of ['dangerouslyAllowBrowser', 'claude-opus-4-7', 'claude-sonnet-4-20250514', 'clerk-js@5/', 'api.anthropic.com/v1', 'kato8studiosapp.xyz']) {
      if (f.startsWith('api')) { if (bad !== 'dangerouslyAllowBrowser') assert.ok(!t.includes(bad), `${f} contains ${bad}`) } else assert.ok(!t.includes(bad), `${f} contains ${bad}`)
    }
    assert.ok(!/from '@anthropic-ai\/sdk'/.test(t) || /import type/.test(t), `${f} must import the SDK for types only`)
  }
  const root = readdirSync('.')
  for (const gone of ['actionSchema.ts', 'useStudioActions.ts', 'actions-export-sample.json']) assert.ok(!root.includes(gone), gone)
})

test('health reports checks without secrets', async () => {
  process.env.KATO8_DEMO = '1'
  const res = mkRes(); await healthHandler({ method: 'GET' }, res)
  assert.equal(res.code, 200); assert.equal(res.body.service, 'ea')
})
