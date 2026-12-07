import { issueSession } from "../../selfhost/src/auth-store.ts";

export function smokeToken(dataDir) {
	return issueSession(dataDir, { method: "cli", client: { label: "smoke", deviceType: "bot" } }).token;
}

let target;
export function signFetch(origin, token) {
	target = { origin, token };
	if (globalThis.fetch.__smokeSigned) return;
	const original = globalThis.fetch;
	const signed = (input, init = {}) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		if (!target || !url.startsWith(target.origin)) return original(input, init);
		const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
		if (!headers.has("authorization")) headers.set("authorization", `Bearer ${target.token}`);
		return original(input, { ...init, headers });
	};
	signed.__smokeSigned = true;
	globalThis.fetch = signed;
}
