import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';

interface FolderQuickPickItem extends vscode.QuickPickItem {
  folderPath: string;
  isBack?: boolean;
}

interface GitHead {
  name?: string;
}

interface GitRepository {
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

type WorkspaceSelectionSource =
  | 'active editor'
  | 'matching workspace folder'
  | 'first workspace folder'
  | 'first detected repository';

interface RepositorySelectionResult {
  repository?: GitRepository;
  workspaceSource: WorkspaceSelectionSource;
}

function parseGitignore(workspaceRoot: string): string[] {
  const gitignorePath = path.join(workspaceRoot, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    return [];
  }

  const content = fs.readFileSync(gitignorePath, 'utf-8');
  const patterns: string[] = [];

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    let pattern = trimmed.replace(/\/$/, '');
    if (pattern.startsWith('/')) {
      pattern = pattern.slice(1);
    }
    patterns.push(pattern);
  }

  return patterns;
}

function getGitignoredDirectories(workspaceRoot: string): string[] {
  const patterns = parseGitignore(workspaceRoot);
  const ignoredDirs: string[] = [];

  for (const pattern of patterns) {
    if (pattern.includes('*')) {
      continue;
    }
    const fullPath = path.join(workspaceRoot, pattern);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
      ignoredDirs.push(fullPath);
    }
  }

  return ignoredDirs;
}

function getSubfolders(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  return entries
    .filter(e => e.isDirectory())
    .map(e => path.join(dirPath, e.name));
}

async function getGitApi(): Promise<GitApi | undefined> {
  const gitExtension = vscode.extensions.getExtension<GitExtensionExports>('vscode.git');
  if (!gitExtension) {
    return undefined;
  }

  const exports = gitExtension.isActive ? gitExtension.exports : await gitExtension.activate();
  return exports?.getAPI(1);
}

type RepositoryContext =
  | {
      root: string;
      branchName?: string;
      repositorySource: 'git extension API';
      workspaceSource: WorkspaceSelectionSource;
    }
  | {
      root: string;
      branchName?: string;
      repositorySource: 'workspace';
      workspaceSource: Exclude<WorkspaceSelectionSource, 'first detected repository'>;
    };

export function normalizeBranchName(branchName: string | undefined): string | undefined {
  const normalized = branchName?.trim();
  if (!normalized || normalized === 'HEAD') {
    return undefined;
  }

  return normalized;
}

function isPathEqualOrNested(candidatePath: string, targetPath: string): boolean {
  return candidatePath === targetPath || candidatePath.startsWith(`${targetPath}${path.sep}`);
}

function getRepositoryForPath(filePath: string, repositories: GitRepository[]): GitRepository | undefined {
  return repositories.find(repo => isPathEqualOrNested(filePath, repo.rootUri.fsPath));
}

function getBestRepositoryForWorkspaceFolder(
  workspaceFolderPath: string,
  repositories: GitRepository[]
): GitRepository | undefined {
  const matchingRepositories = repositories.filter(repo => {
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
    (left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length
  )[0];
}

export function selectRepositoryForWindow(
  repositories: GitRepository[],
  activeFilePath: string | undefined,
  workspaceFolderPaths: string[]
): RepositorySelectionResult {
  if (activeFilePath) {
    const repository = getRepositoryForPath(activeFilePath, repositories);
    if (repository) {
      return {
        repository,
        workspaceSource: 'active editor',
      };
    }
  }

  if (workspaceFolderPaths.length) {
    const primaryWorkspaceFolder = workspaceFolderPaths[0];
    const repository = getBestRepositoryForWorkspaceFolder(primaryWorkspaceFolder, repositories);
    if (repository) {
      return {
        repository,
        workspaceSource:
          workspaceFolderPaths.length === 1
            ? 'matching workspace folder'
            : 'first workspace folder',
      };
    }
  }

  return {
    repository: repositories[0],
    workspaceSource: 'first detected repository',
  };
}

async function getRepositoryContextWithSource(): Promise<RepositoryContext | undefined> {
  const activeFilePath = vscode.window.activeTextEditor?.document.uri.fsPath;
  const workspaceFolderPaths =
    vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath) ?? [];
  const gitApi = await getGitApi();

  if (gitApi?.repositories.length) {
    const selectedRepository = selectRepositoryForWindow(
      gitApi.repositories,
      activeFilePath,
      workspaceFolderPaths
    );
    const repository = selectedRepository.repository;

    if (repository) {
      return {
        root: repository.rootUri.fsPath,
        branchName: normalizeBranchName(repository.state.HEAD?.name),
        repositorySource: 'git extension API',
        workspaceSource: selectedRepository.workspaceSource,
      };
    }
  }

  const workspaceFolder =
    activeFilePath
      ? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(activeFilePath))
      : vscode.workspace.workspaceFolders?.[0];

  if (!workspaceFolder) {
    return undefined;
  }

  return {
    root: workspaceFolder.uri.fsPath,
    repositorySource: 'workspace',
    workspaceSource: activeFilePath ? 'active editor' : 'first workspace folder',
  };
}

async function showFolderPicker(
  workspaceRoot: string,
  gitignoredRoots: string[],
  currentPath: string | null
): Promise<string | undefined> {
  const quickPick = vscode.window.createQuickPick<FolderQuickPickItem>();
  quickPick.placeholder = 'Select a gitignored folder (or navigate into subfolders)';

  const buildItems = (browsePath: string | null): FolderQuickPickItem[] => {
    const items: FolderQuickPickItem[] = [];

    if (browsePath === null) {
      for (const dir of gitignoredRoots) {
        const relativePath = path.relative(workspaceRoot, dir);
        items.push({
          label: `$(folder) ${relativePath}`,
          description: 'gitignored',
          folderPath: dir,
        });
      }
    } else {
      items.push({
        label: `$(check) Select this folder`,
        description: path.relative(workspaceRoot, browsePath),
        folderPath: browsePath,
      });
      
      items.push({
        label: '$(arrow-left) ..',
        description: 'Go back',
        folderPath: path.dirname(browsePath),
        isBack: true,
      });
      const subfolders = getSubfolders(browsePath);
      for (const sub of subfolders) {
        const name = path.basename(sub);
        items.push({
          label: `$(folder) ${name}`,
          folderPath: sub,
        });
      }
    }

    return items;
  };

  return new Promise<string | undefined>((resolve) => {
    let browsing: string | null = currentPath;

    const updateItems = () => {
      quickPick.items = buildItems(browsing);
    };

    updateItems();
    quickPick.show();

    quickPick.onDidAccept(() => {
      const selected = quickPick.selectedItems[0];
      if (!selected) {
        return;
      }

      if (selected.isBack) {
        const parent = path.dirname(browsing!);
        const isStillInGitignored = gitignoredRoots.some(
          root => parent.startsWith(root) || parent === root
        );
        browsing = isStillInGitignored ? parent : null;
        updateItems();
        return;
      }

      if (selected.label.startsWith('$(check)')) {
        quickPick.hide();
        resolve(selected.folderPath);
        return;
      }

      browsing = selected.folderPath;
      updateItems();
    });

    quickPick.onDidHide(() => {
      quickPick.dispose();
      resolve(undefined);
    });
  });
}

export function activate(context: vscode.ExtensionContext) {
  console.log('Extension "move-to-gitignored" is now active');

  const disposable = vscode.commands.registerCommand(
    'extension.moveToGitignored',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active file to move.');
        return;
      }

      const fileUri = editor.document.uri;

      if (fileUri.scheme !== 'file') {
        vscode.window.showErrorMessage('Current document is not a file on disk.');
        return;
      }

      const filePath = fileUri.fsPath;
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);

      if (!workspaceFolder) {
        vscode.window.showErrorMessage(
          'File is not inside a workspace folder. Open a folder/workspace first.'
        );
        return;
      }

      const workspaceRoot = workspaceFolder.uri.fsPath;
      const gitignoredDirs = getGitignoredDirectories(workspaceRoot);

      if (gitignoredDirs.length === 0) {
        vscode.window.showErrorMessage(
          'No gitignored directories found at the workspace root.'
        );
        return;
      }

      const selectedFolder = await showFolderPicker(workspaceRoot, gitignoredDirs, null);
      if (!selectedFolder) {
        return;
      }

      if (!fs.existsSync(selectedFolder)) {
        fs.mkdirSync(selectedFolder, { recursive: true });
      }

      const fileName = path.basename(filePath);
      const newPath = path.join(selectedFolder, fileName);

      if (fs.existsSync(newPath)) {
        vscode.window.showErrorMessage(
          `A file named "${fileName}" already exists in ${path.relative(workspaceRoot, selectedFolder)}.`
        );
        return;
      }

      try {
        await vscode.commands.executeCommand('workbench.action.closeActiveEditor');

        fs.renameSync(filePath, newPath);

        const newUri = vscode.Uri.file(newPath);
        const doc = await vscode.workspace.openTextDocument(newUri);
        await vscode.window.showTextDocument(doc);

        vscode.window.showInformationMessage(
          `Moved "${fileName}" to ${path.relative(workspaceRoot, selectedFolder)}.`
        );
      } catch (err: any) {
        vscode.window.showErrorMessage(`Failed to move file: ${err.message ?? String(err)}`);
      }
    }
  );

  context.subscriptions.push(disposable);

  const diffWithGraphiteParent = vscode.commands.registerCommand(
    'extension.diffWithGraphiteParent',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active file to diff.');
        return;
      }

      const fileUri = editor.document.uri;
      if (fileUri.scheme !== 'file') {
        vscode.window.showErrorMessage('Current document is not a file on disk.');
        return;
      }

      const filePath = fileUri.fsPath;
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);

      if (!workspaceFolder) {
        vscode.window.showErrorMessage('File is not inside a workspace folder.');
        return;
      }

      const workspaceRoot = workspaceFolder.uri.fsPath;
      const relativePath = path.relative(workspaceRoot, filePath);

      try {
        const baseRef = await new Promise<string>((resolve, reject) => {
          exec('gt trunk', { cwd: workspaceRoot }, (error, stdout, stderr) => {
            if (error) {
              exec('gt log --oneline -n 2', { cwd: workspaceRoot }, (error2, stdout2) => {
                if (error2) {
                  reject(new Error('Failed to get Graphite parent branch. Is Graphite installed?'));
                  return;
                }
                const lines = stdout2.trim().split('\n');
                if (lines.length >= 2) {
                  const match = lines[1].match(/^([a-f0-9]+)/);
                  if (match) {
                    resolve(match[1]);
                    return;
                  }
                }
                reject(new Error('Could not determine parent commit'));
              });
              return;
            }
            const trunk = stdout.trim();
            exec(`git merge-base HEAD ${trunk}`, { cwd: workspaceRoot }, (error2, stdout2) => {
              if (error2) {
                reject(new Error('Failed to find merge base'));
                return;
              }
              resolve(stdout2.trim());
            });
          });
        });

        const parentContent = await new Promise<string>((resolve, reject) => {
          exec(`git show ${baseRef}:${relativePath}`, { cwd: workspaceRoot }, (error, stdout) => {
            if (error) {
              resolve('');
              return;
            }
            resolve(stdout);
          });
        });

        const basename = path.basename(filePath);
        const tmpPath = path.join(require('os').tmpdir(), `__graphite_parent__${basename}`);
        fs.writeFileSync(tmpPath, parentContent);

        const leftUri = vscode.Uri.file(tmpPath);
        const rightUri = fileUri;

        await vscode.commands.executeCommand(
          'vscode.diff',
          leftUri,
          rightUri,
          `${basename} (parent) ↔ ${basename} (HEAD)`
        );
      } catch (err: any) {
        vscode.window.showErrorMessage(err.message ?? String(err));
      }
    }
  );

  context.subscriptions.push(diffWithGraphiteParent);

  const copyCurrentBranchName = vscode.commands.registerCommand(
    'extension.copyCurrentBranchName',
    async () => {
      const repositoryContext = await getRepositoryContextWithSource();
      if (!repositoryContext) {
        vscode.window.showErrorMessage('Open a Git repository or workspace folder to copy the current branch name.');
        return;
      }

      try {
        const usedBranchSource = repositoryContext.branchName ? 'git extension API' : 'git CLI';
        const branchName =
          repositoryContext.branchName ??
          await new Promise<string>((resolve, reject) => {
            exec(
              'git symbolic-ref --quiet --short HEAD',
              { cwd: repositoryContext.root },
              (error, stdout) => {
                if (error) {
                  reject(
                    new Error(
                      'The current Git checkout is detached. Switch to a branch to copy its name.'
                    )
                  );
                  return;
                }

                const name = normalizeBranchName(stdout);
                if (!name) {
                  reject(new Error('Failed to determine the current Git branch.'));
                  return;
                }

                resolve(name);
              }
            );
          });

        await vscode.env.clipboard.writeText(branchName);
        vscode.window.showInformationMessage(
          `Copied branch name: ${branchName} | repo source: ${repositoryContext.repositorySource} | selection source: ${repositoryContext.workspaceSource} | branch source: ${usedBranchSource}`
        );
      } catch (err: any) {
        vscode.window.showErrorMessage(err.message ?? String(err));
      }
    }
  );

  context.subscriptions.push(copyCurrentBranchName);
}

export function deactivate() {}
