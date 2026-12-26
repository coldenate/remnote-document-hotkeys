import type { RNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { capture, checkKB, currentKB, lookupDocument, savedId, slots, type Slot } from './favorites';

export interface Commands {
  register(location: WidgetLocation.Popup): Promise<void>;
  stop(): void;
}

export function createCommands(plugin: RNPlugin): Commands {
  let active = true;
  const running = new Set<Slot | undefined>();

  async function run(slot?: Slot) {
    if (!active || running.has(slot)) return;
    running.add(slot);
    try {
      const kb = await currentKB(plugin);
      if (slot) {
        const id = await savedId(plugin, kb, slot);
        if (id) {
          const destination = await lookupDocument(plugin, id).catch(() => undefined);
          if (destination) {
            await checkKB(plugin, kb);
            if (!active) return;
            try {
              await destination.openRemAsPage();
              return;
            } catch {
              // Navigation was denied. Keep the saved ID and offer replacement below.
            }
          }
        }
      }
      if (!active) return;
      const context = await capture(plugin, kb, slot);
      await checkKB(plugin, kb);
      if (active) await plugin.widget.openPopup('manager', context);
    } catch {
      if (active) await plugin.app.toast('Could not load favorites. Check your knowledge base and plugin permissions.');
    } finally {
      running.delete(slot);
    }
  }

  async function register(location: WidgetLocation.Popup) {
    await plugin.app.registerWidget('manager', location, { dimensions: { width: 'min(480px, 90vw)', height: 'auto' } });
    if (!active) return;
    await plugin.app.registerCommand({ id: 'manage-favorites', name: 'Manage favorites', action: () => run() });
    for (const slot of slots) {
      if (!active) return;
      const command = { id: `open-favorite-${slot}`, name: `Open favorite ${slot}`, action: () => run(slot) };
      try {
        await plugin.app.registerCommand({ ...command, keyboardShortcut: `ctrl+shift+${slot}` });
      } catch {
        if (!active) return;
        await plugin.app.registerCommand(command);
        await plugin.app.toast(`Use ${command.name} in the omnibar. Remap it in Settings → Keyboard Shortcuts.`);
      }
    }
  }

  return { register, stop() { active = false; } };
}
