import type { ChatListItem } from "@/src/core";
import { PROTOCOL_ROUTES } from "../src/client-protocol/index.ts";

export async function fetchChatList(request: typeof fetch): Promise<ChatListItem[]> {
	const res = await request(PROTOCOL_ROUTES.chats, { cache: "no-store" });
	if (!res.ok) throw new Error("Couldn't load the chat list.");
	return (await res.json()) as ChatListItem[];
}
