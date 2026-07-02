import { type ExecException, exec } from "node:child_process";
import * as path from "node:path";
import * as vscode from "vscode";

interface GitHead {
	name?: string;
}

export interface GitRepository {
	rootUri: vscode.Uri;
	state: {
		HEAD?: GitHead;
	};
}

interface GitApi {
	repositories: GitRepository[];
}

interface GitExtensionExports {
	getAPI(version: 1): GitApi;
}

export type WorkspaceSelectionSource =
	| "active editor"
	| "matching workspace folder"
	| "first workspace folder"
	| "first detected repository";

export interface RepositorySelectionResult {
	repository?: GitRepository;
	workspaceSource: WorkspaceSelectionSource;
}

export type RepositoryContext =
	| {
			root: string;
			branchName?: string;
			repositorySource: "git extension API";
			workspaceSource: WorkspaceSelectionSource;
	  }
	| {
			root: string;
			branchName?: string;
			repositorySource: "workspace";
			workspaceSource: Exclude<
				WorkspaceSelectionSource,
				"first detected repository"
			>;
	  };

export type BranchNameSource = "git CLI" | "git extension API";

export interface CurrentBranchName {
	name: string;
	source: BranchNameSource;
}

export type GitCliBranchLookupResult =
	| {
			status: "found";
			branchName: string;
	  }
	| {
			status: "detached";
	  }
	| {
			status: "failed";
			error: Error;
	  };

async function getGitApi(): Promise<GitApi | undefined> {
	const gitExtension =
		vscode.extensions.getExtension<GitExtensionExports>("vscode.git");
	if (!gitExtension) {
		return undefined;
	}

	const exports = gitExtension.isActive
		? gitExtension.exports
		: await gitExtension.activate();
	return exports?.getAPI(1);
}

export function normalizeBranchName(
	branchName: string | undefined,
): string | undefined {
	const normalized = branchName?.trim();
	if (!normalized || normalized === "HEAD") {
		return undefined;
	}

	return normalized;
}

function isPathEqualOrNested(
	candidatePath: string,
	targetPath: string,
): boolean {
	return (
		candidatePath === targetPath ||
		candidatePath.startsWith(`${targetPath}${path.sep}`)
	);
}

function getRepositoryForPath(
	filePath: string,
	repositories: GitRepository[],
): GitRepository | undefined {
	return repositories.find((repo) =>
		isPathEqualOrNested(filePath, repo.rootUri.fsPath),
	);
}

function getBestRepositoryForWorkspaceFolder(
	workspaceFolderPath: string,
	repositories: GitRepository[],
): GitRepository | undefined {
	const matchingRepositories = repositories.filter((repo) => {
		const repoRoot = repo.rootUri.fsPath;
		return (
			isPathEqualOrNested(workspaceFolderPath, repoRoot) ||
			isPathEqualOrNested(repoRoot, workspaceFolderPath)
		);
	});

	if (!matchingRepositories.length) {
		return undefined;
	}

	return matchingRepositories.sort(
		(left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length,
	)[0];
}

export function selectRepositoryForWindow(
	repositories: GitRepository[],
	activeFilePath: string | undefined,
	workspaceFolderPaths: string[],
): RepositorySelectionResult {
	if (activeFilePath) {
		const repository = getRepositoryForPath(activeFilePath, repositories);
		if (repository) {
			return {
				repository,
				workspaceSource: "active editor",
			};
		}
	}

	if (workspaceFolderPaths.length) {
		const primaryWorkspaceFolder = workspaceFolderPaths[0];
		const repository = getBestRepositoryForWorkspaceFolder(
			primaryWorkspaceFolder,
			repositories,
		);
		if (repository) {
			return {
				repository,
				workspaceSource:
					workspaceFolderPaths.length === 1
						? "matching workspace folder"
						: "first workspace folder",
			};
		}
	}

	return {
		repository: repositories[0],
		workspaceSource: "first detected repository",
	};
}

export async function getRepositoryContextWithSource(): Promise<
	RepositoryContext | undefined
> {
	const activeFilePath = vscode.window.activeTextEditor?.document.uri.fsPath;
	const workspaceFolderPaths =
		vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath) ?? [];
	const gitApi = await getGitApi();

	if (gitApi?.repositories.length) {
		const selectedRepository = selectRepositoryForWindow(
			gitApi.repositories,
			activeFilePath,
			workspaceFolderPaths,
		);
		const repository = selectedRepository.repository;

		if (repository) {
			return {
				root: repository.rootUri.fsPath,
				branchName: normalizeBranchName(repository.state.HEAD?.name),
				repositorySource: "git extension API",
				workspaceSource: selectedRepository.workspaceSource,
			};
		}
	}

	const workspaceFolder = activeFilePath
		? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(activeFilePath))
		: vscode.workspace.workspaceFolders?.[0];

	if (!workspaceFolder) {
		return undefined;
	}

	return {
		root: workspaceFolder.uri.fsPath,
		repositorySource: "workspace",
		workspaceSource: activeFilePath
			? "active editor"
			: "first workspace folder",
	};
}

function isDetachedHeadError(error: ExecException): boolean {
	return error.code === 1;
}

function createDetachedHeadError(): Error {
	return new Error(
		"The current Git checkout is detached. Switch to a branch to copy its name.",
	);
}

function createBranchLookupError(): Error {
	return new Error("Failed to determine the current Git branch.");
}

function getCurrentBranchNameFromGitCli(
	repositoryRoot: string,
): Promise<GitCliBranchLookupResult> {
	return new Promise<GitCliBranchLookupResult>((resolve) => {
		exec(
			"git symbolic-ref --quiet --short HEAD",
			{ cwd: repositoryRoot },
			(error, stdout) => {
				if (error) {
					resolve(
						isDetachedHeadError(error)
							? { status: "detached" }
							: { status: "failed", error: createBranchLookupError() },
					);
					return;
				}

				const name = normalizeBranchName(stdout);
				if (!name) {
					resolve({ status: "failed", error: createBranchLookupError() });
					return;
				}

				resolve({ status: "found", branchName: name });
			},
		);
	});
}

export async function getCurrentBranchName(
	repositoryContext: RepositoryContext,
	getBranchNameFromGitCli = getCurrentBranchNameFromGitCli,
): Promise<CurrentBranchName> {
	const cliBranchName = await getBranchNameFromGitCli(repositoryContext.root);

	if (cliBranchName.status === "found") {
		return {
			name: cliBranchName.branchName,
			source: "git CLI",
		};
	}

	if (cliBranchName.status === "detached") {
		throw createDetachedHeadError();
	}

	if (repositoryContext.branchName) {
		return {
			name: repositoryContext.branchName,
			source: "git extension API",
		};
	}

	throw cliBranchName.error;
}
