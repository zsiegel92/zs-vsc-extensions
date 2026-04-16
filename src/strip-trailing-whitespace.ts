import * as vscode from "vscode";

export function registerStripTrailingWhitespaceCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(
		"extension.stripTrailingWhitespace",
		async () => {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				vscode.window.showErrorMessage(
					"No active editor to strip trailing whitespace.",
				);
				return;
			}

			const trailingWhitespaceRanges: vscode.Range[] = [];
			for (
				let lineNumber = 0;
				lineNumber < editor.document.lineCount;
				lineNumber++
			) {
				const line = editor.document.lineAt(lineNumber);
				const trimmedLine = line.text.trimEnd();

				if (trimmedLine.length === line.text.length) {
					continue;
				}

				trailingWhitespaceRanges.push(
					new vscode.Range(
						lineNumber,
						trimmedLine.length,
						lineNumber,
						line.text.length,
					),
				);
			}

			if (trailingWhitespaceRanges.length === 0) {
				vscode.window.showInformationMessage("No trailing whitespace found.");
				return;
			}

			const editApplied = await editor.edit((editBuilder) => {
				for (const range of trailingWhitespaceRanges) {
					editBuilder.delete(range);
				}
			});

			if (!editApplied) {
				vscode.window.showErrorMessage("Failed to strip trailing whitespace.");
				return;
			}

			vscode.window.showInformationMessage("Stripped trailing whitespace.");
		},
	);
}
