import { defineConfig, globalIgnores } from "eslint/config";
import nextPlugin from "@next/eslint-plugin-next";
import tsParser from "@typescript-eslint/parser";
import importPlugin from "eslint-plugin-import";
import studenifyPlugin, { BROWSER_IMPORT_MESSAGE } from "./eslint-rules/index.mjs";

const BROWSER_SOURCES = ["components", "lib", "app", "src/core", "src/client-protocol"].map(dir => `${dir}/**/*.{js,mjs,ts,tsx}`);
const TEST_SOURCES = ["**/tests/**/*.{js,mjs,cjs,ts,tsx}", "**/*.test.{js,mjs,cjs,ts,tsx}"];

export default defineConfig([
	globalIgnores([".next/**", "node_modules/**", "data/**", "next-env.d.ts", "scripts/**", "electron/**", "dist/**"]),
	{
		plugins: { studenify: studenifyPlugin },
	},
	{
		files: ["**/*.{js,mjs,ts,tsx}"],
		languageOptions: {
			parser: tsParser,
			parserOptions: { ecmaVersion: "latest", sourceType: "module" },
		},
		plugins: { "@next/next": nextPlugin, import: importPlugin },
		settings: {
			"import/resolver": { typescript: { alwaysTryTypes: true } },
		},
		rules: {
			...nextPlugin.configs.recommended.rules,
			"studenify/no-json-cast": "error",
			"import/no-restricted-paths": [
				"error",
				{
					basePath: import.meta.dirname,
					zones: [
						{
							target: "./components",
							from: "./src",
							except: ["./core/index.ts", "./core/plan-layout.ts"],
							message:
								"Browser shell imports ONLY the pure core barrel: `from \"@/src/core\"` (architecture: docs/architecture.md).",
						},
						{
							target: "./app",
							from: "./src",
							except: ["./core/index.ts", "./server/index.ts"],
							message:
								"app/ (transport + server components) imports ONLY the barrels: `@/src/core` and `@/src/server` (architecture: docs/architecture.md).",
						},
						{
							target: "./src/core",
							from: ["./src/agent", "./src/server", "./src/store"],
							message:
								"Pure core never imports IO layers (agent/server/store): adapters implement core/ports.ts, and the composition root (src/server/stores.ts) passes them in (architecture: docs/architecture.md).",
						},
						{
							target: "./src/agent",
							from: ["./src/server", "./src/store"],
							message:
								"The agent layer receives its dependencies (storage ports via factories/closures) — it never imports the server layer or store adapters (architecture: docs/architecture.md).",
						},
						{
							target: ["./lib", "./src/client-protocol"],
							from: ["./src/server", "./src/agent", "./src/store"],
							message: BROWSER_IMPORT_MESSAGE,
						},
					],
				},
			],
		},
	},
	{
		files: BROWSER_SOURCES,
		rules: { "studenify/no-react-dom-client": "error" },
	},
	{
		files: TEST_SOURCES,
		rules: { "studenify/exact-assertions": "error" },
	},
	{
		files: ["**/tests/**/*.cjs", "**/*.test.cjs"],
		languageOptions: { ecmaVersion: "latest", sourceType: "commonjs" },
	},
]);
