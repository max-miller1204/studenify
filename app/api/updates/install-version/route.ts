import { selfUpdater } from "@/src/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
	let version: unknown;
	try {
		version = ((await request.json()) as { version?: unknown } | null)?.version;
	} catch { }
	if (typeof version !== "string" || version.length > 64) return Response.json({ error: "Send the exact version to install." }, { status: 400, headers: NO_STORE });
	const updater = selfUpdater();
	const { refused } = updater.startInstallVersion(version);
	if (refused) return Response.json({ error: refused }, { status: 409, headers: NO_STORE });
	return Response.json(updater.state(), { status: 202, headers: NO_STORE });
}
