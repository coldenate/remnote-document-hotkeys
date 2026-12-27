import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';

export const slots = [1, 2, 3, 4, 5] as const;
export type Slot = (typeof slots)[number];
type Step = { title: string } | { parent: string | null } | undefined;
type Root = { id: string; source: string };
export type Context = {
  kb: string;
  slot?: Slot;
  roots: Root[];
  partial: boolean;
};
export type Favorite = { id: string; title: string | null };
export type Target = Root & { title: string };
const maxPanes = 4;
const maxDepth = 24;

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export async function currentKB(plugin: RNPlugin) {
  const kb = await plugin.kb.getCurrentKnowledgeBaseData();
  if (!isId(kb?._id)) throw new Error('Knowledge base unavailable');
  return kb._id;
}

export async function checkKB(plugin: RNPlugin, kb: string) {
  if (await currentKB(plugin) !== kb) throw new Error('Knowledge base changed');
}

function key(kb: string, slot: Slot) {
  if (!isId(kb) || !slots.includes(slot)) throw new Error('Invalid slot or knowledge base');
  return `favorites.v1:${kb}:${slot}`;
}

export async function savedId(plugin: RNPlugin, kb: string, slot: Slot) {
  const value = await plugin.storage.getLocal<unknown>(key(kb, slot));
  // Keep corrupt entries occupied and clearable, without sending them to findOne.
  return value == null ? null : isId(value) ? value : '';
}

async function lookupDocument(plugin: RNPlugin, id: string) {
  if (!isId(id)) return;
  const rem = await plugin.rem.findOne(id);
  return rem?._id === id && await rem.isDocument() === true ? rem : undefined;
}

// Storage and the active KB can each change while the other SDK call is pending.
// Check both sides of the read. RemNote does not offer an atomic compare-and-set.
async function checkFavorite(plugin: RNPlugin, kb: string, slot: Slot, expected: string | null, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await checkKB(plugin, kb);
  signal?.throwIfAborted();
  if (await savedId(plugin, kb, slot) !== expected) throw new Error('Favorite changed');
  signal?.throwIfAborted();
  await checkKB(plugin, kb);
}

export async function openFavorite(plugin: RNPlugin, kb: string, slot: Slot, id: string, signal: AbortSignal) {
  const rem = await lookupDocument(plugin, id);
  if (!rem) throw new Error('Favorite unavailable');
  await checkFavorite(plugin, kb, slot, id, signal);
  signal.throwIfAborted();
  await rem.openRemAsPage();
}

async function title(plugin: RNPlugin, rem: PluginRem) {
  const text = rem.text && await plugin.richText.toString(rem.text);
  return text?.trim() || 'Untitled document';
}

export async function readFavorite(plugin: RNPlugin, kb: string, slot: Slot, signal?: AbortSignal): Promise<Favorite | null> {
  const id = await savedId(plugin, kb, slot);
  signal?.throwIfAborted();
  if (id === null) return null;
  try {
    const rem = await lookupDocument(plugin, id);
    return { id, title: rem ? await title(plugin, rem) : null };
  } catch {
    return { id, title: null };
  }
}

export async function changeFavorite(plugin: RNPlugin, kb: string, slot: Slot, previous: Favorite | null,
  next: Target | null, signal?: AbortSignal) {
  if (next && !await lookupDocument(plugin, next.id)) throw new Error('Document unavailable');
  await checkFavorite(plugin, kb, slot, previous?.id ?? null, signal);
  signal?.throwIfAborted();
  await plugin.storage.setLocal(key(kb, slot), next?.id ?? null);
}

// Snapshot all focus IDs before opening a popup can move the editor selection.
export async function capture(plugin: RNPlugin, kb: string, slot?: Slot, signal?: AbortSignal): Promise<Context> {
  let partial = false;
  function unavailable() { partial = true; return undefined; }
  const [focused, panes, portal, cursor] = await Promise.all([
    plugin.window.getFocusedPaneId().catch(unavailable),
    plugin.window.getOpenPaneIds().catch(unavailable),
    plugin.focus.getFocusedPortal().catch(unavailable),
    plugin.focus.getFocusedRem().catch(unavailable),
  ]);
  signal?.throwIfAborted();
  const listed = Array.isArray(panes) ? panes.slice(0, maxPanes) : [];
  const ordered = [...new Set([focused, ...listed].filter(isId))];
  const roots: Root[] = [];
  const pageIds = await Promise.all(ordered.slice(0, maxPanes).map(pane =>
    plugin.window.getOpenPaneRemId(pane).catch(unavailable)));
  pageIds.forEach((id, i) => {
    if (isId(id)) roots.push({ id, source: ordered[i] === focused ? 'Focused pane' : `Pane ${listed.indexOf(ordered[i]) + 1}` });
  });
  if (isId(portal?._id)) roots.push({ id: portal._id, source: 'Portal location' });
  if (isId(cursor?._id)) roots.push({ id: cursor._id, source: portal ? 'Source note' : 'Cursor' });
  return { kb, slot, roots, partial: partial || !Array.isArray(panes) || panes.length > maxPanes || ordered.length > maxPanes };
}

export async function candidates(plugin: RNPlugin, context: Context, signal?: AbortSignal) {
  // Reapply the capture budget at the widget boundary, including portal and cursor.
  const limit = maxPanes + 2;
  if (!Array.isArray(context.roots)) return { targets: [], partial: true };
  let partial = context.partial === true || context.roots.length > limit;
  async function inspect(id: string): Promise<Step> {
    const rem = await plugin.rem.findOne(id);
    if (rem?._id !== id) return;
    const document = await rem.isDocument();
    if (document === true) return { title: await title(plugin, rem) };
    if (document !== false) return;
    return { parent: rem.parent };
  }
  const cache = new Map<string, Promise<Step>>();
  async function nearest(root: Root): Promise<Target | undefined> {
    if (!isId(root?.id) || !isId(root.source)) { partial = true; return; }
    let id: string | null = root.id;
    const visited = new Set<string>();
    while (isId(id) && visited.size < maxDepth && !visited.has(id)) {
      signal?.throwIfAborted();
      visited.add(id);
      const pending: Promise<Step> = cache.get(id) ?? inspect(id);
      cache.set(id, pending);
      const result: Step = await pending;
      if (!result) { partial = true; return; }
      if ('title' in result) return { id, title: result.title, source: root.source };
      id = result.parent;
    }
    if (id) partial = true;
  }
  const results = await Promise.allSettled(context.roots.slice(0, limit).map(nearest));
  const targets: Target[] = [];
  for (const result of results) {
    if (result.status === 'rejected') { partial = true; continue; }
    const target = result.value;
    if (target && !targets.some(item => item.id === target.id)) targets.push(target);
  }
  return { targets, partial };
}
