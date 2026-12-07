import { runningWork } from "@/src/server";

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json({ items: runningWork() }, { headers: { "Cache-Control": "no-store" } });
}
