import { exec } from "node:child_process";
import * as vscode from "vscode";

import {
	diffActiveFileWithBase,
	getMergeBaseWithBranch,
} from "./diff-with-base";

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
			getMergeBaseWithBranch(workspaceRoot, trunk).then(resolve, reject);
		});
	});
}

export function registerDiffWithGraphiteParentCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(
		"extension.diffWithGraphiteParent",
		async () => {
			await diffActiveFileWithBase(getGraphiteBaseRef, "parent");
		},
	);
}
