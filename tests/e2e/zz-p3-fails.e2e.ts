import { test } from "@e2e-dev/web";
import { expect } from "e2e";

test("P3 throwaway: always fails", async () => {
	expect(1).toBe(2);
});
