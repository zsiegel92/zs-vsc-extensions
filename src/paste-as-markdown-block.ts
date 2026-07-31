import * as vscode from "vscode";

import { removeEmptyLines } from "./remove-empty-lines";

const commandId = "extension.pasteAsMarkdownBlock";

export function formatAsMarkdownBlock(clipboardText: string): string {
	const content = removeEmptyLines(clipboardText);
	const separator = content.endsWith("\n") ? "" : "\n";

	return `\`\`\`\`md\n${content}${separator}\`\`\`\``;
}

async function pasteAsMarkdownBlock(): Promise<void> {
	const editor = vscode.window.activeTextEditor;
	if (!editor) {
		vscode.window.showErrorMessage(
			"No active editor to paste a Markdown block into.",
		);
		return;
	}

	try {
		const clipboardText = await vscode.env.clipboard.readText();
		const markdownBlock = formatAsMarkdownBlock(clipboardText);
		const editApplied = await editor.edit((editBuilder) => {
			for (const selection of editor.selections) {
				editBuilder.replace(selection, markdownBlock);
			}
		});

		if (!editApplied) {
			vscode.window.showErrorMessage("Failed to paste as a Markdown block.");
		}
	} catch {
		vscode.window.showErrorMessage("Failed to paste as a Markdown block.");
	}
}

export function registerPasteAsMarkdownBlockCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(commandId, pasteAsMarkdownBlock);
}
