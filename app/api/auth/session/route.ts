import { sessionState } from "@/src/server";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => sessionState(request);
