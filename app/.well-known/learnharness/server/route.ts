import { serverInfo } from "@/src/server";

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(serverInfo(), { headers: { "Cache-Control": "no-store" } });
}
