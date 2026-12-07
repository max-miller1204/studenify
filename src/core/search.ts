export interface SearchHit {
	title: string;
	url: string;
	snippet: string;
}

export const SEARCH_ENGINES = [
	{ id: "tavily", label: "Tavily", envVar: "TAVILY_API_KEY" },
	{ id: "brave", label: "Brave", envVar: "BRAVE_API_KEY" },
	{ id: "exa", label: "Exa", envVar: "EXA_API_KEY" },
	{ id: "firecrawl", label: "Firecrawl", envVar: "FIRECRAWL_API_KEY" },
	{ id: "ollama", label: "Ollama", envVar: "OLLAMA_API_KEY" },
] as const;

export const SUBSCRIPTION_SEARCH_ENGINES = [
	{ id: "chatgpt", label: "ChatGPT subscription" },
	{ id: "claude-code", label: "Claude Code" },
	{ id: "xai-subscription", label: "Grok subscription" },
	{ id: "github-copilot-subscription", label: "GitHub Copilot subscription" },
] as const;

export type KeyedSearchEngineId = (typeof SEARCH_ENGINES)[number]["id"];
export type SubscriptionSearchEngineId = (typeof SUBSCRIPTION_SEARCH_ENGINES)[number]["id"];
export type SearchEngineId = KeyedSearchEngineId | SubscriptionSearchEngineId;

export function isSubscriptionSearchEngineId(value: unknown): value is SubscriptionSearchEngineId {
	return SUBSCRIPTION_SEARCH_ENGINES.some(({ id }) => id === value);
}

export function isSearchEngineId(value: unknown): value is SearchEngineId {
	return SEARCH_ENGINES.some((engine) => engine.id === value) || isSubscriptionSearchEngineId(value);
}

export interface SearchSettings {
	engine?: SearchEngineId;
	accountSelection?: string;
}

export function isSearchAccountSelection(value: unknown): value is string {
	return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export interface SearchProvider {
	id: SearchEngineId;
	search(query: string, count: number, signal?: AbortSignal): Promise<SearchHit[]>;
}

export interface SearchStatus {
	available: boolean;
	engine: SearchEngineId | null;
	reason: string;
}

export interface SubscriptionSearchOption {
	id: SubscriptionSearchEngineId;
	available: boolean;
	reason: string;
	account?: { label: string; selection: string };
}

export interface SearchPickerStatus extends SearchStatus {
	subscriptions: SubscriptionSearchOption[];
}
