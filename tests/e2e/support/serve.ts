import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { issueSession } from "../../../selfhost/src/auth-store.ts";
import { startFakeModel } from "./fake-model.ts";
import { instanceDir, LAUNCH_ID_ENV, publishLaunch, stateFile, unpublishLaunch, type InstanceState } from "./instance.ts";

const port = process.argv[2];
if (!port || !/^\d+$/.test(port)) {
	console.error("usage: node tests/e2e/support/serve.ts <port>");
	process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const windows = process.platform === "win32";
const mode = process.env.LH_E2E_SERVER === "standalone" ? "standalone" : "dev";
const scenario = path.resolve(root, process.env.LH_E2E_SCENARIO ?? "tests/e2e/support/scenarios/teach.json");
const launchId = process.env[LAUNCH_ID_ENV];
if (launchId && !/^[0-9a-f-]{36}$/.test(launchId)) {
	console.error(`serve: ${LAUNCH_ID_ENV} is not a launch id`);
	process.exit(2);
}
const dir = instanceDir(port);
const home = path.join(dir, "home");
const dataDir = path.join(dir, "data");
const authFile = path.join(dir, "auth.json");
const modelLog = path.join(dir, "model-requests.jsonl");
const appUrl = `http://127.0.0.1:${port}`;

fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(home, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(authFile, "{}\n", { mode: 0o600 });
const fixture = path.join(home, "zz-e2e-fixture.txt");
const fixtureNoNewline = path.join(home, "zz-e2e-fixture-nonl.txt");
fs.writeFileSync(fixture, "E2E-FIXTURE-SKY: Rayleigh scattering makes short (blue) wavelengths scatter most.\nzz-e2e second line.\n");
fs.writeFileSync(fixtureNoNewline, "E2E-FIXTURE-NONL: this file has no final newline.\nzz-e2e last line, nothing after it.");

const fixtureImage = path.join(home, "zz-e2e-image.png");
fs.writeFileSync(fixtureImage, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

const fake = await startFakeModel({ scenario, log: modelLog, vars: { FIXTURE: fixture, FIXTURE_NONL: fixtureNoNewline } });

let server: [string, ...string[]];
if (mode === "standalone") {
	const entry = path.join(root, ".next/standalone/server.js");
	if (!fs.existsSync(entry)) {
		console.error(`serve: no production build at ${entry}. Run \`npm run build && node scripts/build-server.mjs\` first.`);
		process.exit(1);
	}
	server = [process.execPath, entry];
} else {
	for (const script of ["plugins:build-core", "plugins:build-authoring"]) {
		const built = windows
			? spawnSync(`npm run --silent ${script}`, { cwd: root, stdio: "inherit", shell: true })
			: spawnSync("npm", ["run", "--silent", script], { cwd: root, stdio: "inherit" });
		if (built.status !== 0) process.exit(built.status ?? 1);
	}
	server = [process.execPath, path.join(root, "node_modules/next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", port];
}

function checkoutEnvKeys(dirs: string[]): string[] {
	const { loadEnvConfig, resetEnv } = createRequire(path.join(root, "node_modules/next/package.json"))("@next/env") as {
		loadEnvConfig(dir: string, dev: boolean, log: { info(): void; error(): void }, forceReload: boolean): { loadedEnvFiles: Array<{ env: Record<string, string | undefined> }> };
		resetEnv(): void;
	};
	const quiet = { info() {}, error() {} };
	const keys = new Set<string>();
	const nodeEnv = process.env.NODE_ENV;
	for (const [env, dev] of [["development", true], ["production", false], ["test", false]] as const) {
		process.env.NODE_ENV = env;
		for (const dir of dirs) for (const file of loadEnvConfig(dir, dev, quiet, true).loadedEnvFiles) for (const key of Object.keys(file.env)) keys.add(key);
	}
	resetEnv();
	if (nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = nodeEnv;
	keys.delete("NODE_ENV");
	return [...keys];
}
const blankedEnv: Record<string, string> = Object.fromEntries(checkoutEnvKeys([root, path.join(root, ".next/standalone")]).map((key) => [key, ""]));
const isolatedEnv: Record<string, string> = {
	LH_DATA_DIR: dataDir,
	LH_AUTH_FILE: authFile,
	LH_HOME: path.join(dir, "lh-home"),
	XDG_CONFIG_HOME: path.join(home, ".config"),
	CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
	LH_SELFHOST: "0",
	LH_DESKTOP_SERVER: "0",
	LH_DESKTOP_API_SECRET: "",
	LH_LAUNCHER_PROTOCOL: "",
	LH_TRIAL_UPDATE_ID: "",
	LH_FEED_URL: "",
	LH_BIN_DIR: "",
	LH_SERVICE_NAME: "",
	LH_DEV_URL: "",
	LH_IGNORE_ENV_KEYS: "1",
	LH_PROVIDER_EVENTS: "",
	LH_BACKGROUND_CAPTURE: "",
	NODE_OPTIONS: "",
	CHROME_PATH: "",
};
const windowsEnv: Record<string, string> = {};
if (windows) {
	for (const key of ["SystemRoot", "windir", "COMSPEC", "PATHEXT", "TEMP", "TMP"]) {
		const value = process.env[key];
		if (value !== undefined) windowsEnv[key] = value;
	}
	Object.assign(windowsEnv, { USERPROFILE: home, APPDATA: path.join(home, "AppData", "Roaming"), LOCALAPPDATA: path.join(home, "AppData", "Local") });
	fs.mkdirSync(windowsEnv.APPDATA!, { recursive: true });
	fs.mkdirSync(windowsEnv.LOCALAPPDATA!, { recursive: true });
}

const app: ChildProcess = spawn(server[0], server.slice(1), {
	cwd: mode === "standalone" ? path.join(root, ".next/standalone") : root,
	detached: !windows,
	stdio: ["ignore", "pipe", "pipe"],
	env: {
		...blankedEnv,
		PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
		HOME: home,
		...windowsEnv,
		LANG: "C.UTF-8",
		TMPDIR: process.env.TMPDIR ?? os.tmpdir(),
		...(mode === "standalone" ? { NODE_ENV: "production" } : {}),
		HOSTNAME: "127.0.0.1",
		PORT: port,
		NEXT_TELEMETRY_DISABLED: "1",
		...isolatedEnv,
	} as NodeJS.ProcessEnv,
});

function passThrough(from: NodeJS.ReadableStream, to: NodeJS.WritableStream) {
	let pending = "";
	const write = (line: string) => to.write(line.replace(/#token=[^\s&"')]+/g, "#token=<redacted>"));
	from.setEncoding?.("utf8");
	from.on("data", (chunk: string) => {
		pending += chunk;
		const end = pending.lastIndexOf("\n");
		if (end < 0) return;
		write(pending.slice(0, end + 1));
		pending = pending.slice(end + 1);
	});
	from.on("end", () => { if (pending) write(pending); });
}
passThrough(app.stdout!, process.stdout);
passThrough(app.stderr!, process.stderr);

const appRunning = () => app.exitCode === null && app.signalCode === null;
function signalApp(pid: number, signal: NodeJS.Signals) {
	if (!windows) process.kill(-pid, signal);
	else if (appRunning()) spawnSync("taskkill", ["/T", "/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true });
}
const watchdog = windows && app.pid ? spawn(process.execPath, ["-e", [
	"let gone = false;",
	"process.stdin.on('data', () => { gone = true; });",
	"process.stdin.on('error', () => {});",
	"process.stdin.on('close', () => {",
	"\tif (!gone) require('node:child_process').spawnSync('taskkill', ['/T', '/F', '/PID', process.argv[1]], { stdio: 'ignore', windowsHide: true });",
	"\tprocess.exit(0);",
	"});",
].join("\n"), String(app.pid)], { detached: true, stdio: ["pipe", "ignore", "ignore"], windowsHide: true }) : undefined;
watchdog?.stdin?.on("error", () => {});
watchdog?.unref();

let stopping = false;
async function stop(code: number) {
	if (stopping) return;
	stopping = true;
	if (app.pid && app.exitCode === null) {
		try { signalApp(app.pid, "SIGTERM"); } catch { }
		const deadline = Date.now() + 10_000;
		while (app.exitCode === null && app.signalCode === null && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
		try { signalApp(app.pid, "SIGKILL"); } catch { }
	}
	if (launchId) unpublishLaunch(launchId);
	await fake.close();
	if (watchdog?.stdin && !appRunning()) await new Promise<void>((resolve) => watchdog.stdin!.end("gone", () => resolve()));
	process.exit(code);
}
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(signal, () => void stop(0));
app.on("exit", (code) => {
	if (stopping) return;
	console.error(`serve: the app exited (${code ?? "signal"})`);
	void stop(1);
});

async function until(what: string, timeoutMs: number, check: () => Promise<boolean>) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (await check().catch(() => false)) return;
		await new Promise((r) => setTimeout(r, 500));
	}
	console.error(`serve: ${what} not within ${timeoutMs / 1000}s`);
	await stop(1);
}
await until("/api/health answering", 180_000, async () => (await fetch(`${appUrl}/api/health`)).ok);

const { token } = issueSession(dataDir, { method: "cli", hidden: true, ttlMs: 3600_000, client: { label: "e2e seed", deviceType: "bot" } });
const api = (route: string, init: RequestInit = {}) => fetch(`${appUrl}${route}`, {
	...init,
	headers: { authorization: `Bearer ${token}`, origin: appUrl, "content-type": "application/json", ...init.headers },
});
async function seed() {
	const current = await api("/api/custom-provider");
	const etag = current.headers.get("etag");
	if (!current.ok || !etag) throw new Error(`GET /api/custom-provider: ${current.status}, etag ${etag}`);
	const connect = await api("/api/custom-provider", { method: "POST", headers: { "if-match": etag }, body: JSON.stringify({ baseUrl: fake.url, authMode: "keyless" }) });
	if (!connect.ok) throw new Error(`connect the fake model: ${connect.status} ${await connect.text()}`);
	const slot = (id: string) => ({ model: { provider: "custom", id } });
	const put = await api("/api/settings/models", { method: "PUT", body: JSON.stringify({ strong: slot("e2e-strong"), cheap: slot("e2e-cheap"), vision: slot("e2e-vision") }) });
	if (!put.ok) throw new Error(`PUT /api/settings/models: ${put.status} ${await put.text()}`);
	const models = JSON.stringify(await (await api("/api/models")).json());
	for (const id of ["e2e-strong", "e2e-cheap", "e2e-vision"]) if (!models.includes(id)) throw new Error(`/api/models has no ${id}: ${models.slice(0, 300)}`);
}
try {
	await seed();
} catch (error) {
	console.error("serve: seeding the fake model failed:", error);
	await stop(1);
}

async function warm(route: string, headers: Record<string, string> = {}) {
	const html = await (await fetch(`${appUrl}${route}`, { headers, redirect: "manual" })).text();
	const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1] as string);
	await Promise.all(scripts.map((src) => fetch(new URL(src, appUrl), { headers }).then((r) => r.arrayBuffer())));
}
if (mode === "dev") {
	for (const route of ["/pair", "/chat/new", "/chat/chat_zzwarmup"]) await warm(route, route === "/pair" ? {} : { authorization: `Bearer ${token}` }).catch(() => {});
}

const state: InstanceState = { appUrl, mode, dataDir, home, authFile, modelLog, fixture, fixtureNoNewline, fixtureImage, fakeModel: fake.url, fakeControl: fake.control, scenario, ...(launchId ? { launchId } : {}), pid: process.pid };
fs.writeFileSync(stateFile(port), `${JSON.stringify(state, null, 2)}\n`);
if (launchId) publishLaunch(launchId, port);
console.log(`serve: ready (${mode}) at ${appUrl}, state in ${stateFile(port)}`);
