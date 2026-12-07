import { PATH_INPUT_BOOT_SCRIPT } from "@/components/path-input-boot";
import type { Metadata } from "next";
import { JetBrains_Mono, Source_Sans_3 } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import "katex/dist/katex.min.css";
import "./globals.css";
import { AppShell, SidebarProvider } from "@/components/sidebar";
import { ActivityProvider } from "@/components/activity-dock";
import { ServerEventsProvider } from "@/components/server-events";
import { AppearanceProvider } from "@/components/settings/appearance";
import { PluginsProvider } from "@/components/plugins";
import { SIDEBAR_BOOT_SCRIPT } from "@/components/sidebar-boot";
import { PairScreen } from "@/components/pair-screen";
import { authenticate, readThemeBoot } from "@/src/server";

const ui = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });
const prose = Source_Sans_3({ subsets: ["latin"], variable: "--font-sans3" });

export const metadata: Metadata = {
	title: "Learning Harness",
	description: "A teacher agent with a memory — sessions, quizzes, and a knowledge graph of what you know.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
	await connection();
	const { appearance, theme, vars } = readThemeBoot();
	const signedIn = authenticate({ headers: (await headers()) as Headers }).ok;
	if (!signedIn) {
		return (
			<html lang="en" className={`${theme.mode} ${ui.variable} ${prose.variable}`} style={vars as React.CSSProperties} suppressHydrationWarning>
				<body className="min-h-dvh antialiased"><PairScreen /></body>
			</html>
		);
	}
	return (
		<html
			lang="en"
			className={`${theme.mode} ${ui.variable} ${prose.variable}`}
			style={vars as React.CSSProperties}
			suppressHydrationWarning
		>
			<head>
				<script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT_SCRIPT }} />
				<script dangerouslySetInnerHTML={{ __html: PATH_INPUT_BOOT_SCRIPT }} />
			</head>
			<body className="min-h-dvh antialiased">
			<ServerEventsProvider>
				<PluginsProvider>
					<AppearanceProvider initialAppearance={appearance} initialTheme={theme}>
						<SidebarProvider>
							<ActivityProvider>
								<AppShell>{children}</AppShell>
							</ActivityProvider>
						</SidebarProvider>
					</AppearanceProvider>
				</PluginsProvider>
			</ServerEventsProvider>
		</body>
		</html>
	);
}
