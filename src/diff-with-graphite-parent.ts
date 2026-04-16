import { exec } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";

async function getGraphiteBaseRef(workspaceRoot: string): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		exec("gt trunk", { cwd: workspaceRoot }, (error, stdout) => {
			if (error) {
				exec(
					"gt log --oneline -n 2",
					{ cwd: workspaceRoot },
					(error2, stdout2) => {
						if (error2) {
							reject(
								new Error(
									"Failed to get Graphite parent branch. Is Graphite installed?",
								),
							);
							return;
						}
						const lines = stdout2.trim().split("\n");
						if (lines.length >= 2) {
							const match = lines[1].match(/^([a-f0-9]+)/);
							if (match) {
								resolve(match[1]);
								return;
							}
						}
						reject(new Error("Could not determine parent commit"));
					},
				);
				return;
			}

			const trunk = stdout.trim();
			exec(
				`git merge-base HEAD ${trunk}`,
				{ cwd: workspaceRoot },
				(error2, stdout2) => {
					if (error2) {
						reject(new Error("Failed to find merge base"));
						return;
					}
					resolve(stdout2.trim());
				},
			);
		});
	});
}

async function getFileContentAtRef(
	workspaceRoot: string,
	baseRef: string,
	relativePath: string,
): Promise<string> {
	return new Promise<string>((resolve) => {
		exec(
			`git show ${baseRef}:${relativePath}`,
			{ cwd: workspaceRoot },
			(error, stdout) => {
				if (error) {
					resolve("");
					return;
				}
				resolve(stdout);
			},
		);
	});
}

export function registerDiffWithGraphiteParentCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(
		"extension.diffWithGraphiteParent",
		async () => {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				vscode.window.showErrorMessage("No active file to diff.");
				return;
			}

			const fileUri = editor.document.uri;
			if (fileUri.scheme !== "file") {
				vscode.window.showErrorMessage(
					"Current document is not a file on disk.",
				);
				return;
			}

			const filePath = fileUri.fsPath;
			const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);

			if (!workspaceFolder) {
				vscode.window.showErrorMessage(
					"File is not inside a workspace folder.",
				);
				return;
			}

			const workspaceRoot = workspaceFolder.uri.fsPath;
			const relativePath = path.relative(workspaceRoot, filePath);

			try {
				const baseRef = await getGraphiteBaseRef(workspaceRoot);
				const parentContent = await getFileContentAtRef(
					workspaceRoot,
					baseRef,
					relativePath,
				);
				const basename = path.basename(filePath);
				const tmpPath = path.join(tmpdir(), `__graphite_parent__${basename}`);
				fs.writeFileSync(tmpPath, parentContent);

				await vscode.commands.executeCommand(
					"vscode.diff",
					vscode.Uri.file(tmpPath),
					fileUri,
					`${basename} (parent) <-> ${basename} (HEAD)`,
				);
			} catch (err) {
				vscode.window.showErrorMessage(
					err instanceof Error ? err.message : String(err),
				);
			}
		},
	);
}
