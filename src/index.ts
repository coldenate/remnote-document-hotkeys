import { declareIndexPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { createCommands, type Commands } from './commands';

let commands: Commands | undefined;

declareIndexPlugin(async plugin => {
  if (commands) return;
  commands = createCommands(plugin);
  try {
    await commands.register(WidgetLocation.Popup);
  } catch {
    await plugin.app.toast('Could not register favorites. Check permissions and reload the plugin.').catch(() => {});
  }
}, async () => {
  // RemNote removes the index widget's command contributions on teardown.
  commands?.stop();
  commands = undefined;
});
