import { NextResponse, type NextRequest } from "next/server";
import { authDataDir, authenticate, CREDENTIAL_HEADERS, isApiPath, reachesApi, readCredential, sessionCookie } from "./src/server/auth.ts";
import { NEVER_EXPIRES, touchLastSeen } from "./selfhost/src/auth-store.ts";
import { SERVER_INFO_PATH } from "./src/client-protocol/index.ts";
import { protocolRefusal } from "./src/server/server-info.ts";

export const PUBLIC_PATHS = new Set(["/pair", "/api/health", "/api/auth/session", "/api/auth/browser-session", "/oauth/token", SERVER_INFO_PATH]);

export { isApiPath };

/** The login gate (T3 Code's model, no localhost bypass). Signed-out page
 * requests are rewritten to the pairing screen, because LearnHarness pages
 * render data on the server; signed-out API requests get 401. A request
 * naming another client protocol version gets 426 first. The streamed
 * document and attachment routes check for themselves, avoiding Next's silently
 * truncated Proxy body clone. */
export function proxy(request: NextRequest) {
	const { pathname } = request.nextUrl;
	if (pathname === SERVER_INFO_PATH) return NextResponse.next();
	const incompatible = protocolRefusal(request);
	if (incompatible) return incompatible;
	if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();
	const result = authenticate(request);
	if (result.ok) {
		let seen = false;
		try { seen = touchLastSeen(authDataDir(), result.session.id); } catch { }
		const response = NextResponse.next();
		if (seen && result.via === "cookie" && result.session.expiresAt === NEVER_EXPIRES) {
			response.headers.append("Set-Cookie", sessionCookie(request, result.token));
			response.headers.set("Cache-Control", CREDENTIAL_HEADERS["Cache-Control"]);
		}
		return response;
	}
	const credential = readCredential(request);
	if (reachesApi(pathname) || (credential && credential !== "refused" && credential.via === "bearer")) {
		return NextResponse.json({ error: result.error }, { status: result.status, headers: CREDENTIAL_HEADERS });
	}
	const pair = request.nextUrl.clone();
	const port = pair.port || (pair.protocol === "https:" ? "443" : "");
	pair.protocol = "http:";
	pair.port = port;
	pair.pathname = "/pair";
	pair.search = "";
	return NextResponse.rewrite(pair);
}

export const config = {
	matcher: ["/((?!_next/|favicon\\.ico$|fonts/|siwc/|worklets/|plugin-loader\\.js$|api/plugins/[^/]+/documents/markdown/?$|api/attachments/upload/?$).*)"],
};
