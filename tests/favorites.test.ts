import assert from 'node:assert/strict';
import test from 'node:test';
import { candidates, capture, changeFavorite, readFavorite, savedId, slots } from '../src/favorites';
import { fixture } from './fixture';

const a = { id: 'lecture-a', title: 'Lecture', source: 'Focused pane' };
const b = { ...a, id: 'lecture-b' };

test('nested note and zoomed pane resolve the containing document before popup focus changes', async () => {
  const { state, plugin, activate, run } = fixture();
  state.panes.set('left', 'topic');
  await activate();
  await run();
  state.cursor = 'lecture-b';
  state.panes.clear();
  const result = await candidates(plugin, state.popups[0]);
  assert.deepEqual(result.targets, [a]);
  assert.deepEqual(state.reads.sort(), ['bullet', 'lecture-a', 'topic']);
  await changeFavorite(plugin, state.kb, 1, null, result.targets[0]);
  await run(1);
  assert.deepEqual(state.opened, ['lecture-a']);
});

test('portal and split show source and host separately even when their titles match', async () => {
  const { state, plugin, add } = fixture();
  add('portal', 'Embedded', 'lecture-b');
  state.portal = 'portal';
  state.pane = 'right';
  state.panes.set('right', 'lecture-b');
  const choices = () => capture(plugin, state.kb).then(ctx => candidates(plugin, ctx));
  assert.deepEqual((await choices()).targets, [b, { ...a, source: 'Pane 1' }]);
  state.panes.clear();
  state.pane = '';
  assert.deepEqual((await choices()).targets, [{ ...b, source: 'Portal location' }, { ...a, source: 'Source note' }]);
  state.portal = state.cursor = '';
  assert.deepEqual((await choices()).targets, []);
});

test('two same-title favorites survive move, rename, restart and switching KBs', async () => {
  const { state, plugin, notes, activate, run } = fixture();
  const stop = await activate();
  await changeFavorite(plugin, state.kb, 1, null, a);
  await changeFavorite(plugin, state.kb, 2, null, b);
  assert.deepEqual([...state.storage.values()], [a.id, b.id]);
  Object.assign(notes.get(a.id)!, { title: 'Advanced optics', parent: b.id });
  stop();
  await activate();
  assert.deepEqual(await readFavorite(plugin, state.kb, 1), { id: a.id, title: 'Advanced optics' });
  await run(1);
  await run(2);
  assert.deepEqual(state.opened, [a.id, b.id]);
  state.kb = 'work';
  await run(1);
  assert.equal(state.popups[0].slot, 1);
  assert.deepEqual(state.opened, [a.id, b.id]);
  await changeFavorite(plugin, state.kb, 1, null, b);
  assert.equal(await savedId(plugin, 'university', 1), a.id);
  assert.equal(await savedId(plugin, 'work', 1), b.id);
  await assert.rejects(changeFavorite(plugin, 'university', 1, a, null), /Knowledge base/);
});

for (const reason of ['deleted', 'denied lookup', 'denied navigation', 'no longer document']) {
  test(`${reason}: offer reassignment only for requested slot, then clear`, async () => {
    const { state, plugin, notes, activate, run } = fixture();
    await activate();
    await changeFavorite(plugin, state.kb, 3, null, a);
    await changeFavorite(plugin, state.kb, 5, null, b);
    if (reason === 'deleted') notes.delete(a.id);
    if (reason === 'denied lookup') state.denyRead = a.id;
    if (reason === 'denied navigation') state.denyOpen = a.id;
    if (reason === 'no longer document') notes.get(a.id)!.doc = false;
    await run(3);
    assert.deepEqual(state.opened, []);
    assert.deepEqual(state.popups.map(ctx => ctx.slot), [3]);
    assert.equal(await savedId(plugin, state.kb, 3), a.id);
    const old = await readFavorite(plugin, state.kb, 3);
    if (reason !== 'denied navigation') assert.deepEqual(old, { id: a.id, title: null });
    await changeFavorite(plugin, state.kb, 3, old, b);
    await run(3);
    await changeFavorite(plugin, state.kb, 3, b, null);
    await run(3);
    await run(5);
    assert.deepEqual(state.popups.map(ctx => ctx.slot), [3, 3]);
    assert.deepEqual(state.opened, [b.id, b.id]);
    assert.equal(await savedId(plugin, state.kb, 3), null);
    assert.equal(await savedId(plugin, state.kb, 5), b.id);
  });
}

test('blocked shortcut leaves all omnibar actions usable and gives remap guidance', async () => {
  const { state, activate, run } = fixture();
  state.blocked = 'ctrl+shift+4';
  await activate();
  assert.match(state.messages.join(' '), /Open favorite 4.*Settings → Keyboard Shortcuts/);
  for (const slot of slots) await run(slot);
  assert.deepEqual(state.popups.map(p => p.slot), [1, 2, 3, 4, 5]);
  assert.deepEqual([...state.commands.values()].map(c => c.name), ['Manage favorites', ...slots.map(n => `Open favorite ${n}`)]);
  assert.equal(state.storage.size, 0);
});

test('teardown suppresses pending and stale opens; reactivation handles a concurrent duplicate once', async () => {
  const { state, plugin, activate, run } = fixture();
  await changeFavorite(plugin, state.kb, 1, null, a);
  const stop = await activate();
  const stale = state.commands.get('open-favorite-1')!.action;
  const pending = stale();
  stop();
  await pending;
  await activate();
  await stale();
  await Promise.all([run(1), run(1)]);
  assert.deepEqual(state.opened, [a.id]);
  assert.deepEqual(state.popups, []);
});

test('a stale picker cannot overwrite another choice or assign a vanished target', async () => {
  const { state, plugin, notes } = fixture();
  await changeFavorite(plugin, state.kb, 1, null, a);
  await assert.rejects(changeFavorite(plugin, state.kb, 1, null, b), /changed/);
  notes.delete(b.id);
  await assert.rejects(changeFavorite(plugin, state.kb, 1, a, b), /unavailable/);
  assert.deepEqual([...state.storage.values()], [a.id]);
});

test('deep/cyclic ancestry and excess panes stop without picking an arbitrary note', async () => {
  const { plugin, state, add } = fixture();
  state.panes.clear();
  state.pane = '';
  for (let i = 0; i < 28; i++) add(`n${i}`, 'Note', `n${i + 1}`);
  state.cursor = 'n0';
  add('loop', 'cycle', 'loop');
  state.portal = 'loop';
  for (let i = 0; i < 5; i++) state.panes.set(`pane${i}`, i === 4 ? b.id : 'loop');
  const result = await candidates(plugin, await capture(plugin, state.kb));
  assert.deepEqual(result, { partial: true, targets: [] });
  assert.equal(state.reads.length, 25);
  assert.ok(!state.reads.includes('n24') && !state.reads.includes(b.id));
});
