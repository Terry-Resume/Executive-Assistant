# Kato.8 Studios — Executive Assistant

An AI assistant for the studio director, plus an action-item tracker. Ask it what is overdue, have it add or reprioritise
items, and paste meeting notes to turn them into actions. The action list is shared with the HR Command Center, so both tools
show the same items.

> Part of the **Kato.8 internal-tools suite** (ten tools plus the [`central-command`](https://github.com/Terry-Resume/central-command)
> hub), all built on [`@kato8/core`](https://github.com/Terry-Resume/kato8-core) for auth, model config and shared data.
> The public build runs on a **fictional studio** in demo mode, with a scripted assistant and no keys.

## Try it (no accounts, no keys)

```bash
npm install
KATO8_DEMO=1 VITE_KATO8_DEMO=1 npm run dev      # http://localhost:5173
```

The tracker starts with the suite's fictional action list. In demo mode the assistant answers from a script, but the **tool loop
is real**: ask "What is urgent?" and it calls `list_actions` against the list on screen and summarises the result; say "Add review
the press kit" and it calls `create_action`. To see the HR sync, also run the HR tool in demo mode and set
`VITE_KATO8_URL_HR=http://localhost:3001`; otherwise the tracker works from local storage and the badge shows "Local".

## How it works

```
browser: chat UI + tracker ──POST /api/assistant {messages, tools}──▶ Vercel function
   runs the tool calls itself                                          ├─ verifies Clerk session + role (@kato8/core)
   (list/create/update/delete on this tab's list)                      ├─ validates the request shape and size
                                                                       ├─ adds the system prompt, model, token cap, thinking mode
                                                                       └─ calls Claude, returns { content, stop_reason }
```

The agent loop stays in the browser because the tools act on the tab's action list (which then syncs to the HR tool). The
server owns everything that should not be client-controlled: the system prompt and studio context, the model (premium tier from
`@kato8/core`), `max_tokens`, adaptive thinking, and the list of tool names it will accept. Thinking blocks are passed back
and forth unchanged, as multi-step tool use with thinking requires.

## What changed in the suite integration

| Before | Now |
| --- | --- |
| Browser-side Anthropic SDK pointed at a generic pass-through proxy that accepted any body for one model id | A purpose-built `/api/assistant` route that accepts only this app's request shape |
| `claude-opus-4-7` in the client and the proxy allow-list | Premium tier from `@kato8/core` (`ANTHROPIC_MODEL_PREMIUM` to override); retired ids refused |
| System prompt, thinking mode and token limit chosen by the browser | Chosen by the server |
| A private copy of the JWT/JWKS verification; role checked only if a secret happened to be set | Shared `requireUser` that fails closed |
| Provider responses relayed verbatim (status, body, headers) | Generic errors; only `content` and `stop_reason` returned |
| Hand-rolled role screens, floating `clerk-js@5` | Shared `AuthShell` with the pinned Clerk build |
| HR URL hard-coded in the client | Read from the suite registry |
| GitHub Pages deploy workflow for an app that needs server routes | Replaced by CI; the app deploys on Vercel |
| Stale root copies of the schema and hook, real-looking sample export, a README for a different project | Removed and rewritten |

## API

| Route | Method | Access |
| --- | --- | --- |
| `/api/assistant` | POST `{ messages, tools }` | `super_admin` |
| `/api/health` | GET | public, check names only |

Limits: 80 messages, 200 KB per request, tool names restricted to `list_actions`, `create_action`, `create_multiple_actions`,
`update_action`, `delete_action`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Auth (required outside demo mode) |
| `ANTHROPIC_API_KEY` | Server side only |
| `ANTHROPIC_MODEL_PREMIUM` | Optional model override |
| `VITE_KATO8_URL_HR` | Where the HR tool lives, for the shared action list |
| `KATO8_DEMO` / `VITE_KATO8_DEMO` | Fictional demo; ignored when `CLERK_SECRET_KEY` is set |

## Scripts

`npm run dev` · `npm test` · `npm run lint` (typecheck + ESLint) · `npm run typecheck` · `npm run build`

## License

MIT
