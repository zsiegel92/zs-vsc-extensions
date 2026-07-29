import * as vscode from "vscode";

const removeEmptyLinesCommandIds = [
	"extension.removeEmptyLines",
	"extension.stripEmptyLines",
	"extension.trimEmptyLines",
];

const removeEmptyLinesFromClipboardCommandIds = [
	"extension.removeEmptyLinesFromClipboard",
	"extension.stripEmptyLinesFromClipboard",
	"extension.trimEmptyLinesFromClipboard",
];

export function removeEmptyLines(text: string): string {
	const lineBreak = text.includes("\r\n") ? "\r\n" : "\n";
	const hasFinalLineBreak = text.endsWith(lineBreak);
	const lines = text.split(lineBreak);

	if (hasFinalLineBreak) {
		lines.pop();
	}

	const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
	return `${nonEmptyLines.join(lineBreak)}${hasFinalLineBreak && nonEmptyLines.length > 0 ? lineBreak : ""}`;
}

async function removeEmptyLinesFromActiveEditor(): Promise<void> {
	const editor = vscode.window.activeTextEditor;
	if (!editor) {
		vscode.window.showErrorMessage(
			"No active editor to remove empty lines from.",
		);
		return;
	}

	const selections = editor.selections.filter(
		(selection) => !selection.isEmpty,
	);
	const ranges =
		selections.length > 0
			? selections
			: [
					new vscode.Range(
						new vscode.Position(0, 0),
						editor.document.positionAt(editor.document.getText().length),
					),
				];
	const replacements = ranges.map((range) => ({
		range,
		text: removeEmptyLines(editor.document.getText(range)),
	}));

	if (
		replacements.every(
			({ range, text }) => editor.document.getText(range) === text,
		)
	) {
		vscode.window.showInformationMessage("No empty lines found.");
		return;
	}

	const editApplied = await editor.edit((editBuilder) => {
		for (const { range, text } of replacements) {
			editBuilder.replace(range, text);
		}
	});

	if (!editApplied) {
		vscode.window.showErrorMessage("Failed to remove empty lines.");
		return;
	}

	vscode.window.showInformationMessage("Removed empty lines.");
}

async function removeEmptyLinesFromClipboard(): Promise<void> {
	try {
		const clipboardText = await vscode.env.clipboard.readText();
		const updatedClipboardText = removeEmptyLines(clipboardText);

		if (clipboardText === updatedClipboardText) {
			vscode.window.showInformationMessage(
				"No empty lines found in clipboard content.",
			);
			return;
		}

		await vscode.env.clipboard.writeText(updatedClipboardText);
		vscode.window.showInformationMessage(
			"Removed empty lines from clipboard content.",
		);
	} catch {
		vscode.window.showErrorMessage(
			"Failed to remove empty lines from clipboard content.",
		);
	}
}

export function registerRemoveEmptyLinesCommands(): vscode.Disposable {
	return vscode.Disposable.from(
		...removeEmptyLinesCommandIds.map((commandId) =>
			vscode.commands.registerCommand(
				commandId,
				removeEmptyLinesFromActiveEditor,
			),
		),
		...removeEmptyLinesFromClipboardCommandIds.map((commandId) =>
			vscode.commands.registerCommand(commandId, removeEmptyLinesFromClipboard),
		),
	);
}
