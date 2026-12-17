import { useCallback } from 'react';
import type { ActionItem, AreaTag, Priority, Status } from './actionSchema';
import { useCollection } from '../studio/react';
import { uid } from '../studio/index';

export type NewAction = Omit<ActionItem, 'id' | 'createdAt' | 'updatedAt' | 'status'> & {
  status?: Status;
};

type FilterOptions = {
  areaTag?: AreaTag;
  priority?: Priority;
  status?: Status;
  owner?: string;
  dueBefore?: string;
  dueAfter?: string;
};

const now = () => new Date().toISOString();
const build = (item: NewAction): ActionItem => ({ ...item, id: uid('act'), status: item.status ?? 'open', createdAt: now(), updatedAt: now() });

/** The studio's action items. Shared: People, Legal and Analytics read the same list. */
export function useStudioActions() {
  const [actions, save] = useCollection<ActionItem[]>('actions');

  const addAction = useCallback((item: NewAction): ActionItem => {
    const next = build(item);
    save(prev => [next, ...prev], `Added “${next.task}”`);
    return next;
  }, [save]);

  const addActions = useCallback((items: NewAction[]): ActionItem[] => {
    const next = items.map(build);
    save(prev => [...next, ...prev], `Added ${next.length} action items`);
    return next;
  }, [save]);

  const updateAction = useCallback((id: string, patch: Partial<ActionItem>) => {
    save(prev => prev.map(a => (a.id === id ? { ...a, ...patch, updatedAt: now() } : a)), patch.status === 'done' ? 'Finished an action item' : 'Updated an action item');
  }, [save]);

  const cycleStatus = useCallback((id: string) => {
    const after: Record<Status, Status> = { open: 'in-progress', 'in-progress': 'done', done: 'open' };
    save(prev => prev.map(a => (a.id === id ? { ...a, status: after[a.status], updatedAt: now() } : a)), 'Updated an action item');
  }, [save]);

  const removeAction = useCallback((id: string) => {
    save(prev => prev.filter(a => a.id !== id), 'Removed an action item');
  }, [save]);

  const filterBy = useCallback((opts: FilterOptions): ActionItem[] => {
    return actions.filter(a => {
      if (opts.areaTag && a.areaTag !== opts.areaTag) return false;
      if (opts.priority && a.priority !== opts.priority) return false;
      if (opts.status && a.status !== opts.status) return false;
      if (opts.owner && a.owner.toLowerCase() !== opts.owner.toLowerCase()) return false;
      if (opts.dueBefore && a.dueDate && a.dueDate > opts.dueBefore) return false;
      if (opts.dueAfter && a.dueDate && a.dueDate < opts.dueAfter) return false;
      return true;
    });
  }, [actions]);

  const exportJSON = useCallback((): string => {
    return JSON.stringify(actions, null, 2);
  }, [actions]);

  const downloadJSON = useCallback(() => {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ea-actions-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [exportJSON]);

  const importJSON = useCallback((json: string) => {
    try {
      const imported: ActionItem[] = JSON.parse(json);
      const known = new Set(actions.map(a => a.id));
      save(prev => [...imported.filter(a => !known.has(a.id)), ...prev], 'Imported action items');
    } catch {
      window.alert('That file is not an action list exported from here.');
    }
  }, [actions, save]);

  const summary = {
    total: actions.length,
    open: actions.filter(a => a.status === 'open').length,
    inProgress: actions.filter(a => a.status === 'in-progress').length,
    done: actions.filter(a => a.status === 'done').length,
    urgent: actions.filter(a => a.priority === 'urgent' && a.status !== 'done').length,
    byArea: Object.fromEntries(
      ['overall','web','social','ember-coast','deepwell','closing-shift'].map(area => [
        area,
        actions.filter(a => a.areaTag === area && a.status !== 'done').length
      ])
    ) as Record<AreaTag, number>,
  };

  return {
    actions,
    summary,
    addAction,
    addActions,
    updateAction,
    cycleStatus,
    removeAction,
    filterBy,
    exportJSON,
    downloadJSON,
    importJSON,
  };
}
