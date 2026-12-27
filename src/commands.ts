import type { RNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { capture, checkKB, currentKB, openFavorite, savedId, slots, type Slot } from './favorites';

export interface Commands {
  register(location: WidgetLocation.Popup): Promise<void>;
  stop(): void;
}

export function createCommands(plugin: RNPlugin): Commands {
  let active = true;
  let pending: { slot?: Slot; controller: AbortController } | undefined;

  async function notify(message: string) {
    if (active) await plugin.app.toast(message).catch(() => {});
  }

  async function run(slot?: Slot) {
    if (!active || (pending && pending.slot === slot)) return;
    // RemNote can dispatch multiple commands for one binding. Supersede pending work
    // before the older request can navigate or show a popup.
    pending?.controller.abort();
    const controller = new AbortController();
    pending = { slot, controller };
    const { signal } = controller;
    try {
      const kb = await currentKB(plugin);
      if (signal.aborted) return;
      if (slot) {
        const id = await savedId(plugin, kb, slot);
        if (signal.aborted) return;
        if (id) {
          try {
            await openFavorite(plugin, kb, slot, id, signal);
            return;
          } catch {
            // Keep the saved ID. Offer the manager if the original KB is still active.
          }
        }
      }
      if (signal.aborted) return;
      const context = await capture(plugin, kb, slot, signal);
      if (signal.aborted) return;
      await checkKB(plugin, kb);
      if (!signal.aborted) await plugin.widget.openPopup('manager', context);
    } catch {
      if (!signal.aborted) await notify('Could not load favorites. Check your knowledge base and plugin permissions.');
    } finally {
      if (pending?.controller === controller) pending = undefined;
    }
  }

  async function register(location: WidgetLocation.Popup) {
    await plugin.app.registerWidget('manager', location, { dimensions: { width: 'min(480px, 90vw)', height: 'auto' } });
    if (!active) return;
    try {
      await plugin.app.registerCommand({ id: 'manage-favorites', name: 'Manage favorites', action: () => run() });
    } catch {
      await notify('Could not register Manage favorites. Reload the plugin to retry.');
    }
    for (const slot of slots) {
      if (!active) return;
      const command = { id: `open-favorite-${slot}`, name: `Open favorite ${slot}`, action: () => run(slot) };
      try {
        await plugin.app.registerCommand({ ...command, keyboardShortcut: `ctrl+shift+${slot}` });
      } catch {
        if (!active) return;
        try {
          await plugin.app.registerCommand(command);
          await notify(`Use ${command.name} in the omnibar. Remap it in Settings → Keyboard Shortcuts.`);
        } catch {
          await notify(`Could not register ${command.name}. Reload the plugin to retry.`);
        }
      }
    }
  }

  return { register, stop() { active = false; pending?.controller.abort(); } };
}
