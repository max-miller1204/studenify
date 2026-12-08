import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import fc from "fast-check";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-user-data-property-"));
process.env.LH_DATA_DIR = TMP_DATA;
process.env.LH_AUTH_FILE = path.join(TMP_DATA, "auth.json");

const { SETTINGS_FILE } = await import("../config.ts");
const render = await import("../src/core/render-settings.ts");
const { BACKGROUND_MODEL_ROLES, CACHE_RETENTIONS, sanitizeUserSettings } = await import("../src/core/settings.ts");
const { SEARCH_ENGINES, SUBSCRIPTION_SEARCH_ENGINES } = await import("../src/core/search.ts");
const { COLOR_OVERRIDE_KEYS } = await import("../src/core/themes.ts");
const { readRenderSettings, writeRenderSettings } = await import("../src/store/render-settings.ts");
const { readSettings, writeSettings } = await import("../src/store/settings.ts");

after(() => fs.rmSync(TMP_DATA, { recursive: true, force: true }));

const jsonSafe = (value: unknown): unknown => JSON.parse(JSON.stringify(value) ?? "null");
const optional = { requiredKeys: [] as [] };
const loose = <T>(arbitrary: fc.Arbitrary<T>): fc.Arbitrary<unknown> =>
	fc.oneof({ weight: 5, arbitrary }, { weight: 1, arbitrary: fc.jsonValue({ maxDepth: 2 }) });
const flag = loose(fc.boolean());
const number = fc.oneof(fc.integer(), fc.double());

const stop = (ladder: readonly number[]) =>
	loose(fc.oneof(fc.constantFrom(...ladder), fc.double({ min: (ladder[0] ?? 0) - 1, max: (ladder.at(-1) ?? 0) + 1, noNaN: true }), number));
const within = (min: number, max: number) => loose(fc.oneof(fc.double({ min: min - 1, max: max + 1, noNaN: true }), number));

const renderRecord = fc.record({
	sizeUnits: loose(fc.constantFrom("world", "screen")),
	nodeSize: stop(render.NODE_SIZE_LADDER),
	edgeWidth: stop(render.EDGE_WIDTH_LADDER),
	arrowLength: stop(render.ARROW_LENGTH_LADDER),
	labelZoom: stop(render.LABEL_ZOOM_LADDER),
	labelSize: stop(render.LABEL_SIZE_LADDER),
	clusterLabels: flag,
	clusterLabelSize: stop(render.CLUSTER_LABEL_SIZE_LADDER),
	regions: loose(fc.record({
		dilation: stop(render.REGION_DILATION_LADDER),
		blur: stop(render.REGION_BLUR_LADDER),
		bitmap: loose(fc.oneof(fc.constantFrom(...render.REGION_BITMAP_OPTIONS), number)),
		edgeAlpha: stop(render.REGION_EDGE_ALPHA_LADDER),
		enabled: flag,
	}, optional)),
	physics: loose(fc.record({
		chargeStrength: within(render.CHARGE_RANGE.min, render.CHARGE_RANGE.max),
		linkStrength: within(render.LINK_STRENGTH_RANGE.min, render.LINK_STRENGTH_RANGE.max),
		linkDistance: within(render.LINK_DISTANCE_RANGE.min, render.LINK_DISTANCE_RANGE.max),
		gravity: within(render.GRAVITY_RANGE.min, render.GRAVITY_RANGE.max),
		clusterPull: within(render.CLUSTER_PULL_RANGE.min, render.CLUSTER_PULL_RANGE.max),
		velocityDecay: within(render.VELOCITY_DECAY_RANGE.min, render.VELOCITY_DECAY_RANGE.max),
		depthMode: loose(fc.constantFrom("off", "vertical", "radial")),
		depthStrength: within(render.DEPTH_STRENGTH_RANGE.min, render.DEPTH_STRENGTH_RANGE.max),
		depthSpacing: within(render.DEPTH_SPACING_RANGE.min, render.DEPTH_SPACING_RANGE.max),
		depthBaseRadius: within(render.DEPTH_BASE_RADIUS_RANGE.min, render.DEPTH_BASE_RADIUS_RANGE.max),
	}, optional)),
	supports: fc.jsonValue({ maxDepth: 1 }),
}, optional);

const thinkingLevel = loose(fc.constantFrom("off", "minimal", "low", "medium", "high", "xhigh", "max"));
const modelRef = loose(fc.record({ provider: loose(fc.constantFrom("openrouter", "github-copilot-subscription")), id: loose(fc.constantFrom("z-ai/glm-5.3-flash", "gpt-5")) }, optional));
const slot = loose(fc.record({ model: modelRef, thinkingLevel, cacheRetention: loose(fc.constantFrom(...CACHE_RETENTIONS)) }, optional));
const hex = loose(fc.oneof(fc.constantFrom("#fff", "#0a0B0c", "#12345", "red"), fc.constant(null)));
const engines = [...SEARCH_ENGINES, ...SUBSCRIPTION_SEARCH_ENGINES].map(({ id }) => id);
const folder = fc.oneof(fc.constantFrom("~", "~/notes", "/srv/learner", " /padded/ ", "~/notes"), fc.string().map((name) => `/${name.replace(/\0/g, "")}`));

const agentRecord = (folders: fc.Arbitrary<unknown>) => fc.record({
	workerRequestConcurrency: loose(fc.oneof(fc.integer({ min: -2, max: 64 }), number)),
	models: loose(fc.dictionary(fc.oneof(fc.constantFrom(...BACKGROUND_MODEL_ROLES), fc.string()), loose(fc.record({ model: modelRef, thinkingLevel }, optional)), { maxKeys: 4 })),
	tools: loose(fc.dictionary(fc.string(), flag, { maxKeys: 4 })),
	prompts: loose(fc.dictionary(fc.string(), flag, { maxKeys: 4 })),
	search: loose(fc.record({ engine: loose(fc.constantFrom(...engines)), accountSelection: loose(fc.constantFrom("work", "a b", "acct_1")) }, optional)),
	graphTools: loose(fc.record({ enabled: flag }, optional)),
	fileAccess: fc.oneof({ weight: 5, arbitrary: fc.record({ restricted: fc.boolean(), folders: fc.array(folders, { maxLength: 3 }) }, optional) }, { weight: 1, arbitrary: fc.jsonValue({ maxDepth: 2 }) }),
}, optional);

const settingsRecord = (agent: fc.Arbitrary<unknown>) => fc.record({
	version: loose(fc.oneof(fc.constant(1), fc.integer({ min: -1, max: 3 }), fc.double())),
	chat: fc.jsonValue({ maxDepth: 2 }),
	general: loose(fc.record({ autoUpdate: flag }, optional)),
	dictation: loose(fc.record({ language: loose(fc.constantFrom("en", "multi", "de", "xx")) }, optional)),
	claudeCode: loose(fc.record({ enabled: flag }, optional)),
	agent,
	appearance: loose(fc.record({
		theme: loose(fc.constantFrom("default", "nord-dark", "Not A Theme")),
		background: hex,
		colors: loose(fc.dictionary(fc.oneof(fc.constantFrom(...COLOR_OVERRIDE_KEYS), fc.string()), hex, { maxKeys: 4 })),
		fontFamily: loose(fc.constantFrom("Inter", "  ", "")),
		proseFontSize: loose(fc.oneof(fc.integer({ min: 0, max: 40 }), number)),
		codeLigatures: flag,
		sessionNameSerif: flag,
		compactSessionList: flag,
		transcriptMaxWidth: loose(fc.oneof(fc.integer({ min: 40, max: 130 }), number)),
		adaptiveQuestions: flag,
		mdRendering: loose(fc.record({ headingWeight: loose(number), boldColor: hex, italicColor: hex }, optional)),
	}, optional)),
	models: loose(fc.record({ strong: slot, cheap: slot, vision: slot }, optional)),
	customProvider: loose(fc.record({
		credentialBindingId: loose(fc.constantFrom("0123456789abcdef0123456789abcdef", "nope")),
		authMode: loose(fc.constantFrom("keyless", "apiKey")),
		baseUrl: loose(fc.oneof(fc.webUrl(), fc.constantFrom("http://localhost:11434/v1/", "https://api.example.com//", "ftp://x", "http://a.b/?q", " http://a.b/x "))),
		models: loose(fc.array(loose(fc.record({ id: loose(fc.constantFrom("m1", " m1 ", "m2", "")), image: flag, reasoning: flag, context: loose(number), maxTokens: loose(number) }, optional)), { maxLength: 4 })),
		overrides: loose(fc.dictionary(fc.constantFrom("m1", " m1", "m2", ""), loose(fc.record({ context: loose(number), maxTokens: loose(number), reasoning: flag }, optional)), { maxKeys: 3 })),
		manualModels: loose(fc.oneof(fc.array(fc.constantFrom("a", " b ", "a", ""), { maxLength: 4 }), fc.constantFrom("a, b c", ""))),
	}, optional)),
	graph: loose(fc.record({ enabled: flag, rendering: flag, extractionChunkTokens: loose(number), embedding: fc.jsonValue({ maxDepth: 1 }) }, optional)),
	compaction: loose(fc.record({ thresholdTokens: loose(number), includeReasoning: flag }, optional)),
	pluginOptions: fc.jsonValue({ maxDepth: 2 }),
}, optional);

const anyRenderInput = fc.oneof(fc.jsonValue(), renderRecord);
const anySettingsInput = fc.oneof(fc.jsonValue(), settingsRecord(loose(agentRecord(loose(fc.string())))));
const savedSettingsInput = settingsRecord(agentRecord(folder)).map(jsonSafe);

describe("saved user data survives updates (INV-DATA-1)", () => {
	it("running a migration twice is the same as running it once", () => {
		fc.assert(
			fc.property(anyRenderInput, anySettingsInput, (renderInput, settingsInput) => {
				const renderOnce = render.sanitizeRenderSettings(renderInput);
				assert.deepStrictEqual(render.sanitizeRenderSettings(renderOnce), renderOnce, "graph render settings");
				const settingsOnce = sanitizeUserSettings(settingsInput);
				assert.deepStrictEqual(sanitizeUserSettings(settingsOnce), settingsOnce, "user settings");
			}),
			{ seed: 4601, numRuns: 500 },
		);
	});

	it("saving then reading a store gives back what was saved", () => {
		fc.assert(
			fc.property(anyRenderInput.map(jsonSafe), savedSettingsInput, (renderInput, settingsInput) => {
				const savedRender = writeRenderSettings(renderInput);
				assert.deepStrictEqual(readRenderSettings(), savedRender, "graph render settings");
				fs.rmSync(SETTINGS_FILE, { force: true });
				const savedSettings = writeSettings(settingsInput);
				assert.deepStrictEqual(readSettings(), savedSettings, "user settings");
			}),
			{ seed: 4602, numRuns: 200 },
		);
	});
});
