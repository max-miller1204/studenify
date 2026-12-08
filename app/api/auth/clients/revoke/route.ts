import { revokeClient } from "@/src/server";

export const dynamic = "force-dynamic";

export const POST = (request: Request) => revokeClient(request);
