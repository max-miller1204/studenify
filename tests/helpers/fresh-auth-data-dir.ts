import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const created = fs.mkdtempSync(path.join(os.tmpdir(), "lh-auth-test-"));
process.env.LH_DATA_DIR = created;
process.env.LH_AUTH_FILE = path.join(created, "auth.json");
process.on("exit", () => {
	try { fs.rmSync(created, { recursive: true, force: true }); } catch { }
});
