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

export async function currentKB(plugin: RNPlugin) {
  const kb = await plugin.kb.getCurrentKnowledgeBaseData();
  if (!kb?._id) throw new Error('Knowledge base unavailable');
  return kb._id;
}

export async function checkKB(plugin: RNPlugin, kb: string) {
  if (await currentKB(plugin) !== kb) throw new Error('Knowledge base changed');
}

function key(kb: string, slot: Slot) {
  return `favorites.v1:${kb}:${slot}`;
}

export async function savedId(plugin: RNPlugin, kb: string, slot: Slot) {
  return (await plugin.storage.getLocal<string | null>(key(kb, slot))) ?? null;
}

export async function lookupDocument(plugin: RNPlugin, id: string) {
  const rem = await plugin.rem.findOne(id);
  return rem && await rem.isDocument() ? rem : undefined;
}

async function title(plugin: RNPlugin, rem: PluginRem) {
  const text = rem.text && await plugin.richText.toString(rem.text);
  return text?.trim() || 'Untitled document';
}

export async function readFavorite(plugin: RNPlugin, kb: string, slot: Slot): Promise<Favorite | null> {
  const id = await savedId(plugin, kb, slot);
  if (!id) return null;
  try {
    const rem = await lookupDocument(plugin, id);
    return { id, title: rem ? await title(plugin, rem) : null };
  } catch {
    return { id, title: null };
  }
}

export async function changeFavorite(plugin: RNPlugin, kb: string, slot: Slot, previous: Favorite | null, next: Target | null) {
  if (next && !await lookupDocument(plugin, next.id)) throw new Error('Document unavailable');
  if (await savedId(plugin, kb, slot) !== (previous?.id ?? null)) throw new Error('Favorite changed');
  await checkKB(plugin, kb);
  await plugin.storage.setLocal(key(kb, slot), next?.id ?? null);
}

// Snapshot all focus IDs before opening a popup can move the editor selection.
export async function capture(plugin: RNPlugin, kb: string, slot?: Slot): Promise<Context> {
  let partial = false;
  function unavailable() { partial = true; return undefined; }
  const [focused, panes, portal, cursor] = await Promise.all([
    plugin.window.getFocusedPaneId().catch(unavailable),
    plugin.window.getOpenPaneIds().catch(unavailable),
    plugin.focus.getFocusedPortal().catch(unavailable),
    plugin.focus.getFocusedRem().catch(unavailable),
  ]);
  const ordered = [...new Set([...(focused ? [focused] : []), ...(panes ?? [])])];
  const roots: Root[] = [];
  const pageIds = await Promise.all(ordered.slice(0, maxPanes).map(pane =>
    plugin.window.getOpenPaneRemId(pane).catch(unavailable)));
  pageIds.forEach((id, i) => {
    if (id) roots.push({ id, source: ordered[i] === focused ? 'Focused pane' : `Pane ${(panes?.indexOf(ordered[i]) ?? i) + 1}` });
  });
  if (portal) roots.push({ id: portal._id, source: 'Portal location' });
  if (cursor) roots.push({ id: cursor._id, source: portal ? 'Source note' : 'Cursor' });
  return { kb, slot, roots, partial: partial || ordered.length > maxPanes };
}

export async function candidates(plugin: RNPlugin, context: Context) {
  let partial = context.partial;
  async function inspect(id: string): Promise<Step> {
    const rem = await plugin.rem.findOne(id);
    if (!rem) return;
    if (await rem.isDocument()) return { title: await title(plugin, rem) };
    return { parent: rem.parent };
  }
  const cache = new Map<string, Promise<Step>>();
  async function nearest(root: Root): Promise<Target | undefined> {
    let id: string | null = root.id;
    const visited = new Set<string>();
    while (id && visited.size < maxDepth && !visited.has(id)) {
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
  const results = await Promise.allSettled(context.roots.map(nearest));
  const targets: Target[] = [];
  for (const result of results) {
    if (result.status === 'rejected') { partial = true; continue; }
    const target = result.value;
    if (target && !targets.some(item => item.id === target.id)) targets.push(target);
  }
  return { targets, partial };
}
