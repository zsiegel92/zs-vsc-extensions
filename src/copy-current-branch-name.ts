import * as vscode from "vscode";

import {
	getCurrentBranchName,
	getRepositoryContextWithSource,
} from "./git-repository";

export function registerCopyCurrentBranchNameCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(
		"extension.copyCurrentBranchName",
		async () => {
			const repositoryContext = await getRepositoryContextWithSource();
			if (!repositoryContext) {
				vscode.window.showErrorMessage(
					"Open a Git repository or workspace folder to copy the current branch name.",
				);
				return;
			}

			try {
				const usedBranchSource = repositoryContext.branchName
					? "git extension API"
					: "git CLI";
				const branchName = await getCurrentBranchName(repositoryContext);

				await vscode.env.clipboard.writeText(branchName);
				vscode.window.showInformationMessage(
					`Copied branch name: ${branchName} | repo source: ${repositoryContext.repositorySource} | selection source: ${repositoryContext.workspaceSource} | branch source: ${usedBranchSource}`,
				);
			} catch (err) {
				vscode.window.showErrorMessage(
					err instanceof Error ? err.message : String(err),
				);
			}
		},
	);
}
