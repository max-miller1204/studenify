"use strict";

const isBrowserAction = (action) => typeof action === "string" && /^\/api\/subscriptions\/browser\?id=[0-9a-f-]{36}$/.test(action);

async function openWebSubscriptionBrowser(action, origin, { fetch: request = globalThis.fetch, openExternal, token = undefined, signal = undefined }) {
	if (!isBrowserAction(action)) throw new Error("Invalid sign-in action.");
	const response = await request(new URL(action, origin), {
		method: "POST", redirect: "manual", credentials: "omit",
		headers: { origin, "x-learnharness-subscriptions": "1", ...(token && { authorization: `Bearer ${token}` }) },
		signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
	});
	const target = response.headers.get("location");
	if (response.status !== 303 || !target) throw new Error("Sign-in action expired.");
	const parsed = new URL(target);
	if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("Invalid provider page.");
	await openExternal(target);
}
module.exports = { isBrowserAction, openWebSubscriptionBrowser };
