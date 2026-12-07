import { selfUpdater } from "@/src/server";

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
	const updater = selfUpdater();
	await updater.download();
	return Response.json(updater.state(), { headers: { "Cache-Control": "no-store" } });
}
