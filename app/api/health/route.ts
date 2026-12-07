import { authenticate, healthSnapshot } from "@/src/server";

export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
	return Response.json(healthSnapshot({ details: authenticate(request).ok }), { headers: { "Cache-Control": "no-store" } });
}
