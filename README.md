# Favorite Document Hotkeys

[![Install from the RemNote marketplace](https://raw.githubusercontent.com/coldenate/remnote-document-hotkeys/main/.github/badges/remnote.svg)](https://www.remnote.com/plugins/remnote-document-hotkeys) [![GitHub release v1.1.0](https://raw.githubusercontent.com/coldenate/remnote-document-hotkeys/main/.github/badges/v1.1.0.svg)](https://github.com/coldenate/remnote-document-hotkeys/releases/tag/v1.1.0)

Jump back to a lecture, reading list or project without opening the sidebar. Save up to five documents in each knowledge base. Each gets a numbered command and a shortcut you can change.

[Install from the RemNote marketplace](https://www.remnote.com/plugins/remnote-document-hotkeys) or search for **Favorite Document Hotkeys** in **Settings → Plugins**.

## Save your first favorite

1. On desktop or web, click inside a document and run **Manage favorites** in the omnibar. You can start from a nested note.
2. Check **Document to save**. If you’re using a portal or split panes, choose the intended document. The source label and the end of the ID help distinguish identical titles.
3. Choose **Assign** on row 1. Wait for **Saved**, then close the popup.
4. Open another document and press **Ctrl + Shift + 1**. On a Mac, use the **Control** key. You can also run **Open favorite 1** in the omnibar.

![Manage favorites in RemNote Guest with Ocean Currents and Marine Biology assigned to the first two slots.](public/screenshot.png)

## Manage your shortcuts

| To do this | Use |
| --- | --- |
| Open a favorite | **Ctrl + Shift + 1** through **Ctrl + Shift + 5**, or **Open favorite 1** through **Open favorite 5**. An empty slot opens the manager. |
| Change a shortcut | Search for **Open favorite** in **Settings → Keyboard Shortcuts**. Assign each command a unique key combination. |
| Change a destination | Open the new document, run **Manage favorites**, check the target, then **Replace** and confirm. |
| Remove a favorite | Choose **Clear** and confirm. The document and the shortcut both stay in RemNote. |

You can rename or move a document within the same knowledge base. The shortcut follows its ID. Reopen the manager to see the new title.

## If a shortcut doesn’t work

- **Nothing happens or the wrong action runs.** Click inside the editor first. A sidebar, browser or system shortcut can intercept keys. RemNote may allow conflicting bindings without warning. Check all five shortcuts or select the title in **Manage favorites**. A newer command cancels any earlier lookup still in progress.
- **The target is missing.** Open the document directly, focus its pane and try again. The picker checks the cursor, portal and up to four panes, following at most 24 levels from each starting point.
- **Offline?** Reconnect and open the document directly before trying the shortcut again. RemNote may need to load it first.
- **Unavailable.** Check whether the document was deleted, lost access or stopped being a document. Replace or clear just that slot.
- **Read failed or the popup closed during a save.** Reopen the manager in the intended knowledge base and check the row. An in-flight write can still finish.

## Privacy and removal

Favorites stay on this device in RemNote’s local plugin storage. Each knowledge base has its own set of up to five document IDs. They survive restarts but can disappear if you clear local app data. They do not sync across devices.

The sandbox requests **All · Read** to look up documents, titles and parents outside the current branch, plus **KnowledgeBaseInfo · Read** to separate assignments. It never edits notes or sends their contents to a third party.

To discard saved IDs, clear the occupied rows in each knowledge base on each device. Then disable or remove the plugin in **Settings → Plugins**.

## Support and license

[Report an issue](https://github.com/coldenate/remnote-document-hotkeys/issues) · [Version history](https://github.com/coldenate/remnote-document-hotkeys/blob/main/CHANGELOG.md)

Copyright © 2026 coldenate. This plugin is available under the [MIT License](LICENSE.txt). Bundled dependencies retain their own licenses. See the [third-party notices](THIRD-PARTY-NOTICES.txt).
