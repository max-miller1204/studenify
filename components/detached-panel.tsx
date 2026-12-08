"use client";

import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";

export function openDetachedPanel(host: HTMLElement, content: ReactNode): () => void {
	const root = createRoot(host);
	root.render(content);
	return () => root.unmount();
}
