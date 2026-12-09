import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { it } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, ".agents/flows");
const index = fs.readFileSync(path.join(dir, "README.md"), "utf8");
const flowFiles = fs.readdirSync(dir).filter(name => name.endsWith(".md") && name !== "README.md").sort();
const STEPS = "- Steps:";
const STEP = "  <n>. <step>";
const FIELDS = ["- Starts as: ", "- Surface: ", "- Reader: ", "- Code folders: ", STEPS, "- Done when: "];
const VALUE_FIELDS = FIELDS.filter(field => field !== STEPS);

const lineKind = (line: string) => line === STEPS ? STEPS : /^ {2}\d+\. \S/.test(line) ? STEP : VALUE_FIELDS.find(field => line.startsWith(field)) ?? line;
const pathKind = (full: string) => !fs.existsSync(full) ? "missing" : fs.statSync(full).isDirectory() ? "folder" : "file";

it("links every flow file exactly once from the index, and every index link resolves", () => {
	const links = [...index.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map(match => match[1] ?? "").filter(link => !/^[a-z]+:/.test(link));
	for (const link of links) assert.equal(fs.existsSync(path.join(dir, link)), true, `broken link ${link}`);
	const counts = new Map<string, number>();
	for (const link of links) counts.set(link, (counts.get(link) ?? 0) + 1);
	assert.deepEqual(flowFiles.map(name => [name, counts.get(name) ?? 0]), flowFiles.map(name => [name, 1]));
});

for (const name of flowFiles) {
	it(`${name} follows the flow map format`, () => {
		const [heading = "", blank, ...body] = fs.readFileSync(path.join(dir, name), "utf8").trimEnd().split(/\r?\n/);
		const id = name.slice(0, -".md".length);
		assert.match(id, /^[a-z0-9-]+\.[a-z0-9-]+$/);
		assert.match(heading, new RegExp(`^## ${id.replace(".", "\\.")}: \\S`));
		assert.equal(blank, "");
		const kinds = body.map(lineKind);
		const steps = body.filter(line => lineKind(line) === STEP);
		assert.notEqual(steps.length, 0);
		assert.deepEqual(kinds, [...FIELDS.slice(0, -1), ...steps.map(() => STEP), "- Done when: "]);
		assert.deepEqual(steps.map(line => /^ {2}(\d+)\. /.exec(line)?.[1] ?? line), steps.map((_, i) => String(i + 1)));
		const field = (prefix: string) => body.find(line => line.startsWith(prefix))?.slice(prefix.length) ?? "";
		assert.match(field("- Starts as: "), /^(?:not paired|paired), (?:empty|with data)(?:$|[;( ])/);
		const folders = [...field("- Code folders: ").matchAll(/`([^`]+)`/g)].map(match => match[1] ?? "");
		assert.notEqual(folders.length, 0);
		for (const folder of folders) assert.deepEqual([folder, pathKind(path.join(root, folder))], [folder, folder.endsWith("/") ? "folder" : "file"]);
	});
}
