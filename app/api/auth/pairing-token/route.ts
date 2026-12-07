import { createPairingToken } from "@/src/server";

export const dynamic = "force-dynamic";

export const POST = (request: Request) => createPairingToken(request);
