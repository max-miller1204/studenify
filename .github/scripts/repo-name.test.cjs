// This repo is max-miller1204/studenify. It started as a repo whose name is OLD below (spelled
// in two parts, so this file is not a hit itself), and that repo goes away. Every tracked file that
// still names the old repo must be covered by an allowlist entry with a reason; anything else,
// such as a new link to the old repo in a living doc, fails. An entry that covers nothing fails
// too, so the list only holds what is still true.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const OLD = "learnharness" + "-nightly";
const old = (pattern) => new RegExp(pattern.replaceAll("OLD", OLD), "g");
/** The desktop app's product name, in its own case (also spelled in parts). */
const PRODUCT = "Learn" + "Harness-Nightly";
/** The installers' file names, `<PRODUCT>-<version>...`. A repo name, as a path segment or a quoted
 *  repo root (`.../<PRODUCT>/...`, `"owner/<PRODUCT>"`), is never followed by `-`, so it is never covered. */
const installerName = () => new RegExp(String.raw`(?<![\w-])${PRODUCT}(?=-)`, "g");
const installerNameReason = "The desktop installers' file names (electron-builder's artifactName), from the app's product name, kept until the rebrand spec.";

/**
 * Each entry covers the occurrences its `pattern` matches in one file (`path`) or under a folder
 * (`prefix`). A line passes when no occurrence of the old name, in any case, is left after every
 * matching entry's pattern (case as written) is removed from it, so a new old-repo URL on a
 * covered line still fails.
 */
const ALLOWLIST = [
	{
		path: "selfhost/tests/preview.test.ts",
		pattern: old(String.raw`OLD-bot\[bot\]`),
		reason: "The fork-bot GitHub App's login. The App keeps its name; only the repo moved.",
	},
	{
		path: "electron-builder.yml",
		pattern: old(String.raw`^  (name: OLD|desktopName: OLD\.desktop)$`),
		reason: "The desktop app's packaged name: the Windows install folder, the updater cache folder and the Linux executable. Renaming it is the app rebrand, which has its own spec.",
	},
	{
		path: "tests/desktop-platform.test.ts",
		pattern: old(String.raw`"OLD(-updater)?"`),
		reason: "Pins the desktop app's packaged name from electron-builder.yml.",
	},
	{
		path: ".github/workflows/nightly-desktop.yml",
		pattern: old(String.raw`(Programs[\\/]|linux-unpacked/)OLD\b`),
		reason: "The installed and unpacked desktop app's paths, built from its packaged name.",
	},
	{
		path: "docs/desktop-release.md",
		pattern: old(String.raw`\x60OLD\.desktop\x60`),
		reason: "Documents the desktop app's packaged Linux desktop entry.",
	},
	{ path: "electron-builder.yml", pattern: installerName(), reason: installerNameReason },
	{ path: "scripts/verify-release.ts", pattern: installerName(), reason: `${installerNameReason} The release gate checks them.` },
	{
		path: "scripts/verify-release.ts",
		pattern: new RegExp(String.raw`^const ARTIFACT_PREFIX = "${PRODUCT}";$`, "g"),
		reason: "The release gate's installer name prefix, the bare product name those file names start with.",
	},
	{ path: "tests/verify-release.test.ts", pattern: installerName(), reason: "Fixture asset names for the release gate's tests." },
	{ path: "tests/nightly-updater.test.ts", pattern: installerName(), reason: "Fixture installer names for the desktop updater's tests." },
	{
		prefix: "docs/specs/",
		pattern: old("OLD"),
		reason: "Specs of shipped work are history: they name the repo and the issues of their time.",
	},
	{
		prefix: "docs/decisions/",
		pattern: old("OLD"),
		reason: "Decision records are history: they link the specs they were decided in.",
	},
];

const covers = (entry, file) => (entry.path ? file === entry.path : file.startsWith(entry.prefix));
/** The old name in any case: GitHub matches owner and repo names case-insensitively. */
const namesOld = (text) => text.toLowerCase().includes(OLD);

/** Every occurrence the allowlist does not cover, and the entries that covered nothing. */
function scan(files, allowlist) {
	const used = new Set();
	const hits = [];
	for (const { file, text } of files) {
		if (namesOld(file)) hits.push(`${file} (the path)`);
		if (!namesOld(text)) continue;
		const entries = allowlist.filter((entry) => covers(entry, file));
		text.split("\n").forEach((line, index) => {
			if (!namesOld(line)) return;
			let rest = line;
			for (const entry of entries) {
				const stripped = rest.replace(entry.pattern, "");
				if (stripped !== rest) used.add(entry);
				rest = stripped;
			}
			if (namesOld(rest)) hits.push(`${file}:${index + 1}: ${line.trim()}`);
		});
	}
	const stale = allowlist.filter((entry) => !used.has(entry)).map((entry) => entry.path ?? entry.prefix);
	return { hits, stale };
}

function trackedFiles() {
	const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
	const names = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
	const files = [];
	for (const file of names) {
		const full = path.join(root, file);
		let stat;
		try {
			stat = fs.lstatSync(full);
		} catch {
			continue; // deleted in the working tree
		}
		if (!stat.isFile()) {
			files.push({ file, text: "" });
			continue;
		}
		const bytes = fs.readFileSync(full);
		// Text only: a NUL byte in the first 8 KiB marks a binary file, as git decides.
		files.push({ file, text: bytes.subarray(0, 8192).includes(0) ? "" : bytes.toString("utf8") });
	}
	return files;
}

test("every tracked file names studenify, except the allowlisted uses of the old name", () => {
	for (const entry of ALLOWLIST) assert.ok(entry.reason && (entry.path || entry.prefix) && entry.pattern.global, JSON.stringify(entry));
	const { hits, stale } = scan(trackedFiles(), ALLOWLIST);
	assert.deepEqual(hits, [], `These lines name ${OLD}, which is not this repo. Name max-miller1204/studenify, describe a linked issue in words, or add an allowlist entry with a reason in ${path.basename(__filename)}.`);
	assert.deepEqual(stale, [], "These allowlist entries cover nothing any more; remove them.");
});

test("an old-repo link fails in any case, even on a line or in a file the allowlist covers", () => {
	const url = `https://github.com/max-miller1204/${OLD}/issues/1`;
	const files = [
		{ file: "electron-builder.yml", text: `  name: ${OLD}\n  artifactName: "${PRODUCT}-\${version}.\${ext}"\n  # see ${url}\n  # see https://github.com/Max-Miller1204/${PRODUCT}/issues/2\n` },
		{ file: "selfhost/tests/preview.test.ts", text: `"${OLD}-bot[bot]" ${url}\n` },
		{ file: "docs/self-hosting.md", text: `curl -fsSL https://github.com/max-miller1204/${OLD}/releases/download/nightly/install.sh\n` },
		{ file: "README.md", text: `https://github.com/max-miller1204/${OLD.toUpperCase()}/issues/3\n` },
		{ file: "tests/nightly-updater.test.ts", text: `\`\${root}v1/${PRODUCT}-1.exe\`\n	repo: "https://github.com/max-miller1204/${PRODUCT}",\n` },
		{ file: "scripts/verify-release.ts", text: `const ARTIFACT_PREFIX = "${PRODUCT}";\nconst REPO = "max-miller1204/${PRODUCT}";\nconst NAME = "${PRODUCT}";\n *     dmg    ${PRODUCT}-<v>-arm64.dmg\n` },
		{ file: "docs/specs/x.md", text: `${url}\n` },
	];
	const allowlist = ALLOWLIST.filter((entry) => ["electron-builder.yml", "selfhost/tests/preview.test.ts", "tests/nightly-updater.test.ts", "scripts/verify-release.ts", "docs/specs/"].includes(entry.path ?? entry.prefix));
	const { hits, stale } = scan(files, allowlist);
	assert.deepEqual(hits.map((hit) => hit.split(": ")[0]), [
		"electron-builder.yml:3", "electron-builder.yml:4", "selfhost/tests/preview.test.ts:1", "docs/self-hosting.md:1", "README.md:1",
		"tests/nightly-updater.test.ts:2", "scripts/verify-release.ts:2", "scripts/verify-release.ts:3",
	]);
	assert.deepEqual(stale, []);
});

test("an allowlist entry that covers nothing is reported as stale", () => {
	const { hits, stale } = scan([{ file: "README.md", text: "studenify\n" }], ALLOWLIST.slice(0, 1));
	assert.deepEqual(hits, []);
	assert.deepEqual(stale, ["selfhost/tests/preview.test.ts"]);
});
