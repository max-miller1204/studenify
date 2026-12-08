// Modeled on T3 Code (github.com/pingdotgg/t3code). MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "../../config.ts";
import { EXIT_DATA_DIR_IN_USE } from "../../selfhost/src/protocol.ts";

type LockHandle = { close(): void };
type DatabaseSyncCtor = new (file: string) => { exec(sql: string): void; close(): void };

const KEY = Symbol.for("learnharness.data-lock");
const store = globalThis as typeof globalThis & { [KEY]?: LockHandle };

export async function tryAcquireDataLock(lockPath: string): Promise<LockHandle | undefined> {
	const { DatabaseSync } = (await import("node:sqlite")) as unknown as { DatabaseSync: DatabaseSyncCtor };
	fs.mkdirSync(path.dirname(lockPath), { recursive: true });
	const db = new DatabaseSync(lockPath);
	try {
		db.exec("PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE;");
		return db;
	} catch (cause) {
		db.close();
		if (cause instanceof Error && "errcode" in cause && (cause as { errcode?: number }).errcode === 5) return undefined;
		throw cause;
	}
}

export function dataLockPath(dataDir: string = PATHS.data): string {
	return path.join(/* turbopackIgnore: true */ dataDir, ".server.lock");
}

export async function holdDataLock(dataDir: string = PATHS.data): Promise<void> {
	if (store[KEY]) return;
	const lockPath = dataLockPath(dataDir);
	let handle: LockHandle | undefined;
	try {
		handle = await tryAcquireDataLock(lockPath);
	} catch (error) {
		console.error(`[data-lock] Could not lock ${lockPath}; continuing without the one-server guard:`, error);
		return;
	}
	if (!handle) {
		console.error(`[data-lock] Another LearnHarness server is using this data folder (${dataDir}). Stop it first, or point LH_DATA_DIR somewhere else.`);
		process.exit(EXIT_DATA_DIR_IN_USE);
	}
	store[KEY] = handle;
}
