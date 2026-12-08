import { keyValue } from "@/src/server";

export async function GET() {
	const key = keyValue("DEEPGRAM_API_KEY");
	if (!key) {
		return Response.json(
			{ message: "No DEEPGRAM_API_KEY — add it to auth.json (desktop) or .env.local (dev)." },
			{ status: 503 },
		);
	}

	try {
		const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
			method: "POST",
			headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
			body: JSON.stringify({ ttl_seconds: 300 }),
		});
		if (!res.ok) {
			const detail = [key, key.trim()].filter(Boolean).reduce((text, secret) => text.split(secret).join("[redacted]"), await res.text()).slice(0, 200);
			console.error(`[stt] Deepgram token grant failed (${res.status}): ${detail}`);
			const message = res.status === 403
				? "Deepgram refused the token grant (403). The key needs Member permission or higher in the Deepgram console."
				: `Deepgram token grant failed (${res.status}).`;
			return Response.json({ message }, { status: 502 });
		}
		const data = (await res.json()) as { access_token?: string };
		if (!data.access_token) {
			return Response.json({ message: "Deepgram grant returned no token" }, { status: 502 });
		}
		return Response.json({ token: data.access_token });
	} catch {
		return Response.json({ message: "Deepgram unreachable" }, { status: 502 });
	}
}
