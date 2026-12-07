import { calculateCost, type Api, type Model, type Usage } from "@earendil-works/pi-ai";
import { piModels } from "./models.ts";
import { CUSTOM_PROVIDER } from "../core/auth-keys.ts";
import { CLAUDE_CODE_PROVIDER } from "../core/contracts/claude-code.ts";
import type { CallUsage } from "../core/contracts.ts";
import { piUsageToStep, type UsageStepLike } from "../core/contracts/jobs.ts";
import { isSubscriptionModel } from "../core/prices.ts";

export type PricedModel = { cost: Model<Api>["cost"]; free?: boolean };

export type DispatchedModel = {
	provider: string;
	id: string;
	cost?: Model<Api>["cost"];
	free?: boolean;
};

const dispatchedModels = new WeakMap<Usage, DispatchedModel>();

export function recordDispatchedModel(usage: Usage, model: DispatchedModel): void {
	dispatchedModels.set(usage, model);
}

export function dispatchedModelOf(usage: Usage): DispatchedModel | undefined {
	return dispatchedModels.get(usage);
}

export function isUnpricedModelId(id: string): boolean {
	const colon = id.indexOf(":");
	return colon < 0 || isSubscriptionModel(id) || [CLAUDE_CODE_PROVIDER, CUSTOM_PROVIDER.id].includes(id.slice(0, colon));
}

export function liveCatalogModel(id: string): PricedModel | undefined {
	if (isUnpricedModelId(id)) return undefined;
	const colon = id.indexOf(":");
	return piModels().getModel(id.slice(0, colon), id.slice(colon + 1));
}

export function hasNonZeroRate(cost: Model<Api>["cost"]): boolean {
	return [cost, ...(cost.tiers ?? [])].some(
		(rate) => rate.input > 0 || rate.output > 0 || rate.cacheRead > 0 || rate.cacheWrite > 0,
	);
}

export function isKnownFreeModelId(id: string): boolean {
	return /(?:^|[:/-])free(?:$|[:/-])/i.test(id);
}

const NAMED_FREE_MODEL = /^(?:opencode:|google:gemma-|nvidia:|mistral:labs-)/;

export function isPositivelyFreeModel(model: { provider: string; id: string; cost?: Model<Api>["cost"]; free?: boolean }): boolean {
	if (model.free === true || isKnownFreeModelId(model.id)) return true;
	return model.cost !== undefined && !hasNonZeroRate(model.cost) && NAMED_FREE_MODEL.test(`${model.provider}:${model.id}`);
}

export function hasRecordableCost(model: DispatchedModel): boolean {
	if (isUnpricedModelId(`${model.provider}:${model.id}`) || !model.cost) return false;
	return hasNonZeroRate(model.cost) || isPositivelyFreeModel(model);
}

function dispatchedCost(call: Partial<CallUsage>, model: DispatchedModel): number | null {
	if (!hasRecordableCost(model)) return null;
	const cost = model.free === true || isKnownFreeModelId(model.id)
		? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
		: model.cost!;
	return computeCallCost(call, { cost });
}

export function computeCallCost(call: Partial<CallUsage>, model: PricedModel | undefined): number | null {
	if (!model || call.inputTokens === undefined || call.outputTokens === undefined) return null;
	const input = call.inputTokens;
	const output = call.outputTokens;
	const cacheRead = call.cacheReadTokens ?? 0;
	const cacheWrite = call.cacheWriteTokens ?? 0;
	const cacheWrite1h = call.cacheWrite1hTokens ?? 0;
	if ([input, output, cacheRead, cacheWrite, cacheWrite1h].some((v) => !Number.isFinite(v) || v < 0) || cacheWrite1h > cacheWrite) return null;
	if (cacheWrite > 0 && call.cacheWrite1hTokens === undefined &&
		[model.cost, ...(model.cost.tiers ?? [])].some((rate) => rate.cacheWrite !== 2 * rate.input)) return null;
	const usage: Usage = {
		input, output, cacheRead, cacheWrite, cacheWrite1h,
		totalTokens: input + output + cacheRead + cacheWrite,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	};
	const total = calculateCost({ cost: model.cost } as Model<Api>, usage).total;
	return Number.isFinite(total) && total >= 0 ? total : null;
}

export function providerCost(usage: Usage, model: DispatchedModel): number | null {
	const total = usage.cost?.total;
	return !isUnpricedModelId(`${model.provider}:${model.id}`) && usage.cost?.totalFromProvider === true &&
		typeof total === "number" && Number.isFinite(total) && total >= 0 ? total : null;
}

export function captureCallUsage(usage: Usage, model: DispatchedModel): CallUsage {
	const call: CallUsage = {
		inputTokens: usage.input,
		outputTokens: usage.output,
		cacheReadTokens: usage.cacheRead,
		cacheWriteTokens: usage.cacheWrite,
		cacheWrite1hTokens: usage.cacheWrite1h ?? 0,
		reasoningTokens: usage.reasoning ?? 0,
	};
	const costUsd = providerCost(usage, model) ?? dispatchedCost(call, model);
	return costUsd !== null ? { ...call, costUsd } : call;
}

export function captureJobUsageStep(usage: Usage, model: DispatchedModel): UsageStepLike {
	const step = piUsageToStep(usage);
	const costUsd = providerCost(usage, model);
	return priceJobUsageStep(costUsd === null ? step : { ...step, costUsd }, model);
}

export function priceJobUsageStep(step: UsageStepLike, model: DispatchedModel): UsageStepLike {
	if (step.costUsd !== undefined) return step;
	const costUsd = dispatchedCost({
		inputTokens: step.inputTokens,
		outputTokens: step.outputTokens,
		cacheReadTokens: step.inputTokenDetails?.cacheReadTokens,
		cacheWriteTokens: step.inputTokenDetails?.cacheWriteTokens,
		cacheWrite1hTokens: step.inputTokenDetails?.cacheWrite1hTokens,
		reasoningTokens: step.outputTokenDetails?.reasoningTokens,
	}, model);
	return costUsd !== null ? { ...step, costUsd } : step;
}
