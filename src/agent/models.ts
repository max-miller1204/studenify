import {
	clampThinkingLevel,
	createModels,
	getSupportedThinkingLevels,
	type Api,
	type CacheRetention,
	type Model,
	type Models,
	type MutableModels,
	type Provider,
	type StreamFunction,
} from "@earendil-works/pi-ai";
import { createHash } from "node:crypto";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { lazyApi, lazyStream } from "@earendil-works/pi-ai/api/lazy";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { type ModelRole } from "../../config.ts";
import { DEFAULT_THINKING_ORDER } from "../core/settings.ts";
import { modelUnavailableMessage } from "../core/model-unavailable.ts";
import { CLAUDE_CODE_PROVIDER } from "../core/contracts/claude-code.ts";
import packageMetadata from "../../package.json" with { type: "json" };
import { chatGPTModel } from "./chatgpt-bridge.ts";
import { chatGPTStream } from "./chatgpt-stream.ts";
import type { SubscriptionDispatchLifecycle as ChatGPTDispatchLifecycle } from "./subscription-request-cycle.ts";
import { createClaudeCodeProvider } from "./claude-code/provider.ts";
import { streamClaudeCode } from "./claude-code/stream.ts";
import { nativeSubscriptionId, nativeSubscriptionModel } from "./subscription-bridge.ts";
import { nativeSubscriptionStream } from "./subscription-stream.ts";

export const APP_IDENTITY = Object.freeze({
	userAgent: Object.freeze({ custom: `learnharness/${packageMetadata.version}` }),
	attribution: Object.freeze({ name: packageMetadata.name, url: packageMetadata.homepage }),
});

export interface PiEngine {
	model: Model<Api>;
	streamFn: StreamFunction;
	level?: ThinkingLevel;
}

export type { ThinkingLevel };

const CATALOG_KEY = Symbol.for("lh.model-catalog-overlay");
const catalogGlobal = globalThis as typeof globalThis & { [CATALOG_KEY]?: ReadonlyMap<string, readonly Model<Api>[]> };

export function setModelCatalogOverlay(models: ReadonlyMap<string, readonly Model<Api>[]>): void {
	catalogGlobal[CATALOG_KEY] = models;
}

function withCatalogOverlay(provider: Provider): Provider {
	return {
		...provider,
		getModels: () => {
			const extra = catalogGlobal[CATALOG_KEY]?.get(provider.id);
			return extra?.length ? [...provider.getModels(), ...extra] : provider.getModels();
		},
		getAllModels: () => {
			const base = provider.getAllModels?.() ?? provider.getModels();
			const extra = catalogGlobal[CATALOG_KEY]?.get(provider.id);
			return extra?.length ? [...base, ...extra] : base;
		},
	};
}

let collection: ReturnType<typeof createModels> | undefined;
interface ProviderSource {
	sync(models: MutableModels): void;
	isCustom(id: string): boolean;
}
let providerSource: ProviderSource | undefined;

export function configureProviderSource(source: ProviderSource): void {
	if (collection && providerSource) {
		for (const provider of collection.getProviders()) {
			if (providerSource.isCustom(provider.id)) collection.deleteProvider(provider.id);
		}
	}
	providerSource = source;
}

export function piModels() {
	if (!collection) {
		collection = createModels({ identity: APP_IDENTITY });
		for (const provider of builtinProviders()) {
			collection.setProvider(withCatalogOverlay(provider.id === "amazon-bedrock"
				? { ...provider, ...lazyApi(() => import("@earendil-works/pi-ai/api/bedrock-converse-stream")) }
				: provider));
		}
		collection.setProvider(createClaudeCodeProvider(streamClaudeCode));
	}
	providerSource?.sync(collection);
	return collection;
}

export function openRouterApiKey(): string | undefined {
	return process.env.OPENROUTER_API_KEY || undefined;
}

export interface ResolvedModelSpec {
	provider: string;
	id: string;
	thinkingLevel?: ThinkingLevel;
}

function defaultThinkingLevel(model: Model<Api>): ThinkingLevel {
	const supported = getSupportedThinkingLevels(model);
	for (const level of DEFAULT_THINKING_ORDER) {
		if (supported.includes(level)) return level;
	}
	return supported[0] ?? "off";
}

export class ModelUnavailableError extends Error {
	constructor(readonly provider: string, readonly id: string) {
		super(modelUnavailableMessage(provider, id));
		this.name = "ModelUnavailableError";
	}
}

export function catalogModelGone(provider: string, id: string): boolean {
	if (provider === "chatgpt" || provider === CLAUDE_CODE_PROVIDER || nativeSubscriptionId(provider) || providerSource?.isCustom(provider)) return false;
	const models = piModels();
	return models.getProviders().some((p) => p.id === provider) && !models.getModel(provider, id);
}

export function piEngineForSpec(spec: ResolvedModelSpec, background: boolean | (() => boolean) = true, lifecycle?: ChatGPTDispatchLifecycle, cacheRetention?: () => CacheRetention | undefined): PiEngine {
	const models: Models = piModels();
	const nativeId = nativeSubscriptionId(spec.provider);
	const registeredModel = spec.provider === "chatgpt" ? chatGPTModel(spec.id) : nativeId ? nativeSubscriptionModel(spec.provider, spec.id) : models.getModel(spec.provider, spec.id);
	const custom = providerSource?.isCustom(spec.provider) ?? false;
	const permitImages = (value: Model<Api>): Model<Api> => ({ ...value, input: ["text", "image"] });
	const model = custom && registeredModel ? permitImages(registeredModel) : registeredModel;
	if (!model) {
		throw new ModelUnavailableError(spec.provider, spec.id);
	}
	const thinkingPreference = spec.thinkingLevel;
	const level = thinkingPreference
		? clampThinkingLevel(model, thinkingPreference)
		: defaultThinkingLevel(model);
	return {
		model,
		level,
		streamFn: (requestModel, context, options) => {
			const retention = cacheRetention?.();
			const requestOptions = {
				...options,
				...(retention !== undefined ? { cacheRetention: retention } : {}),
				reasoning: level === "off" ? undefined : level,
			};
			if (custom) {
				const current = piModels();
				const currentModel = current.getModel(spec.provider, spec.id);
				if (!currentModel) return lazyStream(requestModel, async () => { throw new Error("The selected custom model is unavailable."); });
				const currentLevel = thinkingPreference
					? clampThinkingLevel(currentModel, thinkingPreference)
					: defaultThinkingLevel(currentModel);
				return current.streamSimple(permitImages(currentModel), context, { ...requestOptions, reasoning: currentLevel === "off" ? undefined : currentLevel });
			}
			const purpose = typeof background === "function" ? background : () => background;
			const stream = spec.provider === "chatgpt" ? chatGPTStream(purpose, lifecycle) : nativeId ? nativeSubscriptionStream(models.getProvider(nativeId)!, purpose, lifecycle) : models.streamSimple.bind(models);
			if (requestModel.provider === "anthropic" && requestModel.api === "anthropic-messages" && typeof requestOptions.sessionId === "string") {
				const sessionId = requestOptions.sessionId;
				return lazyStream(requestModel, async () => {
					const resolved = await models.getAuth(requestModel, { apiKey: requestOptions.apiKey, env: requestOptions.env, signal: requestOptions.signal });
					const apiKey = requestOptions.apiKey ?? resolved?.auth.apiKey;
					const headers = mergeHeaders(resolved?.auth.headers, requestOptions.headers);
					const credential = credentialHeaders(headers);
					return stream(requestModel, context, {
						...requestOptions,
						apiKey,
						headers,
						transformHeaders: (sent: Record<string, string | null>) => ({ ...withoutCredentialHeaders(sent), ...credential }),
						sessionId: anthropicThreadSession(sessionId, apiKey, credential),
					});
				}, undefined, requestOptions.signal);
			}
			return stream(requestModel, context, requestOptions);
		},
	};
}

export function anthropicThreadSession(sessionId: string, apiKey: string | undefined, headers: Record<string, string | null> = {}): string {
	const credential = JSON.stringify([apiKey ?? null, Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]).sort()]);
	return `${sessionId}:key-${createHash("sha256").update(credential).digest("hex").slice(0, 16)}`;
}

const CREDENTIAL_HEADERS = new Set(["authorization", "x-api-key", "cf-aig-authorization"]);

function credentialHeaders(headers: Record<string, string | null> | undefined): Record<string, string | null> {
	return Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => CREDENTIAL_HEADERS.has(name.toLowerCase())));
}

function withoutCredentialHeaders(headers: Record<string, string | null>): Record<string, string | null> {
	return Object.fromEntries(Object.entries(headers).filter(([name]) => !CREDENTIAL_HEADERS.has(name.toLowerCase())));
}

function mergeHeaders(base: Record<string, string | null> | undefined, override: Record<string, string | null> | undefined): Record<string, string | null> | undefined {
	if (!base && !override) return undefined;
	const merged: Record<string, string | null> = { ...base };
	for (const [name, value] of Object.entries(override ?? {})) {
		for (const existing of Object.keys(merged)) if (existing.toLowerCase() === name.toLowerCase()) delete merged[existing];
		merged[name] = value;
	}
	return merged;
}

export function piEngineFor(role: ModelRole): PiEngine {
	throw new Error(
		`no configured model for role "${role}" — set your model slots (settings → models)`,
	);
}
