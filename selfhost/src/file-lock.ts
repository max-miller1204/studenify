import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

export const LOCK_STALE_MS = 10_000;
export const LOCK_WAIT_MS = 12_000;

const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function breakStaleLock(lock: string): void {
	const aside = `${lock}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.stale`;
	try { fs.renameSync(lock, aside); } catch { return; }
	try {
		if (Date.now() - fs.statSync(aside).mtimeMs <= LOCK_STALE_MS) {
			try { fs.linkSync(aside, lock); } catch { }
		}
	} finally {
		fs.rmSync(aside, { force: true });
	}
}

export interface LockOptions {
	wait?: boolean;
	busy?: () => Error;
	timedOut: () => Error;
}

export function withFileLock<T>(lock: string, fn: () => T, options: LockOptions): T {
	fs.mkdirSync(path.dirname(lock), { recursive: true });
	const deadline = Date.now() + LOCK_WAIT_MS;
	let fd: number | undefined;
	while (fd === undefined) {
		try {
			fd = fs.openSync(lock, "wx", 0o600);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
			let age = 0;
			try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { continue; }
			if (age > LOCK_STALE_MS) { breakStaleLock(lock); continue; }
			if (options.wait === false) throw (options.busy ?? options.timedOut)();
			if (Date.now() > deadline) throw options.timedOut();
			sleepSync(15);
		}
	}
	const held = fs.fstatSync(fd).ino;
	try {
		fs.writeSync(fd, `${process.pid}\n`);
		return fn();
	} finally {
		fs.closeSync(fd);
		try { if (fs.statSync(lock).ino === held) fs.rmSync(lock, { force: true }); } catch { }
	}
}
