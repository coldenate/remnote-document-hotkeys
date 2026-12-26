import type { RNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { createCommands } from '../src/commands';
import type { Context } from '../src/favorites';

type Command = { id: string; name: string; keyboardShortcut?: string; action: () => Promise<void> };

export function fixture() {
  const notes = new Map<string, { title: string; parent: string | null; doc: boolean }>();
  const add = (id: string, title: string, parent: string | null, doc = false) => notes.set(id, { title, parent, doc });
  add('lecture-a', 'Lecture', null, true);
  add('lecture-b', 'Lecture', null, true);
  add('topic', 'Topic', 'lecture-a');
  add('bullet', 'Nested note', 'topic');
  const state = {
    kb: 'university', cursor: 'bullet', portal: '', pane: 'left', blocked: '',
    panes: new Map([['left', 'lecture-a']]),
    storage: new Map<string, string | null>(),
    opened: [] as string[], popups: [] as Context[], messages: [] as string[],
    commands: new Map<string, Command>(), reads: [] as string[],
    denyRead: '', denyOpen: '',
  };
  const plugin = {
    app: {
      async registerWidget() {},
      async registerCommand(command: Command) {
        if (state.blocked && command.keyboardShortcut === state.blocked) throw new Error('Blocked shortcut');
        if (state.commands.has(command.id)) throw new Error('Duplicate registration');
        state.commands.set(command.id, command);
      },
      async toast(message: string) { state.messages.push(message); },
    },
    widget: { async openPopup(_: string, context: Context) { state.popups.push(context); } },
    kb: { async getCurrentKnowledgeBaseData() { return { _id: state.kb }; } },
    storage: {
      async getLocal(key: string) { return state.storage.get(key); },
      async setLocal(key: string, id: string | null) { state.storage.set(key, id); },
    },
    window: {
      async getFocusedPaneId() { return state.pane; },
      async getOpenPaneIds() { return [...state.panes.keys()]; },
      async getOpenPaneRemId(pane: string) { return state.panes.get(pane); },
    },
    focus: {
      async getFocusedPortal() { return state.portal ? { _id: state.portal } : undefined; },
      async getFocusedRem() { return state.cursor ? { _id: state.cursor } : undefined; },
    },
    richText: { async toString(text: string[]) { return text.join(''); } },
    rem: { async findOne(id: string) {
      state.reads.push(id);
      if (state.denyRead === id) throw new Error('Access denied');
      const note = notes.get(id);
      return note && {
        _id: id, text: [note.title], parent: note.parent,
        async isDocument() { return note.doc; },
        async openRemAsPage() {
          if (state.denyOpen === id) throw new Error('Cannot navigate');
          state.opened.push(id);
        },
      };
    } },
  } as unknown as RNPlugin;
  async function activate() {
    const commands = createCommands(plugin);
    await commands.register('Popup' as WidgetLocation.Popup);
    return () => {
      commands.stop();
      state.commands.clear(); // Host removes all contributions for the old widget.
    };
  }
  const run = (slot?: number) => state.commands.get(slot ? `open-favorite-${slot}` : 'manage-favorites')!.action();
  return { state, plugin, notes, add, activate, run };
}
