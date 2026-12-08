import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { MESSAGE, isOwned } from "./comment-scope.mjs";
import { PLUGIN_SDK_COMPILER_OPTIONS, PLUGIN_SDK_ENTRIES, docText, pluginApiDeclarations, pluginSdkIndex, printedDocs } from "./plugin-sdk.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");

export { MESSAGE, isOwned };

const TYPE_TAG_FILE = /\.(?:js|cjs|mjs)$/;

const TS_EXPECT_ERROR = /^(?:\/\/[ \t]*@ts-expect-error[ \t]*|\/\*[ \t]*@ts-expect-error[ \t]*\*\/)$/;
const BUNDLER_HINT = /^\/\*[ \t]*(?:turbopackIgnore: true|webpackIgnore: true|[#@]__PURE__)[ \t]*\*\/$/;
const RULE = String.raw`@?\w[\w-]*(?:\/[\w-]+)*`;
const RULES = String.raw`${RULE}(?:[ \t]*,[ \t]*${RULE})*`;
const SPACED_RULES = String.raw`${RULE}(?:\s*,\s*${RULE})*`;
const ESLINT_LINE = new RegExp(String.raw`^\/\/[ \t]*eslint-disable(?:-next)?-line[ \t]+${RULES}[ \t]*$`);
const ESLINT_BLOCK = new RegExp(String.raw`^\/\*\s*eslint-(?:disable|enable|disable-next-line)\s+${SPACED_RULES}\s*\*\/$`);
const ESLINT_BLOCK_LINE = new RegExp(String.raw`^\/\*[ \t]*eslint-disable-line[ \t]+${RULES}[ \t]*\*\/$`);
const MIT_HEADER = /^\/\/ (?:Ported from|Adapted from|Modeled on|Vendored from) \S.*\. MIT License, Copyright \(c\) \S.*\. See THIRD_PARTY_NOTICES\.md\.$/;

export function ownedFiles(root) {
	return [...new Set(execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0"))].filter(isOwned);
}

function scriptKind(file) {
	if (file.endsWith(".tsx")) return ts.ScriptKind.TSX;
	if (/\.(?:jsx|js|mjs|cjs)$/.test(file)) return ts.ScriptKind.JSX;
	return ts.ScriptKind.TS;
}

const CSS_SPACE = /[ \t\n\r\f]/;

function cssComments(text) {
	const ranges = [], n = text.length;
	const escape = i => text[i] === "\\" && i + 1 < n && !/[\n\r\f]/.test(text[i + 1]);
	const name = i => i < n && (/[\w-]/.test(text[i]) || text.charCodeAt(i) >= 0x80);
	const string = i => {
		const quote = text[i++];
		while (i < n) {
			const c = text[i];
			if (c === quote) return i + 1;
			if (c === "\n" || c === "\r" || c === "\f") return i;
			i += c === "\\" ? (text.startsWith("\r\n", i + 1) ? 3 : 2) : 1;
		}
		return n;
	};
	let i = 0;
	while (i < n) {
		const c = text[i];
		if (c === "/" && text[i + 1] === "*") {
			const close = text.indexOf("*/", i + 2), end = close < 0 ? n : close + 2;
			ranges.push({ pos: i, end });
			i = end;
		} else if (c === '"' || c === "'") i = string(i);
		else if (name(i) || escape(i)) {
			const start = i;
			while (i < n) if (escape(i)) i += 2; else if (name(i)) i++; else break;
			if (text[i] !== "(" || text.slice(start, i).toLowerCase() !== "url" || text[start - 1] === "#" || text[start - 1] === "@") continue;
			let j = i + 1;
			while (j < n && CSS_SPACE.test(text[j])) j++;
			if (text[j] === '"' || text[j] === "'") { i++; continue; }
			while (j < n && text[j] !== ")") j += escape(j) ? 2 : 1;
			i = Math.min(j + 1, n);
		} else i++;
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

function headerStart(text) {
	const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	if (!text.startsWith("#!", start)) return start;
	const newline = text.indexOf("\n", start);
	return newline < 0 ? -1 : newline + 1;
}

export function typeTagsOnly(body) {
	if (!body.startsWith("/**") || body.startsWith("/**/") || !body.endsWith("*/")) return false;
	const parsed = ts.parseIsolatedJSDocComment(body);
	if (!parsed || parsed.diagnostics.length || docText(parsed.jsDoc) || !parsed.jsDoc.tags?.length) return false;
	return parsed.jsDoc.tags.every(typeTag);
}

function nestedTags(expression) {
	const literal = ts.isJSDocTypeLiteral(expression) ? expression : expression.type && ts.isJSDocTypeLiteral(expression.type) ? expression.type : null;
	return literal?.jsDocPropertyTags ?? [];
}

function typeTag(tag) {
	if (docText(tag)) return false;
	if (ts.isJSDocTypeTag(tag) || ts.isJSDocReturnTag(tag)) return !!tag.typeExpression;
	if (ts.isJSDocParameterTag(tag) || ts.isJSDocTypedefTag(tag)) return !!tag.typeExpression && nestedTags(tag.typeExpression).every(typeTag);
	return ts.isJSDocTemplateTag(tag) && tag.typeParameters.length > 0;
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

export function lineLocator(text) {
	const lineStarts = [0];
	for (let index = 0; index < text.length; index++) if (text[index] === "\n") lineStarts.push(index + 1);
	return pos => {
		let low = 0, high = lineStarts.length - 1;
		while (low < high) { const mid = (low + high + 1) >> 1; if (lineStarts[mid] <= pos) low = mid; else high = mid - 1; }
		return { line: low + 1, column: pos - lineStarts[low] + 1 };
	};
}

function pathName(node) {
	if (ts.isCallSignatureDeclaration(node)) return "[call]";
	if (ts.isConstructSignatureDeclaration(node)) return "[new]";
	if (ts.isIndexSignatureDeclaration(node)) return "[index]";
	const name = node.name;
	if (!name) return null;
	if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
	return ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name) ? "[pattern]" : name.getText();
}

function docPath(host) {
	const names = [];
	for (let node = host; node && !ts.isSourceFile(node); node = node.parent) {
		const name = pathName(node);
		if (name !== null) names.unshift(name);
	}
	return names.join("\0");
}

const docKey = (host, body) => `${host.kind}\0${docPath(host)}\0${normalizeComment(body)}`;

function docHosts(source) {
	const hosts = new Map();
	const visit = node => {
		for (const doc of node.jsDoc ?? []) hosts.set(doc.pos, node);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return hosts;
}

function printedSdkDocs(root, read, parsed, overlay) {
	const { options } = ts.convertCompilerOptionsFromJson(PLUGIN_SDK_COMPILER_OPTIONS, root);
	const outDir = path.join(root, ".comment-rule-sdk");
	const compilerOptions = { ...options, rootDir: root, outDir };
	const host = ts.createCompilerHost(compilerOptions, true);
	const relative = filename => path.relative(root, filename).replaceAll(path.sep, "/");
	const textOf = filename => {
		const file = relative(path.resolve(filename));
		if (overlay && file === overlay.file) return overlay.text;
		return file.startsWith("../") || path.isAbsolute(file) ? undefined : read(file) ?? undefined;
	};
	const readFile = host.readFile, getSourceFile = host.getSourceFile;
	host.readFile = filename => textOf(filename) ?? readFile(filename);
	host.getSourceFile = (filename, languageVersion, ...rest) => {
		const text = textOf(filename), key = path.resolve(filename);
		if (text !== undefined && overlay && relative(key) === overlay.file) return ts.createSourceFile(filename, text, languageVersion, true);
		if (!parsed.has(key)) parsed.set(key, text === undefined ? getSourceFile(filename, languageVersion, ...rest) : ts.createSourceFile(filename, text, languageVersion, true));
		return parsed.get(key);
	};
	const entries = PLUGIN_SDK_ENTRIES.filter(entry => read(entry) != null);
	const program = ts.createProgram(entries.map(entry => path.join(root, entry)), compilerOptions, host);
	const sources = new Map([[path.join(outDir, "index.d.ts"), pluginSdkIndex(entries)]]), origins = new Map();
	program.emit(undefined, (filename, text, _bom, _onError, from) => {
		sources.set(path.resolve(filename), text);
		if (from?.length === 1) origins.set(path.resolve(filename), relative(path.resolve(from[0].fileName)));
	}, undefined, true);
	const printed = new Map();
	for (const entry of pluginApiDeclarations(outDir, sources).entries.values()) {
		const file = origins.get(path.resolve(entry.node.getSourceFile().fileName));
		if (!file) continue;
		if (!printed.has(file)) printed.set(file, new Set());
		for (const { host, doc } of printedDocs(entry)) printed.get(file).add(docKey(host, doc.getSourceFile().text.slice(doc.pos, doc.end)));
	}
	return printed;
}

export function createCommentRule(root, { readFile } = {}) {
	let sdk = null, base = null, last = null;
	const parsed = new Map();
	const sdkSources = () => (sdk ??= pluginSdkSources(root));
	const read = file => {
		const given = readFile?.(file);
		if (given != null) return given;
		const absolute = path.join(root, file);
		return fs.statSync(absolute, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(absolute, "utf8") : null;
	};
	const printed = (file, text) => {
		if (text === read(file)) return (base ??= printedSdkDocs(root, read, parsed, null));
		if (last?.file !== file || last.text !== text) last = { file, text, docs: printedSdkDocs(root, read, parsed, { file, text }) };
		return last.docs;
	};
	function violations(relPath, text) {
		const file = relPath.replaceAll("\\", "/");
		const css = file.endsWith(".css");
		const source = css ? null : ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
		const comments = css ? cssComments(text) : scriptComments(source);
		let hosts = null, docs = null;
		const allowed = range => {
			if (css) return false;
			const body = text.slice(range.pos, range.end);
			if (TS_EXPECT_ERROR.test(body) || BUNDLER_HINT.test(body) || ESLINT_LINE.test(body) || ESLINT_BLOCK.test(body) || ESLINT_BLOCK_LINE.test(body)) return true;
			if (range.pos === headerStart(text) && MIT_HEADER.test(body)) return true;
			if (!body.startsWith("/**") || body.startsWith("/**/")) return false;
			if (TYPE_TAG_FILE.test(file) && typeTagsOnly(body)) return true;
			if (!sdkSources().has(file)) return false;
			hosts ??= docHosts(source);
			const host = hosts.get(range.pos);
			if (!host) return false;
			docs ??= printed(file, text).get(file) ?? new Set();
			return docs.has(docKey(host, body));
		};
		const locate = lineLocator(text);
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
