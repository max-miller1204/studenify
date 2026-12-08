import { readSettingsRecord } from "@/src/server";

export function previewThemeName(): string {
	const settings = readSettingsRecord();
	return settings.theme ?? "Default";
}
