// Ported from T3 Code (github.com/pingdotgg/t3code). MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
import { isIP } from "node:net";
import { PATHS } from "../../config.ts";
import { verifyToken, type ClientInfo, type DeviceType, type SessionRecord } from "../../selfhost/src/auth-store.ts";

export const authDataDir = (): string => PATHS.data;

export function sessionCookieName(env: Record<string, string | undefined> = process.env): string {
	const port = env.PORT && /^\d+$/.test(env.PORT) ? env.PORT : "3000";
	return `lh_session_${port}`;
}

export const CREDENTIAL_HEADERS = { "Cache-Control": "no-store", Pragma: "no-cache" } as const;

type HeaderSource = { headers: Headers; url?: string; method?: string };

export const isApiPath = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/");

export function reachesApi(pathname: string): boolean {
	let path = pathname;
	for (let round = 0; round < 3; round++) {
		let normal: string;
		try { normal = new URL(path.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/\?/g, "%3F").replace(/#/g, "%23"), "http://x").pathname.replace(/\/{2,}/g, "/").toLowerCase(); } catch { return true; }
		if (isApiPath(normal)) return true;
		let decoded: string;
		try { decoded = decodeURIComponent(path); } catch { return true; }
		if (decoded === path) return false;
		path = decoded;
	}
	return true;
}

function readCookie(headers: Headers, name: string): string | undefined {
	const raw = headers.get("cookie");
	if (!raw) return undefined;
	for (const part of raw.split(";")) {
		const eq = part.indexOf("=");
		if (eq < 0) continue;
		if (part.slice(0, eq).trim() === name) {
			const value = part.slice(eq + 1).trim();
			return value || undefined;
		}
	}
	return undefined;
}

function topLevelNavigation(headers: Headers, method: string | undefined, pathname: string | null | undefined): boolean {
	if (pathname === null || (pathname !== undefined && reachesApi(pathname))) return false;
	if (method !== undefined && !["GET", "HEAD"].includes(method.toUpperCase())) return false;
	if (headers.get("origin") !== null || headers.get("sec-fetch-mode") !== "navigate") return false;
	const dest = headers.get("sec-fetch-dest");
	return dest === null || dest === "document";
}

function sameHost(value: string, headers: Headers): boolean {
	const host = headers.get("host");
	if (!host) return false;
	try {
		return new URL(value).host.toLowerCase() === host.toLowerCase();
	} catch {
		return false;
	}
}

export type CookieRefusalReason = "cross-site" | "needs-referer";

export function cookieRefusalReason(headers: Headers, method?: string, pathname?: string | null): CookieRefusalReason | null {
	const site = headers.get("sec-fetch-site");
	if (site === "same-origin") return null;
	if (site === "same-site" || site === "cross-site") return topLevelNavigation(headers, method, pathname) ? null : "cross-site";
	const origin = headers.get("origin");
	if (origin !== null) return sameHost(origin, headers) ? null : "cross-site";
	if (site === "none" || pathname === undefined) return null;
	if (pathname !== null && !reachesApi(pathname)) return null;
	const referer = headers.get("referer");
	if (referer === null) return "needs-referer";
	return sameHost(referer, headers) ? null : "cross-site";
}

export const cookieOriginAllowed = (headers: Headers, method?: string, pathname?: string | null): boolean =>
	cookieRefusalReason(headers, method, pathname) === null;

export type Credential = { token: string; via: "cookie" | "bearer" };

export const presentedCookie = (headers: Headers): string | undefined => readCookie(headers, sessionCookieName());

function requestPath(request: HeaderSource): string | null | undefined {
	if (request.url === undefined) return undefined;
	try { return new URL(request.url).pathname; } catch { return null; }
}

export const cookieRuleAllows = (request: HeaderSource): boolean =>
	cookieOriginAllowed(request.headers, request.method, requestPath(request));

export const cookieRefusal = (request: HeaderSource): string =>
	cookieRefusalReason(request.headers, request.method, requestPath(request)) === "needs-referer" ? REFERER_REQUIRED : CROSS_SITE_REFUSED;

export function readCredential(request: HeaderSource): Credential | "refused" | undefined {
	const cookie = readCookie(request.headers, sessionCookieName());
	if (cookie && cookieRuleAllows(request)) return { token: cookie, via: "cookie" };
	const authorization = request.headers.get("authorization");
	const bearer = authorization?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
	if (bearer) return { token: bearer, via: "bearer" };
	return cookie ? "refused" : undefined;
}

export type AuthResult =
	| { ok: true; session: SessionRecord; via: Credential["via"]; token: string }
	| { ok: false; status: 401 | 403; error: string };

export const SIGN_IN_REQUIRED = "Sign in required: pair this device with a pairing link (run `lh pair` on the server machine).";

export const CROSS_SITE_REFUSED = "Cross-site requests to LearnHarness are not allowed.";
export const REFERER_REQUIRED = "This request needs a Referer from this server; open it from the app.";


export function authenticate(request: HeaderSource, dataDir: string = authDataDir()): AuthResult {
	const credential = readCredential(request);
	if (credential === "refused") return { ok: false, status: 403, error: cookieRefusal(request) };
	if (!credential) return { ok: false, status: 401, error: SIGN_IN_REQUIRED };
	const session = verifyToken(dataDir, credential.token);
	if (!session) return { ok: false, status: 401, error: SIGN_IN_REQUIRED };
	return { ok: true, session, via: credential.via, token: credential.token };
}

export function authRefusal(request: HeaderSource): Response | undefined {
	const result = authenticate(request);
	if (result.ok) return undefined;
	return Response.json({ error: result.error }, { status: result.status, headers: CREDENTIAL_HEADERS });
}

function isHttps(request: HeaderSource): boolean {
	if (request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https") return true;
	try { return request.url ? new URL(request.url).protocol === "https:" : false; } catch { return false; }
}

export const COOKIE_LIFETIME_MS = 400 * 24 * 60 * 60_000;

export function sessionCookie(request: HeaderSource, token: string, now = Date.now()): string {
	return [
		`${sessionCookieName()}=${token}`,
		"Path=/",
		`Expires=${new Date(now + COOKIE_LIFETIME_MS).toUTCString()}`,
		"HttpOnly",
		"SameSite=Lax",
		...(isHttps(request) ? ["Secure"] : []),
	].join("; ");
}

export function inferDeviceType(userAgent: string | undefined): DeviceType {
	if (!userAgent) return "unknown";
	const ua = userAgent.toLowerCase();
	if (/bot|crawler|spider|slurp|curl|wget/.test(ua)) return "bot";
	if (/ipad|tablet/.test(ua)) return "tablet";
	if (/iphone|android.+mobile|mobile/.test(ua)) return "mobile";
	return "desktop";
}

export function inferBrowser(userAgent: string | undefined): string | undefined {
	if (!userAgent) return undefined;
	const ua = userAgent.toLowerCase();
	if (/edg(?:e|a|ios)?\//.test(ua)) return "Edge";
	if (/opr\/|opios\//.test(ua)) return "Opera";
	if (/firefox\/|fxios\//.test(ua)) return "Firefox";
	if (/electron\//.test(ua)) return "Electron";
	if (/chrome\//.test(ua) || /crios\//.test(ua)) return "Chrome";
	if (/safari\//.test(ua) && !/chrome\//.test(ua)) return "Safari";
	return undefined;
}

export function inferOs(userAgent: string | undefined): string | undefined {
	if (!userAgent) return undefined;
	const ua = userAgent.toLowerCase();
	if (/iphone|ipad|ipod/.test(ua)) return "iOS";
	if (/android/.test(ua)) return "Android";
	if (/mac os x|macintosh/.test(ua)) return "macOS";
	if (/windows nt/.test(ua)) return "Windows";
	if (/linux/.test(ua)) return "Linux";
	return undefined;
}

const DEVICE_TYPES = new Set<DeviceType>(["desktop", "mobile", "tablet", "bot", "unknown"]);
const clean = (value: string | null | undefined, max = 120) => {
	const trimmed = value?.trim();
	return trimmed ? trimmed.slice(0, max) : undefined;
};

export function clientIp(headers: Headers): string {
	const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim().replace(/^::ffff:/i, "");
	return forwarded && isIP(forwarded) !== 0 ? forwarded : "127.0.0.1";
}

export function clientInfo(
	request: HeaderSource,
	presented: { label?: string | null; deviceType?: string | null; os?: string | null } = {},
): ClientInfo {
	const userAgent = clean(request.headers.get("user-agent"), 400);
	const label = clean(presented.label, 80);
	const os = clean(presented.os, 40) ?? inferOs(userAgent);
	const browser = inferBrowser(userAgent);
	const deviceType = presented.deviceType && DEVICE_TYPES.has(presented.deviceType as DeviceType)
		? presented.deviceType as DeviceType
		: inferDeviceType(userAgent);
	return {
		...(label ? { label } : {}),
		deviceType,
		...(os ? { os } : {}),
		...(browser ? { browser } : {}),
		ip: clientIp(request.headers),
		...(userAgent ? { userAgent } : {}),
	};
}
