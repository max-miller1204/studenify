import assert from "node:assert/strict";
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-unreadable-chat-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { chatStore } = await import("../src/store/chats.ts");

const CHATS = path.join(TMP_DATA, "chats");
const BAD_ID = "chat_bad";
const BAD_FILE = path.join(CHATS, `${BAD_ID}.json`);

const goodIds = ["A", "B", "C"].map((title) => chatStore.createChat(title).id).sort();

test.after(() => {
	fs.rmSync(TMP_DATA, { recursive: true, force: true });
});

for (const content of ["null", '"x"', "42", "true", "[]", '{"id":"chat_bad","mess']) {
	test(`a chat file holding ${content} costs only itself`, (t) => {
		t.mock.method(console, "error", () => {});
		fs.writeFileSync(BAD_FILE, content, "utf-8");

		assert.deepEqual(chatStore.listChats().map((chat) => chat.id).sort(), goodIds, "every other chat is still listed");
		assert.equal(chatStore.getChat(BAD_ID), null, "the bad file reads as an absent chat");
		assert.throws(() => chatStore.saveMessages(BAD_ID, []), /Chat not found: chat_bad/, "a save does not overwrite it");

		assert.equal(fs.readFileSync(BAD_FILE, "utf-8"), content, "the bad file is left as it was");
		assert.deepEqual(fs.readdirSync(CHATS).sort(), [...goodIds, BAD_ID].map((id) => `${id}.json`).sort(), "no chat file is moved, added or deleted");
	});
}
