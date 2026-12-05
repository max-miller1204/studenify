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
		// letter so "Résumé" slugs to "resume", not "re-sume". Only the marks
		// that accented Latin letters (U+00C0–U+024F, U+1E00–U+1EFF) decompose
		// into: every other mark (a keycap, ℹ️'s variation selector, a vector
		// arrow, a slash or an overline) still separates words below.
		.replace(/(\p{L})[\u0300-\u0304\u0306-\u030C\u030F\u0311\u031B\u0323-\u0328\u032D\u032E\u0330\u0331]+/gu, "$1")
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
