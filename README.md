![White bookmark with a star cutout on a pastel tile](public/logo.svg)

# Favorite Document Hotkeys

Return to any of five RemNote documents without opening the sidebar. Give each document a number, then use its shortcut or run the named command in the omnibar. Favorites are local to this device and separate for each knowledge base.

## Try it with a lecture

1. Place the cursor in a nested note under **Lecture 4: Optics**. Run **Manage favorites** in the omnibar.
2. Check **Document to save**. It should name the lecture, not the nested note. With split panes or a portal, choose the intended document if prompted. The source label and the end of the ID help distinguish identical titles.
3. Select **Assign** on row **1**, check the saved confirmation and close the popup.
4. Open **Exam review** and hide the sidebar. Press **Ctrl + Shift + 1** to reopen the lecture. On a Mac, use **Control**, not Command.

![Illustration: assign Lecture 4: Optics to the empty first row in Manage favorites. From Exam review, press Ctrl + Shift + 1 to reopen the lecture with the sidebar hidden.](public/workflow.svg)

## Commands and shortcut conflicts

| Omnibar command | Default shortcut | Action |
| --- | --- | --- |
| **Manage favorites** | None | Check the target, assign a slot or select a saved title to open it. |
| **Open favorite 1** through **Open favorite 5** | **Ctrl + Shift + 1** through **Ctrl + Shift + 5** | Open that document, or show the corresponding row if it is empty or unavailable. |

If you just used another plugin's sidebar or popup, return focus to the document editor before pressing the shortcut. RemNote may keep keystrokes inside that plugin. You can also run the command by name in the omnibar.

If the shortcut runs the wrong action, search for **Open favorite** in **Settings → Keyboard Shortcuts** and check all five bindings. RemNote can keep a shared shortcut without showing a warning. Give each command its own unused combination. When commands overlap, the most recent one cancels any earlier lookup still in progress. The plugin cannot recall an action already sent to RemNote or override a browser or operating system binding.

## Change a destination or remove a favorite

- **Rename or move:** No reassignment is needed within the same knowledge base. The slot stores a document ID, not its title or path. Reopen the manager to see its current title.
- **Replace:** Open the new document, run **Manage favorites**, verify the target and choose **Replace** on the occupied row. Confirm the new title.
- **Clear:** Choose **Clear** and confirm. This empties just that slot. It does **not** delete the document or remove the command. Use **Cancel** to keep the assignment.
- **Remove the plugin:** To discard saved IDs, clear the occupied rows in each knowledge base on this device first. Then disable or remove the plugin in **Settings → Plugins**. Stop any local development server you started.

## Install on desktop

Use a RemNote desktop client with local plugin support. Mobile is not supported. These instructions use a local copy, not a marketplace listing.

- **Installation ZIP:** If your client offers local ZIP import under **Settings → Plugins**, select `remnote-document-hotkeys.zip` or the built `PluginZip.zip`, not the source archive. Review the read permissions below before enabling it.
- **Development URL:** If your client accepts a local URL instead, extract the installation ZIP or build from source. Serve the folder containing `manifest.json` (the build's `dist/` directory) with a CORS-enabled static server bound to loopback. In **Settings → Plugins → Build**, choose the localhost development option and enter the server's root URL, for example `http://127.0.0.1:4311/`. Keep that server running while using the plugin.

## Troubleshooting

**The document is missing from the picker.** Open it directly as a document, focus its pane and run **Manage favorites** again. The picker starts from the cursor, portal and up to four panes. It checks at most 24 levels per starting point, rather than scanning the knowledge base.

**A row says Unavailable.** The document may be deleted, inaccessible or no longer marked as a document. Check access first. Replace or clear the affected row without changing the other slots. If a save fails after switching knowledge bases, reopen the manager in the intended one.

**A row says Read failed.** Reopen the manager to retry loading that slot. The other rows remain usable.

**I closed the manager during a save.** Reopen it to check the assignment. Closing stops pending checks. A write already sent to RemNote can still complete.

**The shortcut ran but the page did not change.** Try selecting the saved title in the manager. RemNote can ignore a navigation request without returning an error, which the plugin cannot detect.

## Privacy and permissions

The plugin stores up to five document IDs per knowledge base in local plugin storage. They persist across restarts but do not sync to another device. Clearing local app data can remove them.

- **All: Read** allows lookup of saved documents outside the focused subtree, including their titles and parent links.
- **KnowledgeBaseInfo: Read** supplies the knowledge base ID used to separate assignments.

The plugin runs in the sandbox. It requests no permission to edit notes, uses no native code and sends no note content to an external service.

## Build and check the source

Use Node.js 22 or newer and npm. From the standalone source root:

```sh
root="$(pwd -P)"
npm --prefix "$root" prefix  # Check that this prints the same root before installing.
npm --prefix "$root" ci
npm --prefix "$root" run typecheck
npm --prefix "$root" test
npm --prefix "$root" run validate
npm --prefix "$root" run build
```

Tests use synthetic documents. Validation checks the manifest with the pinned RemNote SDK. The build creates `dist/` and `PluginZip.zip`.

## License

Copyright © 2026 coldenate. This plugin is available under the [MIT License](LICENSE.txt). Bundled dependencies retain their own licenses. See the [third-party notices](THIRD-PARTY-NOTICES.txt).
