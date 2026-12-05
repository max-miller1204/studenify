/** Platform window chrome + packaging policy, without launching Electron. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const mainFile = fileURLToPath(new URL("../electron/main.cjs", import.meta.url));
const mainSource = readFileSync(mainFile, "utf8");
const mainRequire = createRequire(mainFile);

/** Decline the single-instance lock so normal boot never spawns a server.
 * Then call the REAL createWindow with a stub Electron API and inspect its
 * constructor options. No rewritten copy of the production logic. */
function windowOptions(platform: string, env: Record<string, string> = {}, reported?: { mode: string; background?: string }) {
	class FakeWindow {
		constructor(readonly options: unknown) {}
		webContents = { on() {}, setWindowOpenHandler() {} };
		loadURL() {}
		once() {}
	}
	const electron = {
		app: { setName() {}, getPath: () => "/fixture/LearnHarness", setPath() {}, requestSingleInstanceLock: () => false, quit() {} },
		BrowserWindow: FakeWindow,
		nativeTheme: { shouldUseDarkColors: true, themeSource: "system", on() {} },
		session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
	};
	const context = {
		require: (id: string) => id === "electron" ? electron : mainRequire(id),
		process: { platform, argv: [], env, on() {} },
		__dirname: dirname(mainFile),
	};
	runInNewContext(mainSource, context, { filename: mainFile });
	// What the renderer reports over lh:appearance (the active theme).
	if (reported) runInNewContext(`appearance = normalizeAppearance(${JSON.stringify(reported)})`, context);
	const win = runInNewContext('createWindow("http://127.0.0.1:9000").win', context) as FakeWindow;
	// The options originate in a VM realm; normalize prototypes for assertions.
	return JSON.parse(JSON.stringify(win.options));
}

describe("desktop development startup", () => {
	it("does not open the window until the development server responds", async () => {
		const devUrl = "http://localhost:3000";
		const loaded: string[] = [];
		let respond: (() => void) | undefined;
		let appName = "";
		let userData = "";
		class FakeWindow {
			static getAllWindows() { return []; }
			webContents = { on() {}, setWindowOpenHandler() {} };
			loadURL(url: string) { loaded.push(url); }
			once() {}
		}
		const electron = {
			app: {
				setName(name: string) { appName = name; },
				getPath: () => userData || `/fixture/${appName}`,
				setPath(key: string, value: string) {
					assert.equal(key, "userData");
					userData = value;
				},
				requestSingleInstanceLock: () => false, quit() {}, on() {}, once() {}, removeListener() {}, whenReady: async () => {},
			},
			BrowserWindow: FakeWindow,
			nativeTheme: { themeSource: "system" },
			Menu: { buildFromTemplate() {}, setApplicationMenu() {} },
			ipcMain: { handle() {}, on() {} },
			session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
		};
		const context = {
			require: (id: string) => {
				if (id === "electron") return electron;
				if (id === "node:fs") return { mkdirSync() {}, appendFileSync() {} };
				if (id === "./dev-server-readiness.cjs") return { waitForDevServer: (url: string, options: { signal: AbortSignal }) => {
					assert.equal(url, devUrl);
					assert.equal(options.signal.aborted, false);
					return new Promise<void>(resolve => { respond = resolve; });
				} };
				return mainRequire(id);
			},
			process: { platform: "linux", argv: [], env: { LH_DEV_URL: devUrl }, on() {} },
			AbortController,
			__dirname: dirname(mainFile),
		};
		runInNewContext(mainSource, context, { filename: mainFile });
		assert.equal(userData, "/fixture/LearnHarness-dev");
		const boot = runInNewContext("main()", context) as Promise<void>;
		await new Promise<void>(resolve => setImmediate(resolve));
		assert.deepEqual(loaded, [], "a slow server must not leave a failed navigation in the window");
		assert.ok(respond, "startup probes the configured development server");
		respond();
		await boot;
		assert.deepEqual(loaded, [devUrl], "the window navigates once the server responds");
	});
});

describe("desktop appearance boot and IPC", () => {
	it("constructs light native chrome before renderer reporting and accepts appearance only from its exact main-frame origin", async () => {
		const origin = "http://127.0.0.1:9000";
		const handlers = new Map<string, (event: unknown, value: unknown) => void>();
		const windows: FakeWindow[] = [];
		class FakeWindow {
			static getAllWindows() { return windows; }
			static fromWebContents(sender: unknown) { return windows.find(win => win.webContents === sender); }
			webContents = { on() {}, setWindowOpenHandler() {}, mainFrame: { url: origin } };
			background: string | undefined;
			overlay: unknown;
			constructor(readonly options: { backgroundColor: string; titleBarOverlay: unknown }) { windows.push(this); }
			loadURL() {} once() {} isDestroyed() { return false; }
			setBackgroundColor(color: string) { this.background = color; }
			setTitleBarOverlay(colors: unknown) { this.overlay = colors; }
		}
		const nativeTheme = { themeSource: "system" };
		const chrome = mainRequire("./appearance-chrome.cjs");
		let bootDirectory: string | undefined;
		const context = {
			require: (id: string) => {
				if (id === "electron") return {
					app: { setName() {}, getPath: () => "/fixture/shell", setPath() {}, requestSingleInstanceLock: () => false,
						quit() {}, on() {}, once() {}, removeListener() {}, whenReady: async () => {} },
					BrowserWindow: FakeWindow, nativeTheme,
					Menu: { buildFromTemplate() {}, setApplicationMenu() {} },
					ipcMain: { handle() {}, on: (name: string, fn: (event: unknown, value: unknown) => void) => handlers.set(name, fn) },
					session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
				};
				if (id === "node:fs") return { mkdirSync() {}, appendFileSync() {} };
				if (id === "./appearance-chrome.cjs") return { ...chrome, readAppearance: (directory: string) => {
					bootDirectory = directory; return { mode: "light", background: "#faf9f5" };
				} };
				if (id === "./dev-server-readiness.cjs") return { waitForDevServer: async () => {} };
				return mainRequire(id);
			},
			process: { platform: "win32", argv: [], env: { LH_DEV_URL: origin, LH_DATA_DIR: "/fixture/server-data" }, on() {} },
			AbortController, URL, __dirname: dirname(mainFile),
		};
		runInNewContext(mainSource, context, { filename: mainFile });
		await runInNewContext("main()", context);
		assert.equal(bootDirectory, "/fixture/server-data");
		assert.equal(nativeTheme.themeSource, "light");
		const win = windows[0]!;
		assert.equal(win.options.backgroundColor, "#faf9f5");
		assert.deepEqual(JSON.parse(JSON.stringify(win.options.titleBarOverlay)), { color: "#faf9f5", symbolColor: "#1a1a1a" });
		const report = handlers.get("lh:appearance")!;
		const next = { mode: "dark", background: "#101010" };
		report({ sender: win.webContents, senderFrame: { url: origin } }, next);
		assert.equal(win.background, undefined, "subframes cannot repaint the window");
		win.webContents.mainFrame.url = "https://untrusted.example";
		report({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, next);
		assert.equal(win.background, undefined, "a navigated trusted window is not enough");
		win.webContents.mainFrame.url = origin;
		report({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, next);
		assert.equal(win.background, "#101010");
		assert.equal(nativeTheme.themeSource, "system");
		assert.deepEqual(win.overlay, { color: "#101010", symbolColor: "#e5e5e5" });
	});
});

describe("desktop window chrome", () => {
	it("macOS keeps the proven traffic lights and does not enable WCO", () => {
		const options = windowOptions("darwin");
		assert.equal(options.titleBarStyle, "hiddenInset");
		assert.deepEqual(options.trafficLightPosition, { x: 16, y: 22.5 });
		assert.equal(options.titleBarOverlay, undefined);
		assert.equal(options.autoHideMenuBar, undefined);
	});

	for (const platform of ["win32", "linux"]) {
		it(`${platform} uses native-height right-side controls with an Alt-accessible menu`, () => {
			const options = windowOptions(platform);
			assert.equal(options.titleBarStyle, "hidden");
			assert.deepEqual(options.titleBarOverlay, { color: "#141414", symbolColor: "#e5e5e5" });
			assert.equal(Object.hasOwn(options.titleBarOverlay, "height"), false, "omit height so the OS selects its native default");
			assert.equal(options.trafficLightPosition, undefined);
			assert.equal(options.autoHideMenuBar, true);
			assert.equal(options.webPreferences.contextIsolation, true);
			assert.equal(options.webPreferences.sandbox, true);
			assert.equal(options.webPreferences.nodeIntegration, false);
		});
	}

	it("the native chrome paints the active theme: Default dark until the renderer reports, then its mode and background", () => {
		const dark = windowOptions("win32");
		assert.equal(dark.backgroundColor, "#141414");
		const light = windowOptions("win32", {}, { mode: "light", background: "#faf4ed" });
		assert.deepEqual(light.titleBarOverlay, { color: "#faf4ed", symbolColor: "#1a1a1a" });
		assert.equal(light.backgroundColor, "#faf4ed");
		assert.equal(windowOptions("darwin", {}, { mode: "light" }).backgroundColor, "#f5f5f3");
	});

	it("only the external dev shell receives the web subscription transport marker", () => {
		assert.equal(windowOptions("darwin").webPreferences.additionalArguments, undefined);
		assert.deepEqual(windowOptions("darwin", { LH_DEV_URL: "http://localhost:3000" }).webPreferences.additionalArguments, ["--lh-web-subscriptions"]);
	});

	it("dev preload routes opaque sign-in actions through its narrow external-browser channel", async () => {
		let bridge!: { subscriptionTransport: string; openSubscriptionBrowser(action: string): Promise<void> };
		const invoked: unknown[][] = [];
		runInNewContext(readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8"), {
			process: { platform: "darwin", argv: ["--lh-web-subscriptions"] },
			require: () => ({ contextBridge: { exposeInMainWorld: (_: string, value: typeof bridge) => { bridge = value; } }, ipcRenderer: { on() {}, invoke: async (...args: unknown[]) => { invoked.push(args); } } }),
		});
		assert.equal(bridge.subscriptionTransport, "web");
		const action = "/api/subscriptions/browser?id=00000000-0000-4000-8000-000000000001";
		await bridge.openSubscriptionBrowser(action);
		assert.deepEqual(invoked, [["lh:subscriptions:web-browser", action]]);
	});

	it("preload exposes OS identity without exposing Node/Electron to the renderer", () => {
		let bridge: Record<string, unknown> = {};
		const sent: unknown[][] = [];
		const context = {
			process: { platform: "win32" },
			require: () => ({
				contextBridge: {
					exposeInMainWorld(name: string, api: Record<string, unknown>) {
						assert.equal(name, "lh");
						bridge = api;
					},
				},
				ipcRenderer: { on() {}, send: (...args: unknown[]) => sent.push(args) },
			}),
		};
		runInNewContext(readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8"), context);
		assert.equal(bridge.platform, "win32");
		assert.deepEqual(Object.keys(bridge).sort(), [
			"ackUpdateNotice", "chatgpt", "checkForUpdates", "chooseAttachmentFolder", "claimUpdateNotice", "downloadUpdate", "expandWindow", "getPathForFile", "getUpdateState", "getZoom", "installUpdate", "onUpdateStatus", "onZoom", "platform", "setAppearance", "subscriptions",
		]);
		const appearance = { mode: "light", background: "#eeeeee" };
		(bridge.setAppearance as (a: unknown) => void)(appearance);
		assert.deepEqual(sent, [["lh:appearance", appearance]]);
		assert.deepEqual(Object.keys(bridge.subscriptions as object).sort(), ["cancel", "consent", "disconnect", "login", "onChange", "open", "respond", "retry", "status"]);
	});
});

describe("update preload bridge", () => {
	it("uses the matching snapshot/check channels", async () => {
		let bridge!: {
			getUpdateState: () => Promise<unknown>;
			checkForUpdates: () => Promise<void>;
		};
		const invoked: string[] = [];
		runInNewContext(readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8"), {
			process: { platform: "darwin" },
			require: () => ({
				contextBridge: { exposeInMainWorld: (_: string, value: typeof bridge) => { bridge = value; } },
				ipcRenderer: {
					on() {},
					invoke: async (channel: string) => { invoked.push(channel); },
				},
			}),
		});
		await bridge.getUpdateState(); await bridge.checkForUpdates();
		assert.deepEqual(invoked, ["lh:update:get", "lh:update:check"]);
	});
});

describe("desktop packaging policy", () => {
	const yaml = require("js-yaml") as { load(source: string): Record<string, any> };
	const config = yaml.load(readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8"));

	it("configuration is accepted by the INSTALLED electron-builder schema", async () => {
		const { validateConfiguration } = require("app-builder-lib/out/util/config/config.js");
		await validateConfiguration(config, { isEnabled: false });
	});

	it("keeps the nightly install folder, updater cache and Linux desktop identity distinct", async () => {
		const { getConfig } = require("app-builder-lib/out/util/config/config.js");
		const { AppInfo, LinuxPackager } = require("app-builder-lib");
		const { LinuxTargetHelper } = require("app-builder-lib/out/targets/LinuxTargetHelper.js");
		const { getWindowsInstallationDirName } = require("app-builder-lib/out/targets/targetUtil.js");
		const version = "0.6.1-nightly.20261118.1";
		const root = fileURLToPath(new URL("../", import.meta.url));
		const builderConfig = await getConfig(root, null, { extraMetadata: { version } });
		const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
		const info = { config: builderConfig, metadata: { ...pkg, ...builderConfig.extraMetadata } };
		const appInfo = new AppInfo(info);
		assert.equal(appInfo.version, version);
		assert.equal(getWindowsInstallationDirName(appInfo, !config.nsis.oneClick || config.nsis.perMachine), "learnharness-nightly");
		assert.equal(appInfo.updaterCacheDirName, "learnharness-nightly-updater");
		const linux = new LinuxPackager(info);
		assert.equal(linux.executableName, "learnharness-nightly");
		assert.equal(new LinuxTargetHelper(linux).getDesktopFileName(), "learnharness-nightly");
	});

	it("ships Mac arm64, Windows NSIS x64, and both Linux x64 channels", () => {
		assert.deepEqual(config.mac.target, [
			{ target: "dmg", arch: ["arm64"] }, { target: "zip", arch: ["arm64"] },
		]);
		assert.deepEqual(config.win.target, [{ target: "nsis", arch: ["x64"] }]);
		assert.equal(config.win.signExecutable, false);
		assert.equal(config.win.verifyUpdateCodeSignature, false);
		assert.deepEqual(config.linux.target, [
			{ target: "AppImage", arch: ["x64"] }, { target: "deb", arch: ["x64"] },
		]);
		assert.equal(config.linux.syncDesktopName, true);
		assert.equal(config.publish[0].releaseType, "draft");
	});

	it("deb has public maintainer metadata and a matching desktop identity", () => {
		const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
		assert.equal(pkg.author.name, "Amos Blomqvist");
		assert.equal(pkg.author.email, "255718537+amosblomqvist@users.noreply.github.com");
		assert.equal(pkg.homepage, "https://github.com/amosblomqvist/learnharness");
		assert.equal(pkg.desktopName, "learnharness.desktop");
	});
});

describe("workflow action versions", () => {
	type Step = { uses?: string; with?: Record<string, unknown> };
	type Workflow = { jobs: Record<string, { steps: Step[] }> };
	const yaml = require("js-yaml") as { load(source: string): Workflow };

	// CI installs through its own composite action, which caches node_modules
	// instead of the npm store (docs/specs/ci-foundation.md); nightlies stay cold.
	const sources: Record<string, { path: string; expected: string[]; npmCache: boolean }> = {
		"ci.yml": {
			path: "../.github/workflows/ci.yml",
			expected: ["actions/checkout@v7", "actions/setup-node@v7", "./.github/actions/setup-deps", "actions/cache/restore@v6", "actions/cache/save@v6", "actions/cache@v6", "actions/upload-artifact@v7"],
			npmCache: false,
		},
		"setup-deps": {
			path: "../.github/actions/setup-deps/action.yml",
			expected: ["actions/setup-node@v7", "actions/cache/restore@v6", "actions/cache/save@v6", "actions/cache@v6"],
			npmCache: false,
		},
		"nightly-desktop.yml": {
			path: "../.github/workflows/nightly-desktop.yml",
			expected: ["actions/checkout@v7", "actions/setup-node@v7", "actions/upload-artifact@v7", "maxim-lobanov/setup-xcode@v1"],
			npmCache: true,
		},
	};
	for (const [filename, { path: source, expected, npmCache }] of Object.entries(sources)) {
		it(`${filename} uses supported Action runtimes without changing the app's Node 26`, () => {
			const parsed = yaml.load(readFileSync(new URL(source, import.meta.url), "utf8")) as Workflow & { runs?: { steps: Step[] } };
			const jobs = parsed.runs ? [["composite", parsed.runs] as const] : Object.entries(parsed.jobs);
			const observed = new Set<string>();
			for (const [, { steps }] of jobs) {
				for (const step of steps) {
					if (!step.uses) continue;
					assert.ok(expected.includes(step.uses), `unexpected Action reference: ${step.uses}`);
					observed.add(step.uses);
					if (step.uses === "actions/setup-node@v7") {
						assert.equal(step.with?.["node-version"], "26");
						assert.equal(step.with?.cache, npmCache ? "npm" : undefined);
					}
					if (step.uses === "actions/upload-artifact@v7") {
						assert.equal(step.with?.archive ?? true, true, "multi-file installers remain zipped artifacts");
					}
				}
			}
			assert.deepEqual([...observed].sort(), expected.sort());
		});
	}
});

describe("nightly desktop workflow", () => {
	type Step = { if?: string; run?: string; uses?: string; env?: Record<string, string>; with?: Record<string, unknown> };
	type Job = { steps: Step[]; "runs-on"?: string; strategy?: { matrix: { include: { os: string; platform: string; builder_args?: string }[] } } };
	const yaml = require("js-yaml") as { load(source: string): { jobs: Record<string, Job> } };
	const workflow = yaml.load(readFileSync(new URL("../.github/workflows/nightly-desktop.yml", import.meta.url), "utf8"));
	const ci = yaml.load(readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"));
	const macJobs = ["package-mac", "package-mac-signed"];

	it("runs the native renderer tests and the Electron server smoke on every platform, as CI's standalone job does", () => {
		const windowsLinux = workflow.jobs.package?.strategy?.matrix.include.map(entry => entry.platform).sort();
		assert.deepEqual(windowsLinux, ["linux-x64", "windows-x64"]);
		const packagingJobs = ["package", ...macJobs];
		assert.deepEqual(Object.keys(workflow.jobs).sort(), [...packagingJobs].sort(), "every nightly-desktop job is checked here");
		for (const [name, job] of [["ci.yml standalone", ci.jobs.standalone], ...packagingJobs.map(id => [id, workflow.jobs[id]] as const)] as const) {
			assert.ok(job, name);
			const native = job.steps.find(step => step.run?.includes("pdf-native-render.test.ts"));
			assert.ok(native, name);
			assert.ok(native.run?.startsWith("npx electron --import tsx --test "), name);
			assert.equal(native.env?.ELECTRON_RUN_AS_NODE, "1", name);
			assert.ok(job.steps.some(step => step.run === "node scripts/smoke-server.mjs --electron"), name);
		}
	});

	it("pairs Icon Composer packaging with macOS 26 and Xcode selection, retaining macOS 15 CI", () => {
		for (const id of macJobs) {
			const packaging = workflow.jobs[id];
			assert.ok(packaging, id);
			const mac = packaging.strategy?.matrix.include.find(entry => entry.platform === "mac-arm64");
			assert.equal(mac?.os, "macos-26", "actool's .icon compiler needs macOS 26 host frameworks, not just newer Xcode");
			assert.equal(mac?.builder_args, "--mac --arm64");
			assert.equal(packaging["runs-on"], "${{ matrix.os }}");
			const xcodeIndex = packaging.steps.findIndex(step => step.uses === "maxim-lobanov/setup-xcode@v1");
			assert.ok(xcodeIndex >= 0, id);
			const xcode = packaging.steps[xcodeIndex];
			assert.equal(xcode?.if, "runner.os == 'macOS'");
			assert.equal(xcode?.with?.["xcode-version"], "latest-stable");
			const buildIndex = packaging.steps.findIndex(step => step.run?.includes("electron-builder"));
			assert.ok(buildIndex > xcodeIndex, "select Xcode before packaging compiles the icon");
		}
		const ciMac = ci.jobs.standalone?.strategy?.matrix.include.find(entry => entry.platform === "mac-arm64");
		assert.equal(ciMac?.os, "macos-15", "ordinary CI keeps older macOS build/boot coverage");
	});
});
