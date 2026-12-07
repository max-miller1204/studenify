import { whatsNew } from "@/src/server";

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(whatsNew(process.env.LH_VERSION ?? ""), { headers: { "Cache-Control": "no-store" } });
}
