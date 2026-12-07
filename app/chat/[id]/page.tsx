import { notFound } from "next/navigation";
import { Chat } from "@/components/chat";
import { SessionGate } from "@/components/session-gate";
import { slotsConfigured } from "@/src/core";
import { compactionInFlight, getChat, isTurnRunning, readSettingsRecord, turnFailure, unavailableAttachmentIds } from "@/src/server";

export const dynamic = "force-dynamic";

export default async function ChatPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ prompt?: string }>;
}) {
	const [{ id }, { prompt }] = await Promise.all([params, searchParams]);
	const chat = getChat(id);
	if (!chat) notFound();
	const record = readSettingsRecord();
	return (
		<SessionGate key={chat.id} chatId={chat.id}>
			<Chat
				chatId={chat.id}
				title={chat.title}
				kind={chat.kind ?? "teach"}
				initialMessages={chat.messages}
				initialUnavailableAttachments={unavailableAttachmentIds(chat.messages)}
				initialError={turnFailure(chat.id)}
				initialConfigured={slotsConfigured(record?.models)}
				initialPrompt={prompt}
				initiallyInFlight={isTurnRunning(chat.id)}
				initiallyCompacting={compactionInFlight(chat.id)}
			/>
		</SessionGate>
	);
}
