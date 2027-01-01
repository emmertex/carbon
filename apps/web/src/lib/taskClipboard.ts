import { captureTask, getItem, pasteTask, type Db, type TaskClipboard } from '@carbon/core';
import { getDb } from './db';
import { itemTreeToMarkdown } from './exportMarkdown';
import { mutate } from './mutate';
import { getCurrentUserId, useStore } from './store';

// Keep the structured data local. The clipboard contains ordinary Markdown and
// an opaque marker so copying unrelated text supersedes even a pending cut.
const format = 'application/x-carbon-task';
let pending: { db: Db; owner: string | null; token: string; clip: TaskClipboard } | null = null;

function notify(message: string) {
  useStore.getState().showToast({ message });
}

function insert(clip: TaskClipboard, destination: Parameters<typeof pasteTask>[3]) {
  const id = mutate((db, dev) => pasteTask(db, dev, clip, destination, getCurrentUserId()));
  useStore.getState().select(id);
}

export function duplicateTask(id: string) {
  try {
    insert(captureTask(getDb(), id), { after: id });
    notify('Task duplicated');
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Could not duplicate task');
  }
}

export function handleTaskClipboard(event: ClipboardEvent, path: string) {
  const data = event.clipboardData;
  const state = useStore.getState();
  if (!data || event.defaultPrevented || !state.ready || state.workspaceLocked ||
      state.loginOpen || document.querySelector('[role=dialog]') ||
      window.getSelection()?.isCollapsed === false ||
      /^\/(trash|settings|notes|recipes|note)(\/|$)/.test(path)) return;

  const focused = document.activeElement?.getAttribute('data-focused-task');
  const selected = focused || (state.selectedKind === 'item' ? state.selectedId : null);
  const container = path.match(/^\/(?:project|focus)\/([^/]+)/)?.[1];
  const owner = getCurrentUserId();
  try {
    if (event.type !== 'paste') {
      if (!selected) return;
      const db = getDb();
      const task = getItem(db, selected);
      if (task?.type !== 'task' || task.deleted || task.sys_kind) return;
      const cut = event.type === 'cut';
      const clip = captureTask(db, selected, cut);
      const token = crypto.getRandomValues(new Uint32Array(4)).join('-');
      data.setData('text/plain', itemTreeToMarkdown(selected));
      data.setData(format, token);
      pending = { db, owner, token, clip };
      event.preventDefault();
      notify(cut ? 'Task cut. Paste to move it.' : 'Task copied');
      return;
    }

    if (!pending || pending.owner !== owner || data.getData(format) !== pending.token ||
        pending.db !== getDb()) return;
    const { clip } = pending;
    event.preventDefault();
    if (selected && selected !== container) {
      insert(clip, { after: selected });
    } else if (container || path === '/inbox' || path === '/all') {
      insert(clip, { parent: container ?? null });
    } else {
      notify('Select a task or open a project or Inbox to paste');
      return;
    }
    if (clip.cut) pending = null;
    notify(clip.cut ? 'Task moved' : 'Task pasted');
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Could not complete task action');
  }
}
