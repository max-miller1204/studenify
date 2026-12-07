// Ported from T3 Code (github.com/pingdotgg/t3code). MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
import * as fs from "node:fs";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface Lock {
	close(): void;
}

export function tryAcquireLock(lockPath: string, busyTimeoutMs = 0): Lock | undefined {
	fs.mkdirSync(path.dirname(lockPath), { recursive: true });
	const db = new DatabaseSync(lockPath);
	try {
		db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(busyTimeoutMs))}; BEGIN EXCLUSIVE;`);
		return db;
	} catch (cause) {
		db.close();
		if (cause instanceof Error && "errcode" in cause && (cause as { errcode?: number }).errcode === 5) return undefined;
		throw cause;
	}
}

export function lockIsHeld(lockPath: string): boolean {
	if (!fs.existsSync(lockPath)) return false;
	const probe = tryAcquireLock(lockPath);
	if (!probe) return true;
	probe.close();
	return false;
}

export function writeMarker(file: string, contents = ""): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, contents);
}

export function clearMarker(file: string): void {
	fs.rmSync(file, { force: true });
}

export function markerExists(file: string): boolean {
	return fs.existsSync(file);
}
