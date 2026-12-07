"use client";
import { createContext, useContext } from "react";

export const SettingsDialogContext = createContext<{ open: (section?: string, row?: string) => void }>({ open: () => {} });

export function useSettingsDialog() {
	return useContext(SettingsDialogContext);
}
