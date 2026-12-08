import { selfUpdater } from "@/src/server";

export const dynamic = "force-dynamic";

export function POST(): Response {
	const updater = selfUpdater();
	updater.dismissNotice();
	return Response.json(updater.state(), { headers: { "Cache-Control": "no-store" } });
}
