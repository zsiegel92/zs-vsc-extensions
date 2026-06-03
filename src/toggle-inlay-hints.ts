import * as vscode from "vscode";

const INLAY_HINTS_CONFIGURATION_SECTION = "editor.inlayHints";
const INLAY_HINTS_ENABLED_SETTING = "enabled";

export type InlayHintsPressedMode = "offUnlessPressed" | "onUnlessPressed";

export function getNextInlayHintsPressedMode(
	currentValue: string | undefined,
): InlayHintsPressedMode {
	return currentValue === "offUnlessPressed"
		? "onUnlessPressed"
		: "offUnlessPressed";
}

export function registerToggleInlayHintsCommand(): vscode.Disposable {
	return vscode.commands.registerCommand(
		"extension.toggleInlayHintsPressedMode",
		async () => {
			const configuration = vscode.workspace.getConfiguration(
				INLAY_HINTS_CONFIGURATION_SECTION,
			);
			const currentValue = configuration.get<string>(
				INLAY_HINTS_ENABLED_SETTING,
			);
			const nextValue = getNextInlayHintsPressedMode(currentValue);

			await configuration.update(
				INLAY_HINTS_ENABLED_SETTING,
				nextValue,
				vscode.ConfigurationTarget.Global,
			);

			vscode.window.showInformationMessage(
				`Inlay hints: editor.inlayHints.enabled = "${nextValue}"`,
			);
		},
	);
}
