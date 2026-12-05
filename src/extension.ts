import * as vscode from "vscode";

import { registerCopyCurrentBranchNameCommand } from "./copy-current-branch-name";
import {
	registerDiffWithMainCommand,
	registerDiffWithStagingCommand,
} from "./diff-with-branch";
import { registerDiffWithGraphiteParentCommand } from "./diff-with-graphite-parent";
import { registerMoveToGitignoredCommand } from "./move-to-gitignored";
import { registerPasteAsMarkdownBlockCommand } from "./paste-as-markdown-block";
import { registerRemoveEmptyLinesCommands } from "./remove-empty-lines";
import { registerStripTrailingWhitespaceCommand } from "./strip-trailing-whitespace";
import { registerToggleInlayHintsCommand } from "./toggle-inlay-hints";

export function activate(context: vscode.ExtensionContext) {
	console.log('Extension "zs-vsc-exts" is now active');

	context.subscriptions.push(
		registerMoveToGitignoredCommand(),
		registerDiffWithGraphiteParentCommand(),
		registerDiffWithMainCommand(),
		registerDiffWithStagingCommand(),
		registerCopyCurrentBranchNameCommand(),
		registerStripTrailingWhitespaceCommand(),
		registerRemoveEmptyLinesCommands(),
		registerPasteAsMarkdownBlockCommand(),
		registerToggleInlayHintsCommand(),
		vscode.commands.registerCommand("extension.toggleTerminalPanelZoom", () =>
			vscode.commands.executeCommand("workbench.action.toggleMaximizedPanel"),
		),
	);
}

export function deactivate() {}
