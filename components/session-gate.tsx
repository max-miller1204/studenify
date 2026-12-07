"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isSessionDeleted, SESSIONS_DELETED_EVENT } from "@/components/session-deletion";

export function SessionGate({ chatId, children }: { chatId: string; children: ReactNode }) {
	const router = useRouter();
	const [deleted, setDeleted] = useState(() => isSessionDeleted(chatId));
	useEffect(() => {
		const update = () => setDeleted(isSessionDeleted(chatId));
		window.addEventListener(SESSIONS_DELETED_EVENT, update);
		update();
		return () => window.removeEventListener(SESSIONS_DELETED_EVENT, update);
	}, [chatId]);
	useEffect(() => {
		if (deleted) router.refresh();
	}, [deleted, router]);
	return deleted ? null : children;
}
