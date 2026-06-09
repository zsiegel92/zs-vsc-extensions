import { exec } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";

export async function getMergeBaseWithBranch(
	workspaceRoot: string,
	branch: string,
): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		exec(
			`git merge-base HEAD ${branch}`,
			{ cwd: workspaceRoot },
			(error, stdout) => {
				if (error) {
					reject(new Error(`Failed to find merge base with ${branch}`));
					return;
				}
				resolve(stdout.trim());
			},
		);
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

export async function diffActiveFileWithBase(
	getBaseRef: (workspaceRoot: string) => Promise<string>,
	baseLabel: string,
): Promise<void> {
	const editor = vscode.window.activeTextEditor;
	if (!editor) {
		vscode.window.showErrorMessage("No active file to diff.");
		return;
	}

	const fileUri = editor.document.uri;
	if (fileUri.scheme !== "file") {
		vscode.window.showErrorMessage("Current document is not a file on disk.");
		return;
	}

	const filePath = fileUri.fsPath;
	const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);

	if (!workspaceFolder) {
		vscode.window.showErrorMessage("File is not inside a workspace folder.");
		return;
	}

	const workspaceRoot = workspaceFolder.uri.fsPath;
	const relativePath = path.relative(workspaceRoot, filePath);

	try {
		const baseRef = await getBaseRef(workspaceRoot);
		const baseContent = await getFileContentAtRef(
			workspaceRoot,
			baseRef,
			relativePath,
		);
		const basename = path.basename(filePath);
		const tmpPath = path.join(tmpdir(), `__${baseLabel}__${basename}`);
		fs.writeFileSync(tmpPath, baseContent);

		await vscode.commands.executeCommand(
			"vscode.diff",
			vscode.Uri.file(tmpPath),
			fileUri,
			`${basename} (${baseLabel}) <-> ${basename} (HEAD)`,
		);
	} catch (err) {
		vscode.window.showErrorMessage(
			err instanceof Error ? err.message : String(err),
		);
	}
}
