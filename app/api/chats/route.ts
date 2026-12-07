import { compactionInFlight, createChat, isTurnRunning, listChats, stores, titleFromPrompt, initialChatSettings, initialGraphContext } from "@/src/server";
import type { ChatListItem } from "@/src/core";
import type { ChatListResponse, CreateChatResponse } from "@/src/server";

export async function GET() {
	const chats: ChatListItem[] = listChats().map((c) => ({
		...c,
		busy: isTurnRunning(c.id),
		compacting: compactionInFlight(c.id),
	}));
	return Response.json({ chats } satisfies ChatListResponse);
}

export async function POST(req: Request) {
	const body = (await req.json().catch(() => ({}))) as { title?: unknown; kind?: unknown; graphContext?: unknown };
	const title = typeof body.title === "string" ? body.title : "";
	const kind = body.kind === "practice" ? ("practice" as const) : undefined;
	const chat = createChat(titleFromPrompt(title || "Untitled session"), kind);
	const settings = initialChatSettings();
	if (settings) stores.chatStore.saveSettings(chat.id, settings);
	const graphContext = initialGraphContext(body.graphContext);
	if (graphContext) stores.chatStore.saveMessages(chat.id, [graphContext]);
	return Response.json({ id: chat.id, title: chat.title } satisfies CreateChatResponse);
}
