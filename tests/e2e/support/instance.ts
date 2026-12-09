import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createPairingLink, formatCode } from "../../../selfhost/src/auth-store.ts";

export type InstanceState = {
	appUrl: string;
	mode: "dev" | "standalone";
	dataDir: string;
	home: string;
	authFile: string;
	modelLog: string;
	fixture: string;
	fixtureNoNewline: string;
	fixtureImage: string;
	fakeModel: string;
	fakeControl: string;
	scenario: string;
	launchId?: string;
	pid: number;
};

export const instanceDir = (port: string) => path.join(os.tmpdir(), "learnharness-e2e", port);
export const stateFile = (port: string) => path.join(instanceDir(port), "state.json");

export const HOST_ENV_KEYS = ["PATH", "TMPDIR", "TMP", "TEMP", "SystemRoot", "windir", "COMSPEC", "PATHEXT"];

export const LAUNCH_ID_ENV = "LH_E2E_LAUNCH_ID";
export const LAUNCH_HANDOFF_ENV = "LH_E2E_LAUNCH";
const LAUNCH_ID = /^[0-9a-f-]{36}$/;
export const launchPointer = (id: string) => {
	if (!LAUNCH_ID.test(id)) throw new Error(`not a launch id: ${id}`);
	return path.join(os.tmpdir(), "learnharness-e2e", `launch-${id}.json`);
};

export function launchIdForConfig(): string {
	const [owner, inherited] = (process.env[LAUNCH_HANDOFF_ENV] ?? "").split(":");
	if (owner && inherited && Number(owner) !== process.pid && LAUNCH_ID.test(inherited)) return inherited;
	const id = randomUUID();
	process.env[LAUNCH_HANDOFF_ENV] = `${process.pid}:${id}`;
	return id;
}

export function publishLaunch(id: string, port: string) {
	const file = launchPointer(id);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ port, pid: process.pid })}\n`);
	fs.renameSync(`${file}.tmp`, file);
}
export function unpublishLaunch(id: string) {
	const file = launchPointer(id);
	let owner: number | undefined;
	try { owner = (JSON.parse(fs.readFileSync(file, "utf8")) as { pid?: number }).pid; } catch { }
	if (owner === process.pid) fs.rmSync(file, { force: true });
	fs.rmSync(`${file}.tmp`, { force: true });
}

export async function pairingCode(id: string): Promise<string> {
	const file = launchPointer(id);
	const deadline = Date.now() + 120_000;
	while (!fs.existsSync(file)) {
		if (Date.now() > deadline) throw new Error(`no instance for launch ${id}: serve.ts did not finish starting (see .e2e/logs/app.log)`);
		await new Promise((r) => setTimeout(r, 250));
	}
	const { port, pid } = JSON.parse(fs.readFileSync(file, "utf8")) as { port: string; pid: number };
	try { process.kill(pid, 0); } catch { throw new Error(`the instance of launch ${id} (serve.ts pid ${pid}) is no longer running`); }
	const state = await instance(`http://127.0.0.1:${port}`);
	if (state.launchId !== id || state.pid !== pid) throw new Error(`the instance on port ${port} is not launch ${id} (it serves ${state.launchId ?? "no launch"}, pid ${state.pid})`);
	return formatCode(createPairingLink(state.dataDir, { label: "e2e" }).code);
}

export async function instance(baseUrl: string, timeoutMs = 120_000): Promise<InstanceState> {
	const file = stateFile(new URL(baseUrl).port);
	const deadline = Date.now() + timeoutMs;
	while (!fs.existsSync(file)) {
		if (Date.now() > deadline) throw new Error(`no ${file}: serve.ts did not finish starting (see .e2e/logs/app.log)`);
		await new Promise((r) => setTimeout(r, 250));
	}
	return JSON.parse(fs.readFileSync(file, "utf8")) as InstanceState;
}

export type ModelRequest = {
	n: number;
	rule: string;
	request: { messages?: Array<{ role?: string; content?: unknown }>; tools?: Array<{ function?: { name?: string } }> };
	reply: { text?: string; toolCalls?: unknown[] };
};

export function modelRequests(state: InstanceState): ModelRequest[] {
	if (!fs.existsSync(state.modelLog)) return [];
	const lines = fs.readFileSync(state.modelLog, "utf8").split("\n").filter(Boolean);
	return lines.flatMap((line, i) => {
		try {
			return [JSON.parse(line) as ModelRequest];
		} catch (error) {
			if (i < lines.length - 1) throw error;
			return [];
		}
	});
}

export function sessionRequests(state: InstanceState, goal: string): ModelRequest[] {
	return modelRequests(state).filter((r) => {
		const first = r.request.messages?.find((m) => m.role === "user");
		return JSON.stringify(first?.content ?? "").includes(goal);
	});
}

export function probeResults(state: InstanceState, chatId: string): { toolCallId: string | undefined; results: unknown[] } {
	type Part = { type?: string; name?: string; id?: string };
	const messages = (storedChat(state, chatId).messages ?? []) as Array<{ role?: string; content?: unknown; toolCallId?: string }>;
	const asked = messages
		.flatMap((message) => (message.role === "assistant" && Array.isArray(message.content) ? (message.content as Part[]) : []))
		.find((part) => part.type === "toolCall" && part.name === "probe");
	return { toolCallId: asked?.id, results: messages.filter((message) => message.role === "toolResult" && message.toolCallId === asked?.id) };
}

export function storedChat(state: InstanceState, chatId: string): { messages?: unknown[] } & Record<string, unknown> {
	return JSON.parse(fs.readFileSync(path.join(state.dataDir, "chats", `${chatId}.json`), "utf8"));
}
