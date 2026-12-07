import { randomUuid } from "./random-uuid.ts";

export function newMessageId(): string {
	return `msg_${Date.now().toString(36)}_${randomUuid().slice(0, 8)}`;
}
