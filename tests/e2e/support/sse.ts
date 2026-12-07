export type Frame = { event?: string; data: string };
export const parse = (data: string): any => { try { return JSON.parse(data); } catch { return undefined; } };

export const openStream = async (baseUrl: string, path: string, headers: Record<string, string>, controller = new AbortController(), connectMs = 45_000) => {
	const connectTimer = setTimeout(() => controller.abort(new Error(`no response head from ${path} within ${connectMs} ms`)), connectMs);
	let response: Response;
	try { response = await fetch(`${baseUrl}${path}`, { headers: { accept: "text/event-stream", ...headers }, signal: controller.signal }); } finally { clearTimeout(connectTimer); }
	const frames: Frame[] = [];
	const reader = response.body?.getReader();
	let eof = !reader;
	let failure: unknown;
	void (async () => {
		if (!reader) return;
		const decoder = new TextDecoder();
		let buffer = "";
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) { eof = true; return; }
				buffer += decoder.decode(value, { stream: true });
				let end: number;
				while ((end = buffer.indexOf("\n\n")) >= 0) {
					const lines = buffer.slice(0, end).split("\n");
					buffer = buffer.slice(end + 2);
					const data = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
					const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
					if (data || event) frames.push({ ...(event ? { event } : {}), data });
				}
			}
		} catch (error) { failure = error; }
	})();
	const wait = async (ready: () => boolean, readMs: number, what: string) => {
		const deadline = Date.now() + readMs;
		while (!ready()) {
			if (failure !== undefined) throw new Error(`${path} failed while waiting for ${what}: ${String(failure)}`);
			if (Date.now() > deadline) { controller.abort(); throw new Error(`${path} timed out after ${readMs} ms waiting for ${what} (${frames.length} frames)`); }
			if (eof) throw new Error(`${path} ended before ${what} (${frames.length} frames)`);
			await new Promise((resolve) => setTimeout(resolve, 25));
		}
		return frames;
	};
	return {
		status: response.status,
		contentType: response.headers.get("content-type") ?? "",
		frames,
		until: (done: (frames: Frame[]) => boolean, what: string, readMs = 30_000) => wait(() => done(frames), readMs, what),
		drain: (readMs = 30_000) => wait(() => eof, readMs, "the end of the stream"),
		close() {
			controller.abort();
			void reader?.cancel().catch(() => {});
		},
	};
};
export type Stream = Awaited<ReturnType<typeof openStream>>;
export class StreamBag {
	private controllers: AbortController[] = [];
	private open: Stream[] = [];
	async add(baseUrl: string, path: string, headers: Record<string, string>, connectMs?: number) {
		const controller = new AbortController();
		this.controllers.push(controller);
		const stream = await openStream(baseUrl, path, headers, controller, connectMs);
		this.open.push(stream);
		return stream;
	}
	closeAll() {
		for (const controller of this.controllers.splice(0)) controller.abort();
		for (const stream of this.open.splice(0)) stream.close();
	}
}
export const streamStatus = async (baseUrl: string, path: string, headers: Record<string, string>) => {
	const stream = await openStream(baseUrl, path, headers);
	try { return stream.status; } finally { stream.close(); }
};
