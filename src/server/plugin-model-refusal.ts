import { catalogModelGone } from "../agent/models.ts";
import { connectionRefusal } from "./connection-refusal.ts";

export async function pluginKeyMissing(provider: string, id: string): Promise<object | null> {
	if (catalogModelGone(provider, id)) return null;
	return connectionRefusal(provider, []);
}

export async function pluginKnowsProvider(provider: string): Promise<boolean> {
	return (await import("./model-catalog.ts")).hostProviderIds().has(provider);
}
