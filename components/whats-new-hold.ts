import { useSyncExternalStore } from "react";

let held = false;
const listeners = new Set<() => void>();

export function holdWhatsNew(hold: boolean) {
	if (held === hold) return;
	held = hold;
	for (const listener of [...listeners]) listener();
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => { listeners.delete(listener); };
};

export function useWhatsNewHeld(): boolean {
	return useSyncExternalStore(subscribe, () => held, () => false);
}
