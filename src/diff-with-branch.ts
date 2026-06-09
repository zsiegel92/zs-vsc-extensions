import * as vscode from "vscode";

import {
	diffActiveFileWithBase,
	getMergeBaseWithBranch,
} from "./diff-with-base";

function registerDiffWithBranchCommand(
	commandId: string,
	branch: string,
): vscode.Disposable {
	return vscode.commands.registerCommand(commandId, async () => {
		await diffActiveFileWithBase(
			(workspaceRoot) => getMergeBaseWithBranch(workspaceRoot, branch),
			branch,
		);
	});
}

export function registerDiffWithMainCommand(): vscode.Disposable {
	return registerDiffWithBranchCommand("extension.diffWithMain", "main");
}

export function registerDiffWithStagingCommand(): vscode.Disposable {
	return registerDiffWithBranchCommand("extension.diffWithStaging", "staging");
}
