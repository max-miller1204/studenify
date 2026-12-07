export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		if (process.env.NEXT_PHASE !== "phase-production-build") {
			const { holdDataLock } = await import("./src/server/data-lock.ts");
			await holdDataLock();
			const { sweepAttachments } = await import("./src/store/attachments.ts");
			const sweep = () => {
				try { sweepAttachments(); }
				catch (error) { console.warn("[attachments] Sweep will retry:", error); }
			};
			sweep();
			setInterval(sweep, 15 * 60_000).unref();
		}
		const { initializeModelCatalog } = await import("./src/server/remote-model-catalog.ts");
		initializeModelCatalog();
		const { initializePlugins } = await import("./src/server/plugins.ts");
		try { await initializePlugins(); }
		catch (error) { console.error("[plugins] Initialization failed; plugin management will report the error:", error); }
		if (process.env.NEXT_PHASE !== "phase-production-build") {
			const { selfUpdater } = await import("./src/server/self-update.ts");
			selfUpdater().start();
			const { printStartupPairingLink } = await import("./src/server/startup-pairing.ts");
			printStartupPairingLink();
		}
	}
}
