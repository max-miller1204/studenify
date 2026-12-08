import { listClients } from "@/src/server";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => listClients(request);
