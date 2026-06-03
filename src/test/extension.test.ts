import * as assert from "node:assert";
import * as vscode from "vscode";

import {
	normalizeBranchName,
	selectRepositoryForWindow,
} from "../git-repository";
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
