import * as assert from "node:assert";
import * as vscode from "vscode";

import {
	type GitCliBranchLookupResult,
	getCurrentBranchName,
	normalizeBranchName,
	type RepositoryContext,
	selectRepositoryForWindow,
} from "../git-repository";
import { formatAsMarkdownBlock } from "../paste-as-markdown-block";
import { removeEmptyLines } from "../remove-empty-lines";
import { getNextInlayHintsPressedMode } from "../toggle-inlay-hints";

suite("copyCurrentBranchName repository selection", () => {
	const createRepository = (rootPath: string, branchName?: string) => ({
		rootUri: vscode.Uri.file(rootPath),
		state: {
			HEAD: branchName ? { name: branchName } : undefined,
		},
	});

	test("uses the active editor repository when available", () => {
		const repositories = [
			createRepository("/repos/alpha", "alpha-branch"),
			createRepository("/repos/beta", "beta-branch"),
		];

		const selection = selectRepositoryForWindow(
			repositories,
			"/repos/beta/src/file.ts",
			["/repos/alpha", "/repos/beta"],
		);

		assert.strictEqual(selection.repository?.rootUri.fsPath, "/repos/beta");
		assert.strictEqual(selection.workspaceSource, "active editor");
	});

	test("uses the single open workspace folder when no editor is active", () => {
		const repositories = [
			createRepository("/repos/other", "other-branch"),
			createRepository("/repos/project", "project-branch"),
		];

		const selection = selectRepositoryForWindow(repositories, undefined, [
			"/repos/project",
		]);

		assert.strictEqual(selection.repository?.rootUri.fsPath, "/repos/project");
		assert.strictEqual(selection.workspaceSource, "matching workspace folder");
	});

	test("uses the first workspace folder instead of the first detected repository", () => {
		const repositories = [
			createRepository("/repos/second", "second-branch"),
			createRepository("/repos/first", "first-branch"),
		];

		const selection = selectRepositoryForWindow(repositories, undefined, [
			"/repos/first",
			"/repos/second",
		]);

		assert.strictEqual(selection.repository?.rootUri.fsPath, "/repos/first");
		assert.strictEqual(selection.workspaceSource, "first workspace folder");
	});

	test("falls back to the first detected repository when no workspace folder matches", () => {
		const repositories = [
			createRepository("/repos/fallback", "fallback-branch"),
			createRepository("/repos/other", "other-branch"),
		];

		const selection = selectRepositoryForWindow(repositories, undefined, [
			"/workspace/without-a-repo",
		]);

		assert.strictEqual(selection.repository?.rootUri.fsPath, "/repos/fallback");
		assert.strictEqual(selection.workspaceSource, "first detected repository");
	});
});

suite("current branch name lookup", () => {
	const createRepositoryContext = (branchName?: string): RepositoryContext => ({
		root: "/repos/project",
		branchName,
		repositorySource: "git extension API",
		workspaceSource: "matching workspace folder",
	});

	const createGitCliLookup = (result: GitCliBranchLookupResult) => async () =>
		result;

	test("uses the git CLI branch before the git extension API branch", async () => {
		const branch = await getCurrentBranchName(
			createRepositoryContext("stale-branch"),
			createGitCliLookup({ status: "found", branchName: "fresh-branch" }),
		);

		assert.deepStrictEqual(branch, {
			name: "fresh-branch",
			source: "git CLI",
		});
	});

	test("falls back to the git extension API branch when git CLI lookup fails", async () => {
		const branch = await getCurrentBranchName(
			createRepositoryContext("api-branch"),
			createGitCliLookup({
				status: "failed",
				error: new Error("git unavailable"),
			}),
		);

		assert.deepStrictEqual(branch, {
			name: "api-branch",
			source: "git extension API",
		});
	});

	test("does not use a stale git extension API branch when git reports detached HEAD", async () => {
		await assert.rejects(
			getCurrentBranchName(
				createRepositoryContext("stale-branch"),
				createGitCliLookup({ status: "detached" }),
			),
			/detached/,
		);
	});

	test("throws the git CLI failure when no branch source is available", async () => {
		await assert.rejects(
			getCurrentBranchName(
				createRepositoryContext(),
				createGitCliLookup({
					status: "failed",
					error: new Error("git unavailable"),
				}),
			),
			/git unavailable/,
		);
	});
});

suite("branch name normalization", () => {
	test("keeps a valid branch name", () => {
		assert.strictEqual(
			normalizeBranchName("feature/test-branch"),
			"feature/test-branch",
		);
	});

	test("treats HEAD as not being on a branch", () => {
		assert.strictEqual(normalizeBranchName("HEAD"), undefined);
	});

	test("treats blank branch names as missing", () => {
		assert.strictEqual(normalizeBranchName("   "), undefined);
	});
});

suite("inlay hints pressed mode toggle", () => {
	test("switches from off-unless-pressed to on-unless-pressed", () => {
		assert.strictEqual(
			getNextInlayHintsPressedMode("offUnlessPressed"),
			"onUnlessPressed",
		);
	});

	test("switches from on-unless-pressed to off-unless-pressed", () => {
		assert.strictEqual(
			getNextInlayHintsPressedMode("onUnlessPressed"),
			"offUnlessPressed",
		);
	});

	test("enters the toggle pair from other values", () => {
		assert.strictEqual(getNextInlayHintsPressedMode("on"), "offUnlessPressed");
	});
});

suite("remove empty lines", () => {
	test("removes blank and whitespace-only lines", () => {
		assert.strictEqual(
			removeEmptyLines("first\n\n \t\nsecond\n"),
			"first\nsecond\n",
		);
	});

	test("preserves non-empty lines", () => {
		assert.strictEqual(removeEmptyLines("first\nsecond"), "first\nsecond");
	});

	test("preserves CRLF line endings", () => {
		assert.strictEqual(
			removeEmptyLines("first\r\n\r\nsecond\r\n"),
			"first\r\nsecond\r\n",
		);
	});

	test("registers editor and clipboard command aliases", async () => {
		const extension = vscode.extensions.getExtension("zsiegel.zs-vsc-exts");
		assert.ok(extension);
		await extension.activate();

		const registeredCommands = await vscode.commands.getCommands(true);
		for (const commandId of [
			"extension.removeEmptyLines",
			"extension.stripEmptyLines",
			"extension.trimEmptyLines",
			"extension.removeEmptyLinesFromClipboard",
			"extension.stripEmptyLinesFromClipboard",
			"extension.trimEmptyLinesFromClipboard",
		]) {
			assert.ok(
				registeredCommands.includes(commandId),
				`${commandId} is registered`,
			);
		}
	});

	test("removes empty lines from clipboard content", async () => {
		const originalClipboardText = await vscode.env.clipboard.readText();

		try {
			await vscode.env.clipboard.writeText("first\n\n \t\nsecond\n");
			await vscode.commands.executeCommand(
				"extension.removeEmptyLinesFromClipboard",
			);

			assert.strictEqual(
				await vscode.env.clipboard.readText(),
				"first\nsecond\n",
			);
		} finally {
			await vscode.env.clipboard.writeText(originalClipboardText);
		}
	});
});

suite("paste as markdown block", () => {
	test("wraps clipboard content in four-backtick Markdown fencing", () => {
		assert.strictEqual(
			formatAsMarkdownBlock("first\n\n \t\nsecond\n"),
			"````md\nfirst\nsecond\n````",
		);
	});

	test("adds a newline before the closing fence when needed", () => {
		assert.strictEqual(
			formatAsMarkdownBlock("content"),
			"````md\ncontent\n````",
		);
	});

	test("registers the command", async () => {
		const extension = vscode.extensions.getExtension("zsiegel.zs-vsc-exts");
		assert.ok(extension);
		await extension.activate();

		const registeredCommands = await vscode.commands.getCommands(true);
		assert.ok(
			registeredCommands.includes("extension.pasteAsMarkdownBlock"),
			"extension.pasteAsMarkdownBlock is registered",
		);
	});

	test("pastes the Markdown block into the active selection", async () => {
		const extension = vscode.extensions.getExtension("zsiegel.zs-vsc-exts");
		assert.ok(extension);
		await extension.activate();

		const originalClipboardText = await vscode.env.clipboard.readText();
		const document = await vscode.workspace.openTextDocument({
			content: "before selected after",
		});
		const editor = await vscode.window.showTextDocument(document);
		editor.selection = new vscode.Selection(0, 7, 0, 15);

		try {
			await vscode.env.clipboard.writeText("first\n\nsecond");
			await vscode.commands.executeCommand("extension.pasteAsMarkdownBlock");

			assert.strictEqual(
				document.getText(),
				"before ````md\nfirst\nsecond\n```` after",
			);
		} finally {
			await vscode.env.clipboard.writeText(originalClipboardText);
		}
	});
});
