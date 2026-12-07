import { expect, secrets, type Screen } from "e2e";

export async function pairWithCode(screen: Screen) {
	const code = screen.getByLabel("Pairing code");
	const pair = screen.getByRole("button", "Pair");
	for (let attempt = 1; ; attempt++) {
		await code.fill(secrets.get("pairing-code"));
		try {
			await expect(pair).toBeEnabled({ timeout: 10_000 });
			break;
		} catch (error) {
			if (attempt >= 5) throw error;
		}
	}
	await pair.click();
}
