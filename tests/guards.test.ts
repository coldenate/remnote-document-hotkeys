import assert from 'node:assert/strict';
import test from 'node:test';
import { candidates, capture, changeFavorite, currentKB, openFavorite, readFavorite } from '../src/favorites';
import { fixture } from './fixture';

const first = 'favorites.v1:university:1';
const second = 'favorites.v1:university:2';
const a = { id: 'lecture-a', title: 'Lecture', source: 'Focused pane' };
const b = { ...a, id: 'lecture-b' };

test('a delayed command cannot navigate over a newer shortcut', async () => {
  const { state, plugin, run, activate } = fixture();
  state.storage.set(first, a.id);
  state.storage.set(second, b.id);
  await activate();
  const find = plugin.rem.findOne;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  plugin.rem.findOne = async id => {
    if (id === a.id) await gate;
    return find(id);
  };
  const pending = run(1);
  await new Promise(resolve => setImmediate(resolve));
  await run(2);
  release();
  await pending;
  assert.deepEqual(state.opened, [b.id]);
  assert.deepEqual(state.popups, []);
});

test('teardown during the knowledge base lookup stops additional document reads', async () => {
  const { state, run, activate } = fixture();
  state.storage.set(first, a.id);
  const stop = await activate();
  const pending = run(1);
  stop();
  await pending;
  assert.deepEqual(state.reads, []);
});

test('do not open a previous destination if the slot changed during lookup', async () => {
  const { state, plugin, run, activate } = fixture();
  state.storage.set(first, a.id);
  await activate();
  const find = plugin.rem.findOne;
  plugin.rem.findOne = async id => {
    state.storage.set(first, b.id);
    return find(id);
  };
  await run(1);
  assert.deepEqual(state.opened, []);
  assert.equal(state.storage.get(first), b.id);
});

test('a newer edit during the KB check survives an older clear request', async () => {
  const { state, plugin } = fixture();
  state.storage.set(first, a.id);
  const current = plugin.kb.getCurrentKnowledgeBaseData;
  plugin.kb.getCurrentKnowledgeBaseData = async () => {
    state.storage.set(first, b.id);
    return current();
  };
  await assert.rejects(changeFavorite(plugin, state.kb, 1, a, null), /changed/);
  assert.equal(state.storage.get(first), b.id);
});

test('a failed registration or notification leaves other commands available', async () => {
  const { state, plugin, activate, run } = fixture();
  const register = plugin.app.registerCommand;
  state.blocked = 'ctrl+shift+3';
  plugin.app.registerCommand = async command => {
    if (command.id === 'open-favorite-2') throw new Error('Unavailable');
    return register(command);
  };
  plugin.app.toast = async () => { throw new Error('Notifications blocked'); };
  await activate();
  assert.deepEqual([...state.commands.keys()], [
    'manage-favorites', 'open-favorite-1', 'open-favorite-3', 'open-favorite-4', 'open-favorite-5',
  ]);
  await run(3);
  await run(5);
  assert.deepEqual(state.popups.map(popup => popup.slot), [3, 5]);
});

test('invalid KB and stored IDs cannot be used for lookup, and corrupted assignments can be cleared', async () => {
  const { state, plugin, activate, run } = fixture();
  Object.assign(state, { kb: {} });
  await assert.rejects(currentKB(plugin), /Knowledge base/);
  state.kb = 'university';
  state.storage.set(first, { invalid: true } as unknown as string);
  const read = plugin.storage.getLocal;
  plugin.storage.getLocal = async key => structuredClone(await read(key));
  await activate();
  await run(1);
  const invalid = await readFavorite(plugin, state.kb, 1);
  assert.equal(invalid?.title, null);
  assert.deepEqual(state.reads, []);
  assert.equal(state.popups[0].slot, 1);
  await changeFavorite(plugin, state.kb, 1, invalid, null);
  assert.equal(state.storage.get(first), null);
});

for (const fault of ['mismatched ID', 'invalid document flag']) {
  test(`a ${fault} is rejected by navigation and the document picker`, async () => {
    const { plugin, state, activate, run } = fixture();
    state.storage.set(first, a.id);
    const find = plugin.rem.findOne;
    plugin.rem.findOne = async id => {
      const rem = await find(id);
      if (rem) Object.assign(rem, fault === 'mismatched ID' ? { _id: b.id } : { isDocument: async () => 'false' });
      return rem;
    };
    await activate();
    await run(1);
    assert.deepEqual(state.opened, []);
    const result = await candidates(plugin, await capture(plugin, state.kb));
    assert.deepEqual(result, { partial: true, targets: [] });
  });
}

test('a malformed popup cannot expand the six-root lookup budget', async () => {
  const { state, plugin } = fixture();
  const roots = Array.from({ length: 1_000 }, (_, i) => ({ id: String(i), source: 'Cursor' }));
  const result = await candidates(plugin, { kb: state.kb, roots, partial: false });
  assert.equal(state.reads.length, 6);
  assert.equal(result.partial, true);
});

test('capture inspects at most four listed panes and prioritizes a focused pane outside that slice', async () => {
  const { state, plugin } = fixture();
  state.pane = 'last';
  state.panes.set('last', b.id);
  const panes = ['left', 'second', 'third', 'fourth', 'last'];
  Object.defineProperty(panes, 4, { get() { throw new Error('panes scanned past budget'); } });
  plugin.window.getOpenPaneIds = async () => panes;
  const context = await capture(plugin, state.kb);
  assert.equal(context.partial, true);
  assert.deepEqual(context.roots[0], { id: b.id, source: 'Focused pane' });
});

test('two bindings dispatched together cannot both navigate and open the manager', async () => {
  const { state, run, activate } = fixture();
  state.storage.set(first, a.id);
  await activate();
  await Promise.all([run(1), run(3)]);
  assert.deepEqual(state.opened, []);
  assert.deepEqual(state.popups.map(popup => popup.slot), [3]);
  state.popups.length = 0;
  await Promise.all([run(3), run(1)]);
  assert.deepEqual(state.opened, [a.id]);
  assert.deepEqual(state.popups, []);
});

for (const operation of ['save', 'clear', 'open'] as const) {
  test(`closing the picker before ${operation} dispatch cancels the request`, async () => {
    const { plugin, state } = fixture();
    const controller = new AbortController();
    state.storage.set(first, a.id);
    const read = plugin.storage.getLocal;
    plugin.storage.getLocal = async key => {
      controller.abort();
      return read(key);
    };
    const task = operation === 'open'
      ? openFavorite(plugin, state.kb, 1, a.id, controller.signal)
      : changeFavorite(plugin, state.kb, 1, a, operation === 'save' ? b : null, controller.signal);
    await assert.rejects(task, { name: 'AbortError' });
    assert.equal(state.storage.get(first), a.id);
    assert.deepEqual(state.opened, []);
  });
}

test('unmount during ancestor discovery stops follow-up reads', async () => {
  const { plugin, state } = fixture();
  const controller = new AbortController();
  const find = plugin.rem.findOne;
  plugin.rem.findOne = async id => {
    controller.abort();
    return find(id);
  };
  await candidates(plugin, {
    kb: state.kb, roots: [{ id: 'bullet', source: 'Cursor' }], partial: false,
  }, controller.signal);
  assert.deepEqual(state.reads, ['bullet']);
});

test('a KB switch while a storage read is pending prevents clearing that KB', async () => {
  const { state, plugin } = fixture();
  state.storage.set(first, a.id);
  const read = plugin.storage.getLocal;
  plugin.storage.getLocal = async key => {
    state.kb = 'work';
    return read(key);
  };
  await assert.rejects(changeFavorite(plugin, state.kb, 1, a, null), /Knowledge base changed/);
  assert.equal(state.storage.get(first), a.id);
});

test('revalidate the slot after checking the document and its KB', async () => {
  const { state, plugin, run, activate } = fixture();
  await activate();
  state.storage.set(first, a.id);
  const current = plugin.kb.getCurrentKnowledgeBaseData;
  let checks = 0;
  plugin.kb.getCurrentKnowledgeBaseData = async () => {
    if (++checks === 2) state.storage.set(first, b.id);
    return current();
  };
  await run(1);
  assert.deepEqual(state.opened, []);
  assert.equal(state.storage.get(first), b.id);
});

test('cancelled snapshots do not start a new document or pane lookup', async () => {
  const { state, plugin } = fixture();
  state.storage.set(first, a.id);
  const controller = new AbortController();
  let panes = 0;
  plugin.window.getOpenPaneRemId = async () => { panes++; return a.id; };
  const row = readFavorite(plugin, state.kb, 1, controller.signal);
  const context = capture(plugin, state.kb, 1, controller.signal);
  controller.abort();
  await Promise.all([row, context].map(promise => assert.rejects(promise, { name: 'AbortError' })));
  assert.deepEqual(state.reads, []);
  assert.equal(panes, 0);
});
