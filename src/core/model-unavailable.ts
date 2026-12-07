import { AUTH_PROVIDER_KEYS, CUSTOM_PROVIDER } from "./auth-keys.ts";
import { CLAUDE_CODE_PROVIDER } from "./contracts/claude-code.ts";
import { NATIVE_SUBSCRIPTIONS } from "./contracts/subscriptions.ts";

export const MODEL_UNAVAILABLE = "model_unavailable";

export const PROVIDERS_SECTION_LABEL = "Providers";

export function providerLabel(provider: string): string {
	if (provider === "chatgpt") return "ChatGPT";
	if (provider === CLAUDE_CODE_PROVIDER) return "Claude Code";
	if (provider === CUSTOM_PROVIDER.id) return CUSTOM_PROVIDER.label;
	return AUTH_PROVIDER_KEYS.find((p) => p.id === provider)?.label
		?? NATIVE_SUBSCRIPTIONS.find((p) => p.logicalId === provider)?.label
		?? provider;
}

export function modelUnavailableMessage(provider: string, id: string): string {
	return `The model ${id} from ${providerLabel(provider)} isn't available right now. It may be retired, or its provider isn't connected or can't be reached. Check ${PROVIDERS_SECTION_LABEL} in Settings, or pick another model.`;
}
