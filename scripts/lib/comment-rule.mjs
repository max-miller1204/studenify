import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { PLUGIN_SDK_ENTRIES } from "./plugin-sdk.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");

export const MESSAGE = "Comments are banned in this repo. Put the why in the PR description or the Spec issue.";

const SOURCE = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts|css)$/;
const SKIPPED = /(?:^|\/)(?:node_modules|vendor|dist|\.sdk)\//;
const TYPE_TAG_FILE = /\.(?:js|cjs|mjs)$/;

const TS_EXPECT_ERROR = /^(?:\/\/[ \t]*@ts-expect-error[ \t]*|\/\*[ \t]*@ts-expect-error[ \t]*\*\/)$/;
const BUNDLER_HINT = /^\/\*[ \t]*(?:turbopackIgnore: true|webpackIgnore: true|[#@]__PURE__)[ \t]*\*\/$/;
const RULE = String.raw`@?[\w-]+(?:\/[\w-]+)*`;
const RULES = String.raw`${RULE}(?:[ \t]*,[ \t]*${RULE})*`;
const ESLINT_LINE = new RegExp(String.raw`^\/\/[ \t]*eslint-disable(?:-next)?-line[ \t]+${RULES}[ \t]*$`);
const ESLINT_BLOCK = new RegExp(String.raw`^\/\*[ \t]*eslint-(?:disable|enable|disable-line|disable-next-line)[ \t]+${RULES}[ \t]*\*\/$`);
const MIT_HEADER = /^\/\/ (?:Ported from|Adapted from|Modeled on|Vendored from) \S.*\. MIT License, Copyright \(c\) \S.*\. See THIRD_PARTY_NOTICES\.md\.$/;

const DOC_KINDS = new Set([
	ts.SyntaxKind.TypeAliasDeclaration, ts.SyntaxKind.InterfaceDeclaration, ts.SyntaxKind.EnumDeclaration, ts.SyntaxKind.EnumMember,
	ts.SyntaxKind.ClassDeclaration, ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.VariableStatement,
	ts.SyntaxKind.PropertySignature, ts.SyntaxKind.MethodSignature, ts.SyntaxKind.PropertyDeclaration, ts.SyntaxKind.MethodDeclaration,
	ts.SyntaxKind.CallSignature, ts.SyntaxKind.ConstructSignature, ts.SyntaxKind.IndexSignature,
	ts.SyntaxKind.GetAccessor, ts.SyntaxKind.SetAccessor, ts.SyntaxKind.Constructor,
]);

export function isOwned(relPath) {
	if (typeof relPath !== "string" || !relPath) return false;
	const file = path.posix.normalize(relPath.replaceAll("\\", "/"));
	if (path.posix.isAbsolute(file) || file === ".." || file.startsWith("../")) return false;
	return SOURCE.test(file) && !SKIPPED.test(file) && file !== "next-env.d.ts" && !file.startsWith(".github/");
}

export function ownedFiles(root) {
	return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(isOwned);
}

function scriptKind(file) {
	if (file.endsWith(".tsx")) return ts.ScriptKind.TSX;
	if (/\.(?:jsx|js|mjs|cjs)$/.test(file)) return ts.ScriptKind.JSX;
	return ts.ScriptKind.TS;
}

function cssComments(text) {
	const ranges = [];
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === '"' || c === "'") {
			i++;
			while (i < text.length && text[i] !== c && text[i] !== "\n") { if (text[i] === "\\") i++; i++; }
			continue;
		}
		if (c === "/" && text[i + 1] === "*") {
			const close = text.indexOf("*/", i + 2), end = close < 0 ? text.length : close + 2;
			ranges.push({ pos: i, end });
			i = end - 1;
		}
	}
	return ranges;
}

function scriptComments(source) {
	const text = source.text, found = new Map(), jsxText = [];
	const add = ranges => { for (const range of ranges ?? []) if (!found.has(range.pos)) found.set(range.pos, { pos: range.pos, end: range.end }); };
	const visit = node => {
		if (node.kind === ts.SyntaxKind.JSDoc) return;
		if (node.kind === ts.SyntaxKind.JsxText) jsxText.push(node);
		if (node.getChildCount(source) === 0) {
			add(ts.getLeadingCommentRanges(text, node.pos));
			add(ts.getTrailingCommentRanges(text, node.end));
		}
		if (node.kind === ts.SyntaxKind.JsxExpression && !node.expression) {
			const offset = text.slice(node.pos, node.end).indexOf("/*");
			if (offset >= 0) add(ts.getLeadingCommentRanges(text, node.pos + offset));
		}
		for (const child of node.getChildren(source)) visit(child);
	};
	visit(source);
	add(ts.getLeadingCommentRanges(text, source.endOfFileToken.pos));
	const ranges = [...found.values()].filter(range => !jsxText.some(node => range.pos >= node.pos && range.pos < node.end)).sort((a, b) => a.pos - b.pos);
	const result = [];
	for (const range of ranges) if (!result.length || range.pos >= result.at(-1).end) result.push(range);
	return result;
}

export function findComments(file, text) {
	if (file.endsWith(".css")) return cssComments(text);
	return scriptComments(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file)));
}

function insideFunctionBody(node) {
	for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
		if (ts.isFunctionLike(parent) && parent.body === child) return true;
	}
	return false;
}

function sdkDocPositions(source) {
	const positions = new Set();
	const visit = node => {
		if (node.jsDoc && DOC_KINDS.has(node.kind) && !insideFunctionBody(node)) {
			const topLevel = node.kind !== ts.SyntaxKind.VariableStatement || ts.isSourceFile(node.parent) || ts.isModuleBlock(node.parent);
			if (topLevel) for (const doc of node.jsDoc) positions.add(doc.pos);
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return positions;
}

function headerStart(text) {
	const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	if (!text.startsWith("#!", start)) return start;
	const newline = text.indexOf("\n", start);
	return newline < 0 ? -1 : newline + 1;
}

export function typeTagsOnly(body) {
	if (!body.startsWith("/**") || !body.endsWith("*/") || body.length < 5) return false;
	const s = body.slice(3, -2).split("\n").map((line, index) => index === 0 ? line : line.replace(/^[ \t]*\*?/, "")).join("\n");
	let i = 0, tags = 0;
	const skipSpace = () => { while (i < s.length && /\s/.test(s[i])) i++; };
	const balanced = (open, close, multiline) => {
		if (s[i] !== open) return null;
		const start = i;
		for (let depth = 0; i < s.length; i++) {
			if (!multiline && s[i] === "\n") return null;
			if (s[i] === open) depth++;
			else if (s[i] === close && --depth === 0) return s.slice(start, ++i);
		}
		return null;
	};
	skipSpace();
	while (i < s.length) {
		const tag = /^@(type|param|returns?|typedef|template)(?![\w$-])/.exec(s.slice(i));
		if (!tag) return false;
		i += tag[0].length;
		tags++;
		skipSpace();
		let typed = false;
		if (s[i] === "{") {
			if (balanced("{", "}", true) === null) return false;
			typed = true;
			skipSpace();
		}
		const kind = tag[1];
		if ((kind === "type" || kind.startsWith("return")) && !typed) return false;
		if (kind === "param" || kind === "typedef") {
			if (s[i] === "[") {
				const name = balanced("[", "]", false);
				if (name === null || !/^\[[\w$]+(?:\.[\w$]+)*(?:=[^\n]*)?\]$/.test(name)) return false;
			} else {
				const name = /^[\w$]+(?:\.[\w$]+)*/.exec(s.slice(i));
				if (!name) return false;
				i += name[0].length;
			}
			skipSpace();
		}
		if (kind === "template") {
			const names = /^[\w$]+(?:[ \t]*,[ \t]*[\w$]+)*/.exec(s.slice(i));
			if (!names) return false;
			i += names[0].length;
			skipSpace();
		}
		if (i < s.length && s[i] !== "@") return false;
	}
	return tags > 0;
}

function compilerOptions(root) {
	const fallback = { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, noEmit: true };
	const configPath = path.join(root, "tsconfig.json");
	if (!fs.existsSync(configPath)) return fallback;
	const config = ts.readConfigFile(configPath, ts.sys.readFile);
	if (config.error) return fallback;
	return ts.parseJsonConfigFileContent(config.config, { ...ts.sys, readDirectory: () => [] }, root).options;
}

export function pluginSdkSources(root) {
	const options = compilerOptions(root), sources = new Set(), queue = [];
	const visit = file => { if (!sources.has(file) && fs.existsSync(path.join(root, file))) { sources.add(file); queue.push(file); } };
	PLUGIN_SDK_ENTRIES.forEach(visit);
	while (queue.length) {
		const file = queue.shift(), absolute = path.join(root, file);
		const info = ts.preProcessFile(fs.readFileSync(absolute, "utf8"), true, true);
		for (const reference of [...info.importedFiles, ...info.referencedFiles]) {
			const resolved = ts.resolveModuleName(reference.fileName, absolute, options, ts.sys).resolvedModule;
			let target = resolved && !resolved.isExternalLibraryImport ? resolved.resolvedFileName : null;
			if (!target && reference.fileName.startsWith(".")) target = path.resolve(path.dirname(absolute), reference.fileName);
			if (!target) continue;
			const relative = path.relative(root, target).replaceAll(path.sep, "/");
			if (relative.startsWith("../") || path.isAbsolute(relative) || relative.split("/").includes("node_modules")) continue;
			if (fs.existsSync(target) && fs.statSync(target).isFile()) visit(relative);
		}
	}
	return sources;
}

export function createCommentRule(root) {
	let sdk = null;
	const sdkSources = () => (sdk ??= pluginSdkSources(root));
	function violations(relPath, text) {
		const file = relPath.replaceAll("\\", "/");
		const css = file.endsWith(".css");
		const source = css ? null : ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
		const comments = css ? cssComments(text) : scriptComments(source);
		let docs = null;
		const allowed = range => {
			if (css) return false;
			const body = text.slice(range.pos, range.end);
			if (TS_EXPECT_ERROR.test(body) || BUNDLER_HINT.test(body) || ESLINT_LINE.test(body) || ESLINT_BLOCK.test(body)) return true;
			if (range.pos === headerStart(text) && MIT_HEADER.test(body)) return true;
			if (!body.startsWith("/**") || body.startsWith("/**/")) return false;
			if (TYPE_TAG_FILE.test(file) && typeTagsOnly(body)) return true;
			if (!sdkSources().has(file)) return false;
			docs ??= sdkDocPositions(source);
			return docs.has(range.pos);
		};
		const lineStarts = [0];
		for (let index = 0; index < text.length; index++) if (text[index] === "\n") lineStarts.push(index + 1);
		const locate = pos => {
			let low = 0, high = lineStarts.length - 1;
			while (low < high) { const mid = (low + high + 1) >> 1; if (lineStarts[mid] <= pos) low = mid; else high = mid - 1; }
			return { line: low + 1, column: pos - lineStarts[low] + 1 };
		};
		return comments.filter(range => !allowed(range)).map(range => ({ file, ...locate(range.pos), pos: range.pos, end: range.end, text: text.slice(range.pos, range.end) }));
	}
	return { violations };
}

export function normalizeComment(text) {
	return text.replace(/\s+/g, " ").trim();
}

export function formatViolation(violation) {
	const first = violation.text.split("\n")[0].trim();
	const start = first.length > 60 ? first.slice(0, 57) + "..." : first;
	return `${violation.file}:${violation.line}:${violation.column} ${JSON.stringify(start)} ${MESSAGE}`;
}
