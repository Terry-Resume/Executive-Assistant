import { useState, useRef, useCallback } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import { apiFetch } from '@kato8/core/react';
import type { ActionItem, AreaTag, Priority, Status } from './actionSchema';
import type { NewAction } from './useStudioActions';

// The system prompt, model, token limit and thinking mode live on the server (api/assistant.js). The browser
// sends the conversation and the tool schemas; its tools run here, against this tab's copy of the action list.
const TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: 'list_actions',
    description: 'List action items, optionally filtered by area, priority, status, owner, or due date.',
    input_schema: {
      type: 'object' as const,
      properties: {
        areaTag: { type: 'string', enum: ['overall', 'web', 'social', 'last-light', 'corebound', 'big-boss-cleanup'] },
        priority: { type: 'string', enum: ['normal', 'urgent', 'decision'] },
        status: { type: 'string', enum: ['open', 'in-progress', 'done'] },
        owner: { type: 'string', description: 'Filter by owner name (case-insensitive)' },
        dueBefore: { type: 'string', description: 'ISO date YYYY-MM-DD' },
        dueAfter: { type: 'string', description: 'ISO date YYYY-MM-DD' },
      },
      required: [],
    },
  },
  {
    name: 'create_action',
    description: 'Create a new action item.',
    input_schema: {
      type: 'object' as const,
      properties: {
        task: { type: 'string', description: 'Description of the action item' },
        owner: { type: 'string' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD format' },
        areaTag: { type: 'string', enum: ['overall', 'web', 'social', 'last-light', 'corebound', 'big-boss-cleanup'] },
        priority: { type: 'string', enum: ['normal', 'urgent', 'decision'] },
        status: { type: 'string', enum: ['open', 'in-progress', 'done'] },
        notes: { type: 'string' },
      },
      required: ['task'],
    },
  },
  {
    name: 'create_multiple_actions',
    description: 'Create several action items at once.',
    input_schema: {
      type: 'object' as const,
      properties: {
        actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              task: { type: 'string' },
              owner: { type: 'string' },
              dueDate: { type: 'string' },
              areaTag: { type: 'string', enum: ['overall', 'web', 'social', 'last-light', 'corebound', 'big-boss-cleanup'] },
              priority: { type: 'string', enum: ['normal', 'urgent', 'decision'] },
              status: { type: 'string', enum: ['open', 'in-progress', 'done'] },
              notes: { type: 'string' },
            },
            required: ['task'],
          },
        },
      },
      required: ['actions'],
    },
  },
  {
    name: 'update_action',
    description: 'Update an existing action item by ID. Only provided fields are changed.',
    input_schema: {
      type: 'object' as const,
      properties: {
        id: { type: 'string' },
        task: { type: 'string' },
        owner: { type: 'string' },
        dueDate: { type: 'string' },
        areaTag: { type: 'string', enum: ['overall', 'web', 'social', 'last-light', 'corebound', 'big-boss-cleanup'] },
        priority: { type: 'string', enum: ['normal', 'urgent', 'decision'] },
        status: { type: 'string', enum: ['open', 'in-progress', 'done'] },
        notes: { type: 'string' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_action',
    description: 'Permanently delete an action item by ID.',
    input_schema: {
      type: 'object' as const,
      properties: {
        id: { type: 'string' },
      },
      required: ['id'],
    },
  },
];

export type UIMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{ name: string; done: boolean }>;
  isError?: boolean;
};

type FilterOpts = {
  areaTag?: AreaTag;
  priority?: Priority;
  status?: Status;
  owner?: string;
  dueBefore?: string;
  dueAfter?: string;
};

type StudioActions = {
  actions: ActionItem[];
  addAction: (data: NewAction) => ActionItem;
  addActions: (data: NewAction[]) => ActionItem[];
  updateAction: (id: string, patch: Partial<ActionItem>) => void;
  removeAction: (id: string) => void;
  filterBy: (opts: FilterOpts) => ActionItem[];
};

// Requests go to this app's own /api/assistant route, which checks the Clerk session and role and adds the API key.
// apiFetch attaches the caller's session token (or the demo role).
type AssistantReply = { content: Anthropic.Messages.ContentBlock[]; stop_reason: string | null };

async function askAssistant(messages: Anthropic.Messages.MessageParam[]): Promise<AssistantReply> {
  const res = await apiFetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, tools: TOOLS }),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = ((await res.json()) as { error?: string }).error ?? ''; } catch { /* not JSON */ }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<AssistantReply>;
}

function uid() {
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function useAgent(studio: StudioActions) {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const historyRef = useRef<Anthropic.Messages.MessageParam[]>([]);
  const studioRef = useRef(studio);
  studioRef.current = studio;

  const clearChat = useCallback(() => {
    historyRef.current = [];
    setMessages([]);
  }, []);

  const executeTool = useCallback((name: string, input: Record<string, unknown>) => {
    const s = studioRef.current;
    switch (name) {
      case 'list_actions':
        return { count: s.actions.length, actions: s.filterBy(input as FilterOpts) };
      case 'create_action':
        return { success: true, action: s.addAction(input as NewAction) };
      case 'create_multiple_actions': {
        const items = (input as { actions: NewAction[] }).actions;
        return { success: true, count: items.length, actions: s.addActions(items) };
      }
      case 'update_action': {
        const { id, ...patch } = input as { id: string } & Partial<ActionItem>;
        s.updateAction(id, patch);
        return { success: true, id };
      }
      case 'delete_action':
        s.removeAction((input as { id: string }).id);
        return { success: true };
      default:
        return { error: `Unknown tool: ${name}` };
    }
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    if (isLoading) return;

    setMessages(prev => [...prev, { id: uid(), role: 'user', content: text }]);
    const assistantId = uid();
    setMessages(prev => [...prev, { id: assistantId, role: 'assistant', content: '', toolCalls: [] }]);
    setIsLoading(true);

    historyRef.current = [...historyRef.current, { role: 'user', content: text }];

    try {
      let continueLoop = true;
      while (continueLoop) {
        const response = await askAssistant(historyRef.current);

        historyRef.current = [...historyRef.current, { role: 'assistant', content: response.content }];

        if (response.stop_reason === 'end_turn') {
          const text = response.content
            .filter((b): b is Anthropic.Messages.TextBlock => b.type === 'text')
            .map(b => b.text)
            .join('');
          setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: text } : m));
          continueLoop = false;
        } else if (response.stop_reason === 'tool_use') {
          const toolBlocks = response.content.filter(
            (b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use'
          );

          setMessages(prev => prev.map(m =>
            m.id === assistantId
              ? { ...m, toolCalls: toolBlocks.map(t => ({ name: t.name, done: false })) }
              : m
          ));

          const results: Anthropic.Messages.ToolResultBlockParam[] = toolBlocks.map(t => ({
            type: 'tool_result',
            tool_use_id: t.id,
            content: JSON.stringify(executeTool(t.name, t.input as Record<string, unknown>)),
          }));

          setMessages(prev => prev.map(m =>
            m.id === assistantId
              ? { ...m, toolCalls: toolBlocks.map(t => ({ name: t.name, done: true })) }
              : m
          ));

          historyRef.current = [...historyRef.current, { role: 'user', content: results }];
        } else {
          // max_tokens, refusal, pause_turn...: show whatever text arrived and say why it stopped.
          const partial = response.content
            .filter((b): b is Anthropic.Messages.TextBlock => b.type === 'text')
            .map(b => b.text)
            .join('');
          setMessages(prev => prev.map(m =>
            m.id === assistantId
              ? { ...m, content: partial || `The assistant stopped early (${response.stop_reason ?? 'unknown'}). Try again.`, isError: !partial }
              : m
          ));
          continueLoop = false;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'An error occurred';
      setMessages(prev => prev.map(m =>
        m.id === assistantId ? { ...m, content: msg, isError: true } : m
      ));
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, executeTool]);

  return { messages, isLoading, sendMessage, clearChat };
}
