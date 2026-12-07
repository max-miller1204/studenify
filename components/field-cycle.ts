"use client";

import { useEffect } from "react";
import { useOptionalInteractionLayers, type InteractionLayersController } from "./interaction-layers";
import { isInteractionScopeEligible } from "./plugin-input-focus";

export function useFieldCycle(
	fields: () => readonly HTMLElement[],
	eligible: (el: HTMLElement, controller: InteractionLayersController | null) => boolean = isInteractionScopeEligible,
) {
	const controller = useOptionalInteractionLayers();
	useEffect(() => {
		const onCycle = () => {
			const list = fields().filter((el) => eligible(el, controller));
			if (list.length === 0) return;
			const active = document.activeElement;
			let idx = active ? list.indexOf(active as HTMLElement) : -1;
			if (idx < 0 && active) idx = list.findLastIndex((el) => el.contains(active));
			if (idx < 0) {
				list[0]!.focus();
				return;
			}
			list[(idx + 1) % list.length]!.focus();
		};
		window.addEventListener("lh:kbd-cycle-fields", onCycle);
		return () => window.removeEventListener("lh:kbd-cycle-fields", onCycle);
	}, [fields, eligible, controller]);
}
