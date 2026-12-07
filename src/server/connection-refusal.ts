import { isSubscriptionProvider, connectionUnreachable } from "../agent/subscription-connections.ts";
import { providerKeyMissing, subscriptionUnreachable, type ConnectionRefusal, type ModelSlotName } from "../core/settings.ts";
import { providerKeyPresent } from "./keys.ts";
import { refreshConnectionCatalog } from "./model-catalog.ts";

export async function connectionRefusal(provider: string, slots: ModelSlotName[]): Promise<ConnectionRefusal | null> {
	if (isSubscriptionProvider(provider)) {
		await refreshConnectionCatalog(provider);
		if (connectionUnreachable(provider)) return subscriptionUnreachable(provider);
	}
	return providerKeyPresent(provider) ? null : providerKeyMissing(provider, slots);
}
