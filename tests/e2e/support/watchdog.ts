import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const APP_GONE = "app-gone";
const USAGE = "usage: node tests/e2e/support/watchdog.ts <pid of a detached app>; write app-gone to stdin once the app has exited, or close stdin to kill the app's tree";

export function killTree(pid: number, signal: NodeJS.Signals) {
	if (process.platform === "win32") spawnSync("taskkill", ["/T", "/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true });
	else process.kill(-pid, signal);
}

export function startWatchdog(appPid: number) {
	const watchdog = spawn(process.execPath, [fileURLToPath(import.meta.url), String(appPid)], { detached: true, stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
	watchdog.stdin!.on("error", () => {});
	watchdog.unref();
	return { appGone: () => new Promise<void>((resolve) => watchdog.stdin!.end(APP_GONE, () => resolve())) };
}

function watch(appPid: number) {
	let said = "";
	process.stdin.setEncoding("utf8");
	process.stdin.on("data", (chunk: string) => { said += chunk; });
	process.stdin.on("error", () => {});
	process.stdin.on("close", () => {
		if (said !== APP_GONE) try { killTree(appPid, "SIGKILL"); } catch { }
		process.exit(0);
	});
}

if (import.meta.main) {
	const appPid = Number(process.argv[2]);
	if (process.argv.length !== 3 || !Number.isSafeInteger(appPid) || appPid <= 1) {
		console.error(USAGE);
		process.exit(2);
	}
	watch(appPid);
}
