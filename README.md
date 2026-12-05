# ZS VS Code Extensions

A collection of VS Code utilities for file management and Git workflows.

## Commands

### Move to Gitignored Folder

Move the active file to any directory listed in your `.gitignore`.

- Browse into subfolders of gitignored directories with an interactive picker
- Navigate up/down the folder tree before selecting a destination

**Usage:**
1. Open the file you want to move
2. Run `Move to Gitignored Folder` from the Command Palette
3. Select a gitignored folder (or navigate into its subfolders)
4. The file is moved and reopened at its new location

### Diff with Graphite Parent Branch

Compare the current file against its version in the Graphite parent branch.

**Usage:**
1. Open any file tracked in Git
2. Run `Diff with Graphite Parent Branch` from the Command Palette
3. A diff view opens showing changes between the parent branch and your current version

**Requirements:** [Graphite CLI](https://graphite.dev/) must be installed.

### Copy Current Branch Name to Clipboard

Copy the current Git branch name for the active workspace to the system clipboard.

**Usage:**
1. Open any file in your repo, or focus the workspace
2. Run `Copy Current Branch Name to Clipboard` from the Command Palette
3. The current branch name is copied to your clipboard

### Toggle Inlay Hints Pressed Mode

Toggle the user-level `editor.inlayHints.enabled` setting between `"offUnlessPressed"` and `"onUnlessPressed"`.

**Default shortcut:** `Ctrl+H`

### Remove Empty Lines (from Selection or File)

Remove blank and whitespace-only lines from the selected text. If there is no selection, the command applies to the entire active file.

The command is also available in the Command Palette as `Strip Empty Lines (from Selection or File)` and `Trim Empty Lines (from Selection or File)`.

### Paste as Markdown Block

Paste the clipboard content into the active editor inside a four-backtick `md` fence, removing blank and whitespace-only lines from the content first.

### Terminal: Toggle Panel Zoom

Maximize the terminal panel or restore it to its previous size. The shortcut below also widens the focused split into its neighbor when maximizing a bottom or top panel. VS Code requires center panel alignment for those positions.

To share an existing editor zoom chord, put these entries after the editor binding in your user `keybindings.json`, in the order shown.

```json
{
  "key": "cmd+k cmd+z",
  "command": "extension.toggleTerminalPanelZoom",
  "when": "terminalFocus && panelFocus && !terminalEditorFocus"
},
{
  "key": "cmd+k cmd+z",
  "command": "extension.toggleTerminalPanelZoom",
  "when": "terminalFocus && panelFocus && !terminalEditorFocus && !panelMaximized && terminalSplitPaneActive && panelPosition =~ /^(bottom|top)$/ && panelAlignment == center",
  "args": { "widenSplit": true }
},
{
  "key": "cmd+k cmd+z",
  "command": "extension.toggleTerminalPanelZoom",
  "when": "terminalFocus && panelFocus && !terminalEditorFocus && panelMaximized && terminalSplitPaneActive && panelPosition =~ /^(bottom|top)$/ && panelAlignment == center",
  "args": { "equalizeSplits": true }
}
```

On restore, the shortcut balances the splits in the active tab to within the granularity of VS Code’s resize commands. Double-click a split divider for pixel-exact equal widths.

## Keyboard Shortcuts

These commands can be bound to keyboard shortcuts. Open your keybindings.json (`Cmd+K Cmd+S` → click the file icon in the top right) and add:

```json
{
  "key": "ctrl+shift+m",
  "command": "extension.moveToGitignored",
  "when": "editorTextFocus"
},
{
  "key": "ctrl+shift+d",
  "command": "extension.diffWithGraphiteParent",
  "when": "editorTextFocus"
},
{
  "key": "cmd+k cmd+shift+c",
  "command": "extension.copyCurrentBranchName"
},
{
  "key": "ctrl+h",
  "command": "extension.toggleInlayHintsPressedMode"
}
```

## Installation

```sh
# Build from source
pnpm install
pnpm run compile
pnpm run package
```

Then install the `.vsix` file:

**Via VS Code UI:**
1. Open the Extensions view (`Cmd+Shift+X`)
2. Click the `...` menu (top right of the Extensions sidebar)
3. Select **Install from VSIX...**
4. Navigate to and select `zs-vsc-exts-0.0.1.vsix`

**Via command line:**
```sh
code --install-extension zs-vsc-exts-0.0.1.vsix
```

## Requirements

- A workspace with a `.gitignore` file (for Move to Gitignored)
- Graphite CLI installed (for Diff with Graphite Parent)
- A Git repository (for Copy Current Branch Name to Clipboard)

## License

[MIT](LICENSE.md)
