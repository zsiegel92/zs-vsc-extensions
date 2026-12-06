import { setTimeout } from "node:timers/promises";
import * as vscode from "vscode";

const resizeRight = "workbench.action.terminal.resizePaneRight";
const resizeLeft = "workbench.action.terminal.resizePaneLeft";
const focusNext = "workbench.action.terminal.focusNextPane";
const resizeStep = 4;

function columns(terminal: vscode.Terminal): number | undefined {
	// The terminal object exposes this getter at runtime, outside the stable typings.
	return (
		terminal as vscode.Terminal & { dimensions?: vscode.TerminalDimensions }
	).dimensions?.columns;
}

async function growDirection(terminal: vscode.Terminal, confirmGrowth = false) {
	for (const [probe, opposite] of [
		[resizeRight, resizeLeft],
		[resizeLeft, resizeRight],
	]) {
		const before = columns(terminal);
		if (before === undefined || vscode.window.activeTerminal !== terminal) {
			return;
		}

		await vscode.commands.executeCommand(probe);
		await setTimeout(150);
		const after = columns(terminal);
		if (after === undefined || vscode.window.activeTerminal !== terminal) {
			return;
		}
		if (after > before) {
			return probe;
		}
		if (after < before && !confirmGrowth) {
			return opposite;
		}
	}
}

async function resize(
	terminal: vscode.Terminal,
	command: string,
	steps: number,
) {
	if (steps > 0 && vscode.window.activeTerminal === terminal) {
		// Dispatch the whole series in the workbench so it can paint the final layout.
		await vscode.commands.executeCommand("runCommands", {
			commands: Array.from({ length: steps }, () => command),
		});
	}
}

async function focus(terminal: vscode.Terminal) {
	if (vscode.window.activeTerminal !== terminal) {
		terminal.show();
		for (let attempt = 0; attempt < 10; attempt++) {
			await setTimeout(10);
			if (vscode.window.activeTerminal === terminal) {
				break;
			}
		}
	}
}

async function readPaneCycle(original: vscode.Terminal) {
	const panes = [original];
	for (let i = 0; i < vscode.window.terminals.length; i++) {
		const previous = vscode.window.activeTerminal;
		await vscode.commands.executeCommand(focusNext);
		// The workbench can finish the command before the extension host
		// receives the active-terminal update.
		for (
			let attempt = 0;
			attempt < 15 && vscode.window.activeTerminal === previous;
			attempt++
		) {
			await setTimeout(10);
		}
		const next = vscode.window.activeTerminal;
		if (!next || panes.includes(next)) {
			break;
		}
		panes.push(next);
	}
	return panes;
}

function samePaneCycle(cycle: vscode.Terminal[], ordered: vscode.Terminal[]) {
	const offset = ordered.indexOf(cycle[0]);
	return (
		offset >= 0 &&
		cycle.length === ordered.length &&
		cycle.every(
			(pane, index) => pane === ordered[(offset + index) % ordered.length],
		)
	);
}

function orderPanes(panes: vscode.Terminal[], last: vscode.Terminal) {
	const boundary = panes.indexOf(last) + 1;
	return [...panes.slice(boundary), ...panes.slice(0, boundary)];
}

async function resolvePaneOrder(
	panes: vscode.Terminal[],
	knownOrder: vscode.Terminal[] | undefined,
) {
	if (knownOrder && samePaneCycle(panes, knownOrder)) {
		return knownOrder;
	}
	for (const pane of panes) {
		await focus(pane);
		if ((await growDirection(pane)) === resizeLeft) {
			return orderPanes(panes, pane);
		}
	}
}

async function widenAll(original: vscode.Terminal, ordered: vscode.Terminal[]) {
	const target = ordered.indexOf(original);
	// Push space in from each edge so an intermediate pane passes along
	// the width it has collected before it shrinks to its minimum.
	for (let index = 0; index < target; index++) {
		await focus(ordered[index]);
		await resize(ordered[index], resizeLeft, 128);
	}
	for (let index = ordered.length - 2; index >= target; index--) {
		await focus(ordered[index]);
		await resize(ordered[index], resizeRight, 128);
	}
}

async function equalize(ordered: vscode.Terminal[]) {
	const widths = ordered.map(columns);
	if (widths.some((width) => width === undefined)) {
		return;
	}
	const total = widths.reduce<number>((sum, width) => sum + (width ?? 0), 0);
	const target = total / ordered.length;
	let excess = 0;
	const transfers = widths.slice(0, -1).map((width) => {
		excess += (width ?? 0) - target;
		return Math.round(excess / resizeStep);
	});

	// Move surplus toward each end in order so intermediate panes
	// receive width before they need to give it to the next pane.
	for (const [index, steps] of transfers.entries()) {
		if (steps > 0) {
			await focus(ordered[index]);
			await resize(ordered[index], resizeLeft, steps);
		}
	}
	for (let index = transfers.length - 1; index >= 0; index--) {
		if (transfers[index] < 0) {
			await focus(ordered[index]);
			await resize(ordered[index], resizeRight, -transfers[index]);
		}
	}
}

export function registerToggleTerminalPanelZoomCommand(): vscode.Disposable {
	let running = false;
	let knownOrder: vscode.Terminal[] | undefined;
	async function run(togglePanel: boolean, splitAction?: "widen" | "equalize") {
		if (running) {
			return;
		}
		running = true;
		try {
			const terminal = vscode.window.activeTerminal;
			if (togglePanel) {
				await vscode.commands.executeCommand(
					"workbench.action.toggleMaximizedPanel",
				);
			}
			if (!terminal || !splitAction) {
				return;
			}
			try {
				const panes = await readPaneCycle(terminal);
				if (panes.length < 2) {
					return;
				}
				if (splitAction === "widen" && panes.length === 2) {
					await focus(terminal);
					const direction = await growDirection(terminal, true);
					if (direction) {
						await resize(terminal, direction, 128);
					}
					return;
				}

				knownOrder = await resolvePaneOrder(panes, knownOrder);
				if (knownOrder) {
					if (splitAction === "widen") {
						await widenAll(terminal, knownOrder);
					} else {
						await equalize(knownOrder);
					}
				}
			} finally {
				if (vscode.window.terminals.includes(terminal)) {
					await focus(terminal);
				}
			}
		} finally {
			running = false;
		}
	}

	return vscode.Disposable.from(
		vscode.commands.registerCommand(
			"extension.toggleTerminalPanelZoom",
			(options?: { widenSplit?: boolean; equalizeSplits?: boolean }) =>
				run(
					true,
					options?.widenSplit
						? "widen"
						: options?.equalizeSplits
							? "equalize"
							: undefined,
				),
		),
		vscode.commands.registerCommand("extension.widenTerminalPane", () =>
			run(false, "widen"),
		),
		vscode.commands.registerCommand("extension.equalizeTerminalPanes", () =>
			run(false, "equalize"),
		),
	);
}
