import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { it } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, ".agents/flows");
const index = fs.readFileSync(path.join(dir, "README.md"), "utf8");
const flowFiles = fs.readdirSync(dir).filter(name => name.endsWith(".md") && name !== "README.md").sort();
const FIELDS = ["- Starts as: ", "- Surface: ", "- Reader: ", "- Code folders: ", "- Steps:", "- Done when: "];

it("links every flow file exactly once from the index, and every index link resolves", () => {
	const links = [...index.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map(match => match[1]).filter(link => !/^[a-z]+:/.test(link));
	for (const link of links) assert.equal(fs.existsSync(path.join(dir, link)), true, `broken link ${link}`);
	const counts = new Map<string, number>();
	for (const link of links) counts.set(link, (counts.get(link) ?? 0) + 1);
	assert.deepEqual(flowFiles.map(name => [name, counts.get(name) ?? 0]), flowFiles.map(name => [name, 1]));
});

for (const name of flowFiles) {
	it(`${name} follows the flow map format`, () => {
		const lines = fs.readFileSync(path.join(dir, name), "utf8").trimEnd().split("\n");
		const id = name.slice(0, -".md".length);
		assert.match(id, /^[a-z0-9-]+\.[a-z0-9-]+$/);
		assert.match(lines[0], new RegExp(`^## ${id.replace(".", "\\.")}: \\S`));
		assert.equal(lines[1], "");
		const fields = lines.slice(2).filter(line => line.startsWith("- "));
		assert.deepEqual(fields.map(line => FIELDS.find(field => line.startsWith(field)) ?? line), FIELDS);
		const stepsAt = lines.indexOf("- Steps:"), doneAt = lines.findIndex(line => line.startsWith("- Done when: "));
		const steps = lines.slice(stepsAt + 1, doneAt);
		assert.notEqual(steps.length, 0);
		assert.deepEqual(steps.map((line, i) => line.startsWith(`  ${i + 1}. `)), steps.map(() => true));
		assert.equal(lines.length, doneAt + 1);
		const field = (prefix: string) => fields.find(line => line.startsWith(prefix))?.slice(prefix.length) ?? "";
		assert.match(field("- Starts as: "), /^(?:not paired|paired), (?:empty|with data)(?:$|[;( ])/);
		const folders = [...field("- Code folders: ").matchAll(/`([^`]+)`/g)].map(match => match[1]);
		assert.notEqual(folders.length, 0);
		for (const folder of folders) {
			const full = path.join(root, folder);
			assert.equal(fs.existsSync(full) && fs.statSync(full).isDirectory() === folder.endsWith("/"), true, `${folder} is not a ${folder.endsWith("/") ? "folder" : "file"}`);
		}
	});
}
