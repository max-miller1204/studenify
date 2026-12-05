/**
 * THE SESSION MARKDOWN EXPORT (owner, release polish 2026-10-06): the
 * user-facing export the session-markdown engine was built for — the
 * same document the extractor reads, minted anchorless (anchors are
 * extraction provenance; a learner's export carries no message ids).
 *
 * GET /api/chats/:id/markdown → the whole session as one markdown file
 * (Content-Disposition attachment; filename from the slugified title).
 * 404 unknown chat. Both session kinds export — practice sessions ride
 * the same engine (problem/conclude results render as tool blocks,
 * markers are invisible by the engine's law).
 */
import { sessionMarkdown } from "@/src/core";
import { getChat } from "@/src/server";

/** Filename-safe title (own module scope on purpose: tiny + pure). */
function slugify(title: string): string {
	const slug = title
		.toLowerCase()
		.normalize("NFKD")
		// NFKD splits "é" into "e" plus a combining accent; drop an accent on a
		// letter so "Résumé" slugs to "resume", not "re-sume". Other marks (a
		// keycap's on a digit, an emoji variation selector in ℹ️, a vector
		// arrow in v⃗, the overlays U+0334–U+0338 as in a̸) still separate
		// words below.
		.replace(/(\p{L})(?:(?=\p{Diacritic})(?![\u0334-\u0338])\p{Mn})+/gu, "$1")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug.length > 0 ? slug : "session";
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
	const { id } = await ctx.params;
	const record = getChat(id);
	if (!record) return Response.json({ error: "Unknown chat" }, { status: 404 });
	const markdown = sessionMarkdown(record.messages, { title: record.title, anchors: false });
	return new Response(markdown, {
		headers: {
			"content-type": "text/markdown; charset=utf-8",
			"content-disposition": `attachment; filename="${slugify(record.title)}.md"`,
		},
	});
}
