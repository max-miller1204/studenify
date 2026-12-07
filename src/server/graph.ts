import * as fs from "node:fs";
import { LEDGER_FILES, POSITIONS_FILE } from "../../config.ts";
import type { GraphSnapshot } from "../core/contracts.ts";
import type { GraphCostSummary } from "../core/cost-summary.ts";
import { graphCostSummary } from "../core/cost-summary.ts";
import { getGraph, graphSnapshot } from "../core/graph.ts";
import { birthSessionPartition } from "../core/session-clusters.ts";
import {
	deleteNodeTraces,
	type NodeDeletionStats,
} from "../core/graph-deletion.ts";
import { extractionStatuses } from "../agent/subagents/extraction.ts";
import { stores } from "./stores.ts";
import { chainsForSelection, chainsFromVisibleSources } from "../core/chains.ts";
import type { GraphContextPick } from "../client-protocol/index.ts";
import { callCost } from "./pricing.ts";
import { catalogHasModel } from "./model-catalog.ts";
import type { ModelRole } from "../../config.ts";
import { FACTORY_SETTINGS } from "../core/settings.ts";
import { resolveRoleSpec } from "../core/settings-resolution.ts";
import { estimateImport, type ImportEstimate, type ImportEstimateInput } from "../../lib/notes-import-estimate.ts";

export function graphView(): GraphSnapshot {
	const organization = stores.sourceOrganizationStore.read();
	const names = Object.fromEntries(Object.entries(organization.placements).flatMap(([id, p]) => p.name === undefined ? [] : [[id, p.name]]));
	return graphSnapshot(stores, names);
}

export function practicePropositions(): GraphContextPick[] {
	const { nodes, chains } = getGraph(stores.graphStore);
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const hidden = new Set(stores.chatStore.listChats().filter((source) => source.kind === "practice").map((source) => source.id));
	const visible = chainsFromVisibleSources(chainsForSelection(nodes, chains), byId, hidden);
	const ids = new Set(visible.flatMap((chain) => [...chain.premises, chain.conclusion]));
	return nodes.filter((node) => ids.has(node.id)).map(({ id, name, statement }) => ({ id, name, statement }));
}

export function graphCosts(): GraphCostSummary {
	const chats = stores.chatStore
		.listChats()
		.flatMap((summary) => {
			const record = stores.chatStore.getChat(summary.id);
			return record?.extractions?.length
				? [{ title: record.title ?? summary.id, extractions: record.extractions }]
				: [];
		});
	const sources = stores.graphStore
		.readSources()
		.filter((s) => s.extractions?.length)
		.map((s) => ({ filePath: s.filePath, extractions: s.extractions! }));
	return graphCostSummary({ chats, sources }, callCost);
}

export function graphRevision(): number {
	let revision = 0;
	for (const file of [
		LEDGER_FILES.nodes,
		LEDGER_FILES.chains,
		LEDGER_FILES.sessions,
		LEDGER_FILES.coverage,
		POSITIONS_FILE,
	]) {
		try {
			revision = Math.max(revision, fs.statSync(file).mtimeMs);
		} catch {
		}
	}
	return revision;
}

export type NodeDeleteOutcome =
	| { ok: false; status: 404; code: "not_found"; error: string }
	| { ok: false; status: 409; code: "extraction_running"; error: string }
	| { ok: true; stats: NodeDeletionStats; graphRevision: number };

export function deleteGraphNode(nodeId: string): NodeDeleteOutcome {
	if (extractionStatuses().length > 0) {
		return {
			ok: false,
			status: 409,
			code: "extraction_running",
			error: "An extraction is running — try again when it finishes",
		};
	}
	const stats = deleteNodeTraces(stores.graphStore, nodeId);
	if (stats === null) {
		return { ok: false, status: 404, code: "not_found", error: "No such node" };
	}
	return { ok: true, stats, graphRevision: graphRevision() };
}


export function importEstimate(input: ImportEstimateInput): ImportEstimate {
	const settings = stores.settingsStore.readSettings();
	const modelId = (role: ModelRole) => {
		const spec = resolveRoleSpec(role, settings);
		return spec ? `${spec.provider}:${spec.id}` : undefined;
	};
	return estimateImport(
		input,
		{ extractor: modelId("extractor"), auditor: modelId("auditor"), imageReader: modelId("imageReader") },
		callCost,
		FACTORY_SETTINGS.graph.extractionChunkTokens,
		(id) => catalogHasModel(id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)),
	);
}
