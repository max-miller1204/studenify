import * as path from "node:path";

export const MESSAGE = "Comments are banned in this repo. Put the why in the PR description or the Spec issue.";

const SOURCE = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts|css)$/;
const SKIPPED = /(?:^|\/)(?:node_modules|vendor|dist|\.sdk)\//;

export function isOwned(relPath) {
	if (typeof relPath !== "string" || !relPath) return false;
	const file = path.posix.normalize(relPath.replaceAll("\\", "/"));
	if (path.posix.isAbsolute(file) || file === ".." || file.startsWith("../")) return false;
	return SOURCE.test(file) && !SKIPPED.test(file) && file !== "next-env.d.ts" && !file.startsWith(".github/");
}
