import type { ChatSettings } from "../core/contracts/chat.ts";
import { chainsForSelection, formatChainLine } from "../core/chains.ts";
import { newGraphContextMessage, type GraphContextPick } from "../core/native-messages.ts";
import { readSettings } from "../store/settings.ts";
import { stores } from "./stores.ts";

export function initialChatSettings(): ChatSettings | undefined {
	const strong = readSettings()?.models?.strong;
	if (strong?.model) {
		return {
			model: { provider: strong.model.provider, id: strong.model.id },
			thinkingLevel: strong.thinkingLevel,
		};
	}
}

export function initialGraphContext(graphContext: unknown) {
	const rawPicks = (graphContext as { propositions?: unknown } | undefined)?.propositions;
	const picks: GraphContextPick[] = Array.isArray(rawPicks)
		? rawPicks
				.filter(
						(p): p is GraphContextPick =>
							typeof p === "object" &&
							p !== null &&
							typeof (p as GraphContextPick).id === "string" &&
							typeof (p as GraphContextPick).name === "string" &&
							typeof (p as GraphContextPick).statement === "string",
					)
					.slice(0, 64)
			: [];
	if (picks.length > 0) {
		const byId = new Map(stores.graphStore.readNodes().map((n) => [n.id, n]));
		const pickedNodes = picks.map((p) => byId.get(p.id)).filter((n) => n !== undefined);
		const chainLines = chainsForSelection(pickedNodes, stores.graphStore.readChains()).map((c) =>
			formatChainLine(c, Object.fromEntries(byId)),
		);
		return newGraphContextMessage(picks, chainLines);
	}
}
