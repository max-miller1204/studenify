"use client";
import "@/components/sidebar";
import { createContext, useContext } from "react";
import { PanelLeftOpenIcon } from "lucide-react";
import { Hint } from "@/components/ui/hint";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const SidebarContext = createContext<{ open: boolean; toggle: () => void }>({
	open: false,
	toggle: () => {},
});

export function useSidebar() {
	return useContext(SidebarContext);
}

export function SidebarToggle() {
	const { open, toggle } = useSidebar();
	return (
		<span
			className={cn(
				"sidebar-motion lh-no-drag lh-closed-toggle relative flex h-9 shrink-0 overflow-hidden duration-200",
				"w-0 -mr-3 sidebar-closed:w-9 sidebar-closed:mr-0",
			)}
		>
			<Hint label="Open sidebar" action="toggle-sidebar">
			<Button
				variant="ghost"
				size="icon"
				aria-label="Open sidebar"
				aria-hidden={open}
				tabIndex={open ? -1 : 0}
				onClick={toggle}
				className="sidebar-motion duration-200 pointer-events-none opacity-0 sidebar-closed:pointer-events-auto sidebar-closed:opacity-100"
			>
				<PanelLeftOpenIcon className="size-4" />
			</Button>
			</Hint>
		</span>
	);
}
