import type { CallUsage, EmissionStats, ExtractionRunUsage } from "./contracts.ts";
import { sumSteps, isSubscriptionModel, subscriptionLabels, type CallPricer } from "./prices.ts";

export interface StageCost {
	subscriptionRuns?: number;
	subscriptionProviders?: string[];
	dollars: number;
	unpricedRuns: number;
	pricedRuns?: number;
	runs: number;
	tokens: CallUsage;
}

export interface RecentRun {
	subscriptionRuns?: number;
	subscriptionProviders?: string[];
	startedAt: number;
	at: string;
	durationMs: number;
	kind: "extraction";
	title: string;
	dollars: number | null;
	unpriced: boolean;
	tokens: CallUsage;
	merged?: EmissionStats;
}

export interface GraphCostSummary {
	subscriptionRuns?: number;
	subscriptionProviders?: string[];
	totalDollars: number;
	unpricedRuns: number;
	stages: {
		extraction: StageCost;
		audit: StageCost;
	};
	runs: RecentRun[];
}

export interface CostSummaryInput {
	chats: { title: string; extractions: ExtractionRunUsage[] }[];
	sources: { filePath: string; extractions: ExtractionRunUsage[] }[];
	recentCap?: number;
}

const ZERO_TOKENS: CallUsage = {
	inputTokens: undefined,
	outputTokens: undefined,
	cacheReadTokens: undefined,
	cacheWriteTokens: undefined,
	reasoningTokens: undefined,
};

const emptyStage = (): StageCost => ({ dollars: 0, unpricedRuns: 0, pricedRuns: 0, runs: 0, tokens: { ...ZERO_TOKENS } });

interface PartCost {
	subscription: boolean;
	calls: number;
	dollars: number;
	priced: boolean;
	unknown: boolean;
}

function partCost(model: string, steps: readonly CallUsage[], price: CallPricer): PartCost {
	const part: PartCost = { subscription: isSubscriptionModel(model), calls: steps.length, dollars: 0, priced: false, unknown: false };
	if (part.subscription) return part;
	for (const step of steps) {
		const c = price(step, model);
		if (c === null) part.unknown = true;
		else {
			part.dollars += c;
			part.priced = true;
		}
	}
	return part;
}

function mergeTokens(into: CallUsage, steps: readonly CallUsage[]): void {
	const summed = sumSteps(steps);
	into.cacheWrite1hTokens = sumSteps([into, summed]).cacheWrite1hTokens;
	into.inputTokens = (into.inputTokens ?? 0) + (summed.inputTokens ?? 0);
	into.outputTokens = (into.outputTokens ?? 0) + (summed.outputTokens ?? 0);
	into.cacheReadTokens = (into.cacheReadTokens ?? 0) + (summed.cacheReadTokens ?? 0);
	into.cacheWriteTokens = (into.cacheWriteTokens ?? 0) + (summed.cacheWriteTokens ?? 0);
	into.reasoningTokens = (into.reasoningTokens ?? 0) + (summed.reasoningTokens ?? 0);
}

export function graphCostSummary(input: CostSummaryInput, price: CallPricer): GraphCostSummary {
	const extraction = emptyStage();
	const audit = emptyStage();
	const runs: RecentRun[] = [];

	const foldExtractionRun = (run: ExtractionRunUsage, title: string) => {
		const stages = run.stages ?? { extractor: { model: "unknown", steps: [] }, auditor: { model: "unknown", steps: [] } };
		const image = stages.imageReader;
		const extractionParts = [partCost(stages.extractor.model, stages.extractor.steps, price), ...(image ? [partCost(image.model, image.steps, price)] : [])];
		const auditPart = partCost(stages.auditor.model, stages.auditor.steps, price);
		const parts = [...extractionParts, auditPart];
		const noCalls = parts.every((part) => part.calls === 0);
		const unknownOf = (part: PartCost) => !part.subscription && (part.unknown || (noCalls && part.calls === 0));

		extraction.runs++;
		mergeTokens(extraction.tokens, stages.extractor.steps);
		if (image) mergeTokens(extraction.tokens, image.steps);
		const subscriptionModels = [stages.extractor.model, ...(image ? [image.model] : [])].filter(isSubscriptionModel);
		if (subscriptionModels.length > 0) {
			extraction.subscriptionRuns = (extraction.subscriptionRuns ?? 0) + 1;
			extraction.subscriptionProviders = [...new Set([...(extraction.subscriptionProviders ?? []), ...subscriptionLabels(subscriptionModels)])];
		}
		if (extractionParts.some(unknownOf)) extraction.unpricedRuns++;
		if (extractionParts.some((part) => part.priced)) extraction.pricedRuns = (extraction.pricedRuns ?? 0) + 1;
		for (const part of extractionParts) extraction.dollars += part.dollars;

		audit.runs++;
		mergeTokens(audit.tokens, stages.auditor.steps);
		if (auditPart.subscription) {
			audit.subscriptionRuns = (audit.subscriptionRuns ?? 0) + 1;
			audit.subscriptionProviders = [...new Set([...(audit.subscriptionProviders ?? []), ...subscriptionLabels([stages.auditor.model])])];
		}
		if (unknownOf(auditPart)) audit.unpricedRuns++;
		if (auditPart.priced) audit.pricedRuns = (audit.pricedRuns ?? 0) + 1;
		audit.dollars += auditPart.dollars;

		const runPriced = parts.some((part) => part.priced);
		const subscriptionRuns = [stages.extractor, stages.auditor, ...(image ? [image] : [])].filter((stage) => isSubscriptionModel(stage.model)).length;
		const allSteps = [...stages.extractor.steps, ...stages.auditor.steps, ...(image?.steps ?? [])];
		runs.push({
			...(subscriptionRuns ? { subscriptionRuns, subscriptionProviders: subscriptionLabels([stages.extractor.model, stages.auditor.model, ...(image ? [image.model] : [])]) } : {}),
			startedAt: run.startedAt,
			at: run.at,
			durationMs: run.durationMs,
			kind: "extraction",
			title,
			dollars: runPriced ? parts.reduce((sum, part) => sum + part.dollars, 0) : null,
			unpriced: parts.some(unknownOf),
			tokens: sumSteps(allSteps),
			...(run.stats ? { merged: run.stats } : {}),
		});
	};

	for (const chat of input.chats) {
		for (const run of chat.extractions) foldExtractionRun(run, chat.title);
	}
	for (const source of input.sources) {
		for (const run of source.extractions) foldExtractionRun(run, source.filePath);
	}

	runs.sort((a, b) => b.startedAt - a.startedAt);
	const capped = runs.slice(0, input.recentCap ?? 10);

	const unpricedRuns = runs.filter((r) => r.unpriced).length;
	const subscriptionRuns = (extraction.subscriptionRuns ?? 0) + (audit.subscriptionRuns ?? 0);
	return {
		...(subscriptionRuns ? { subscriptionRuns, subscriptionProviders: [...new Set([...(extraction.subscriptionProviders ?? []), ...(audit.subscriptionProviders ?? [])])] } : {}),
		totalDollars: extraction.dollars + audit.dollars,
		unpricedRuns,
		stages: { extraction, audit },
		runs: capped,
	};
}
