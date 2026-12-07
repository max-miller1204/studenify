import { selfUpdater } from "@/src/server";

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(selfUpdater().state(), { headers: { "Cache-Control": "no-store" } });
}
