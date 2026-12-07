import type { Usage } from "@earendil-works/pi-ai";
import { catalogModelGone, ModelUnavailableError, type PiEngine } from "../models.ts";
import { captureJobUsageStep, dispatchedModelOf } from "../pricing.ts";
import type { SearchProvider } from "../../core/search.ts";
import {
	accumulateJobUsage,
	buildSubagentSteer,
	isSubagentFailure,
	isWebSourceUrl,
	isBuiltinJobKind,
	type DemoResult,
	type DemoToolInput,
	type BuiltinJobKind,
	type JobRecord,
	type JobUsage,
	type PdfResult,
	type PdfToolInput,
	type ResearchResult,
	type ResearchToolInput,
	type SteerMessage,
	type VisualResult,
	type VisualToolInput,
} from "../../core/contracts.ts";
import { registerJobAbort, unregisterJobAbort } from "./aborts.ts";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { ModelRole } from "../../../config.ts";
import { ROLE_SLOT, SUBSCRIPTION_UNREACHABLE_CODE, modelsNotConfigured, subscriptionConnectionLabel, type ConnectionRefusal, type ModelSlotName } from "../../core/settings.ts";
import type { ChatStore, JobStore } from "../../core/ports.ts";
import { runDemoBuilder } from "./demo-builder.ts";
import { runPdfReaderAgent } from "./pdf-reader.ts";
import { runResearcherAgent } from "./researcher.ts";
import { runVisualMaker } from "./visual-maker.ts";
import type { ResolveAttachment } from "../tools/learner-file.ts";
import { loadLearnerImage, type LearnerImage } from "../tools/learner-image.ts";
import { loadPdfFigureSource, type PdfFigureSource } from "../tools/pdf-figure.ts";

export const researchModelOverride: { current?: PiEngine } = {};
export const demoModelOverride: { current?: PiEngine } = {};
export const visualModelOverride: { current?: PiEngine } = {};
export const pdfModelOverride: { current?: PiEngine } = {};

type JobToolInput = ResearchToolInput | DemoToolInput | VisualToolInput | PdfToolInput;

export interface JobRunnerDeps {
	chatStore: ChatStore;
	attachmentsForChat?: (chatId: string) => ResolveAttachment;
	jobStore: JobStore;
	deliver: (steer: SteerMessage) => Promise<void>;
	engineFor?: (role: ModelRole) => PiEngine | undefined;
	searchProvider?: () => SearchProvider | null;
	connectionRefusal?: (provider: string, tier: ModelSlotName) => ConnectionRefusal | null | Promise<ConnectionRefusal | null>;
	onConnectionChange?: (listener: () => void) => () => void;
}

export const PARKED_RECHECK_MS = 30_000;

export interface JobRunner {
	runJob(jobId: string, input?: JobToolInput): Promise<void>;
}

interface LoopContext {
	abortSignal: AbortSignal;
	chatId?: string;
	onUsage: (usage: Usage) => void;
}

const KIND_ROLE: Record<BuiltinJobKind, ModelRole> = {
	research: "researcher",
	demo: "demoBuilder",
	visual: "visualMaker",
	pdf: "pdfReader",
};

export function createJobRunner(deps: JobRunnerDeps): JobRunner {
	const { chatStore, jobStore, deliver } = deps;

	const usageTotals = new Map<string, JobUsage>();

	function makeLoopContext(jobId: string, engine: PiEngine, controller: AbortController): LoopContext {
		const chatId = jobStore.getJob(jobId)?.chatId;
		const model = `${engine.model.provider}:${engine.model.id}`;
		return {
			abortSignal: controller.signal,
			chatId,
			onUsage: (usage) => {
				const next = accumulateJobUsage(usageTotals.get(jobId), model, captureJobUsageStep(usage, dispatchedModelOf(usage) ?? engine.model));
				usageTotals.set(jobId, next);
				jobStore.updateJob(jobId, { usage: next });
			},
		};
	}

	function stillRunning(jobId: string): boolean {
		return jobStore.getJob(jobId)?.status === "running";
	}

	function pickEngine(kind: BuiltinJobKind): PiEngine | undefined {
		const testOverride: Record<string, { current?: PiEngine } | undefined> = {
			researcher: researchModelOverride,
			demoBuilder: demoModelOverride,
			visualMaker: visualModelOverride,
			pdfReader: pdfModelOverride,
		};
		return testOverride[KIND_ROLE[kind]]?.current ?? deps.engineFor?.(KIND_ROLE[kind]);
	}

	function pickOrGone(kind: BuiltinJobKind): PiEngine | ModelUnavailableError | undefined {
		try {
			return pickEngine(kind);
		} catch (error) {
			if (error instanceof ModelUnavailableError) return error;
			throw error;
		}
	}

	const KIND_RUNNERS: Record<
		BuiltinJobKind,
		(jobId: string, engine: PiEngine, input: JobToolInput | undefined, loop: LoopContext) => Promise<void>
	> = {
		research: (jobId, engine, input, loop) => runResearchJob(jobId, engine, input, loop),
		demo: (jobId, engine, input, loop) => runDemoJob(jobId, engine, input, loop),
		visual: (jobId, engine, input, loop) => runVisualJob(jobId, engine, input, loop),
		pdf: (jobId, engine, input, loop) => runPdfJob(jobId, engine, input, loop),
	};

	async function runJob(jobId: string, input?: JobToolInput): Promise<void> {
		const job = jobStore.getJob(jobId);
		if (!job) {
			console.error(`[job ${jobId}] not found — nothing to run`);
			return;
		}
		if (job.status !== "running" || !isBuiltinJobKind(job.kind)) return;
		const run = KIND_RUNNERS[job.kind];
		if (!run) {
			console.error(`[job ${jobId}] unknown kind: ${job.kind}`);
			jobStore.updateJob(jobId, { status: "error", error: `unknown kind ${job.kind}`, activity: "failed" });
			return;
		}
		const refuse = async (reason: string): Promise<void> => {
			if (stillRunning(jobId)) jobStore.updateJob(jobId, { error: reason });
			const resolved = resolveInput(job, input) as
				| ResearchToolInput
				| DemoToolInput
				| VisualToolInput
				| PdfToolInput
				| undefined;
			const pdf = resolved as PdfToolInput | undefined;
			const failure: ResearchResult | DemoResult | VisualResult | PdfResult =
				job.kind === "research"
					? { brief: `Research failed: ${reason}`, sources: [] }
					: job.kind === "demo"
						? {
								title: typeof (resolved as DemoToolInput | undefined)?.title === "string" && (resolved as DemoToolInput).title.trim() ? (resolved as DemoToolInput).title : "Interactive demo",
								html: "",
								tested: true,
								notes: `FAILED: ${reason}`,
							}
						: job.kind === "visual"
							? { svg: "", notes: `FAILED: ${reason}` }
							: {
									path: typeof pdf?.path === "string" ? pdf.path : "",
									question: typeof pdf?.question === "string" ? pdf.question : "",
									brief: `PDF failed: ${reason}`,
									pagesRead: [],
									pagesConsulted: [],
								};
			await finishJob(jobId, failure);
		};
		const tier = ROLE_SLOT[KIND_ROLE[job.kind]];
		const controller = new AbortController();
		registerJobAbort(jobId, controller);
		try {
			let engine: PiEngine;
			let rechecked = false;
			for (;;) {
				const picked = pickOrGone(job.kind);
				if (!picked) {
					const envelope = modelsNotConfigured([tier]);
					console.info(`[job ${jobId}] refused: ${JSON.stringify(envelope)}`);
					await refuse(`${envelope.error} (missing: ${tier})`);
					return;
				}
				if (picked instanceof ModelUnavailableError && catalogModelGone(picked.provider, picked.id)) {
					console.info(`[job ${jobId}] refused: ${picked.message}`);
					await refuse(picked.message);
					return;
				}
				const provider = picked instanceof ModelUnavailableError ? picked.provider : picked.model.provider;
				const refusal = (await deps.connectionRefusal?.(provider, tier)) ?? null;
				if (controller.signal.aborted || !stillRunning(jobId)) return;
				if (refusal?.code === SUBSCRIPTION_UNREACHABLE_CODE) {
					console.info(`[job ${jobId}] waiting: ${refusal.provider} unreachable`);
					jobStore.updateJob(jobId, { activity: `waiting: ${subscriptionConnectionLabel(refusal.provider)} could not be reached` });
					await connectionWake(controller.signal);
					if (controller.signal.aborted || !stillRunning(jobId)) return;
					continue;
				}
				if (refusal) {
					console.info(`[job ${jobId}] refused: ${JSON.stringify(refusal)}`);
					await refuse(refusal.error);
					return;
				}
				const current = pickOrGone(job.kind);
				if (!current) continue;
				if ((current instanceof ModelUnavailableError ? current.provider : current.model.provider) !== provider) continue;
				if (current instanceof ModelUnavailableError) {
					if (!rechecked && !catalogModelGone(current.provider, current.id)) {
						rechecked = true;
						console.info(`[job ${jobId}] waiting: ${current.provider} model list not loaded`);
						jobStore.updateJob(jobId, { activity: `waiting: loading the ${subscriptionConnectionLabel(current.provider)} model list` });
						await connectionWake(controller.signal);
						if (controller.signal.aborted || !stillRunning(jobId)) return;
						continue;
					}
					console.info(`[job ${jobId}] refused: ${current.message}`);
					await refuse(current.message);
					return;
				}
				engine = current;
				break;
			}
			await run(jobId, engine, input, makeLoopContext(jobId, engine, controller));
		} finally {
			unregisterJobAbort(jobId);
			const usage = usageTotals.get(jobId);
			if (usage) jobStore.updateJob(jobId, { usage });
			usageTotals.delete(jobId);
		}
	}

	function connectionWake(signal: AbortSignal): Promise<void> {
		return new Promise((resolve) => {
			let unsubscribe: (() => void) | undefined;
			const wake = () => {
				clearTimeout(timer);
				unsubscribe?.();
				signal.removeEventListener("abort", wake);
				resolve();
			};
			const timer = setTimeout(wake, PARKED_RECHECK_MS);
			unsubscribe = deps.onConnectionChange?.(wake);
			signal.addEventListener("abort", wake, { once: true });
		});
	}

	function resolveInput(
		job: JobRecord,
		input: JobToolInput | undefined,
	): JobToolInput | undefined {
		if (input) return input;
		if (job.input !== undefined) return job.input as JobToolInput;
		const chat = chatStore.getChat(job.chatId);
		if (!chat) return undefined;
		for (const m of chat.messages) {
			if ((m as { role?: string }).role !== "assistant") continue;
			const content = (m as { content?: unknown }).content;
			if (!Array.isArray(content)) continue;
			for (const block of content as Array<{ type?: string; id?: string; arguments?: unknown }>) {
				if (block.type !== "toolCall" || block.id !== job.toolCallId) continue;
				return block.arguments as JobToolInput | undefined;
			}
		}
		return undefined;
	}

	async function finishJob(jobId: string, result: ResearchResult | DemoResult | VisualResult | PdfResult): Promise<void> {
		const job = jobStore.getJob(jobId);
		if (!job) return;
		if (job.status !== "running") return;
		const failed = isSubagentFailure(job.kind, result);
		jobStore.updateJob(jobId, {
			result,
			status: failed ? "error" : "done",
			activity: failed ? "failed" : "finished",
			delivery: { kind: "result", status: "pending" },
		});
		void deliver(buildSubagentSteer(job, result)).catch((err: unknown) => {
			console.error(`[job ${jobId}] pending delivery:`, err);
		});
	}

	function jobContext(jobId: string): { job: JobRecord; chatId: string } | null {
		const job = jobStore.getJob(jobId);
		if (!job || job.status !== "running") return null;
		const chat = chatStore.getChat(job.chatId);
		if (!chat) {
			jobStore.updateJob(jobId, { status: "error", error: `Chat not found: ${job.chatId}`, activity: "failed" });
			return null;
		}
		return { job, chatId: job.chatId };
	}

	async function runResearchJob(
		jobId: string,
		model: PiEngine | undefined,
		passedInput: JobToolInput | undefined,
		loop: LoopContext,
	): Promise<void> {
		const ctx = jobContext(jobId);
		if (!ctx) return;
		const { job } = ctx;

		const input = (passedInput ?? resolveInput(job, passedInput)) as ResearchToolInput | undefined;
		if (!(typeof input?.question === "string" && input.question.trim())) {
			jobStore.updateJob(jobId, { error: "research question unavailable" });
			await finishJob(jobId, { brief: "Research failed: the research question is unavailable.", sources: [] });
			return;
		}
		const question = input.question;
		const context = typeof input?.context === "string" && input.context.trim() ? input.context : undefined;

		const prompt = [
			`Research question: ${question}`,
			context ? `Context (what this is needed for): ${context}` : null,
			"Produce your final brief in the required format.",
		]
			.filter(Boolean)
			.join("\n\n");

		const fetchResponses = new Map<string, boolean>();
		const subscriptionSources: ResearchResult["sources"] = [];
		const pdfDir = await fs.mkdtemp(path.join(os.tmpdir(), "lh-research-"));

		try {
			jobStore.updateJob(jobId, { activity: "researching" });
			const brief = await runResearcherAgent(prompt, {
				engine: model,
				search: deps.searchProvider,
				onFetchResponse: (url, ok) => { fetchResponses.set(url, ok); },
				onSubscriptionResults: (hits) => {
					for (const { url, title } of hits) {
						if (subscriptionSources.length === 10) break;
						if (!subscriptionSources.some((source) => source.url === url)) subscriptionSources.push({ url, title });
					}
				},
				pdfDir,
				abortSignal: loop.abortSignal,
				chatId: loop.chatId,
				onUsage: loop.onUsage,
				onToolStart: (toolName, args) => {
					const input = args as { query?: string; url?: string } | undefined;
					jobStore.updateJob(jobId, { activity: activityLine(toolName, input) });
				},
			});
			if (!brief.trim()) throw new Error("the researcher produced no text");
			const fetchedUrls = [...fetchResponses].filter(([, ok]) => ok).map(([url]) => url);
			const sources = parseSources(brief.trim(), fetchedUrls, subscriptionSources, fetchResponses);
			const research: ResearchResult = { brief: brief.trim(), sources };
			await finishJob(jobId, research);
		} catch (err) {
			if (loop.abortSignal.aborted) return;
			const reason = err instanceof Error ? err.message : String(err);
			if (stillRunning(jobId)) jobStore.updateJob(jobId, { error: reason });
			await finishJob(jobId, { brief: `Research failed: ${reason}`, sources: [] });
		} finally {
			await fs.rm(pdfDir, { recursive: true, force: true });
		}
	}

	async function runDemoJob(
		jobId: string,
		model: PiEngine | undefined,
		passedInput: JobToolInput | undefined,
		loop: LoopContext,
	): Promise<void> {
		const ctx = jobContext(jobId);
		if (!ctx) return;
		const { job } = ctx;

		const input = (passedInput ?? resolveInput(job, passedInput)) as DemoToolInput | undefined;
		const title = typeof input?.title === "string" && input.title.trim() ? input.title : "Interactive demo";
		const brief = typeof input?.brief === "string" ? input.brief : "";

		try {
			jobStore.updateJob(jobId, { activity: "building demo" });
			const result = await runDemoBuilder(
				{ title, brief },
				{
					engine: model,
					abortSignal: loop.abortSignal,
					chatId: loop.chatId,
					onUsage: loop.onUsage,
					onActivity: (line) => jobStore.updateJob(jobId, { activity: line }),
				},
			);
			if (isDemoFailure(result) && stillRunning(jobId))
				jobStore.updateJob(jobId, { error: result.notes ?? "demo build failed" });
			await finishJob(jobId, result);
		} catch (err) {
			if (loop.abortSignal.aborted) return;
			const reason = err instanceof Error ? err.message : String(err);
			if (stillRunning(jobId)) jobStore.updateJob(jobId, { error: reason });
			await finishJob(jobId, { title, html: "", tested: true, notes: `FAILED: ${reason}` });
		}
	}

	async function runVisualJob(
		jobId: string,
		model: PiEngine | undefined,
		passedInput: JobToolInput | undefined,
		loop: LoopContext,
	): Promise<void> {
		const ctx = jobContext(jobId);
		if (!ctx) return;
		const { job } = ctx;

		const input = (passedInput ?? resolveInput(job, passedInput)) as VisualToolInput | undefined;
		const brief = typeof input?.brief === "string" ? input.brief : "";
		const imagePath = typeof input?.image === "string" ? input.image : undefined;
		const pdfInput = input?.pdf && typeof input.pdf.path === "string" && typeof input.pdf.page === "number" ? input.pdf : undefined;

		try {
			let image: LearnerImage | undefined;
			if (imagePath !== undefined) {
				jobStore.updateJob(jobId, { activity: "loading image" });
				image = await loadLearnerImage(imagePath, loop.abortSignal, deps.attachmentsForChat?.(job.chatId));
			}
			let pdf: PdfFigureSource | undefined;
			let result: VisualResult;
			let annotated: LearnerImage | undefined;
			try {
				if (pdfInput) {
					jobStore.updateJob(jobId, { activity: `rendering page ${pdfInput.page}` });
					pdf = await loadPdfFigureSource(pdfInput.path, pdfInput.page, loop.abortSignal, deps.attachmentsForChat?.(job.chatId));
				}
				jobStore.updateJob(jobId, { activity: pdf ? "finding figure" : image ? "annotating image" : "drawing figure" });
				result = await runVisualMaker(
					{ brief, image, pdf },
					{
						engine: model,
						abortSignal: loop.abortSignal,
						chatId: loop.chatId,
						onUsage: loop.onUsage,
						onActivity: (line) => jobStore.updateJob(jobId, { activity: line }),
					},
				);
				annotated = image ?? (result.image ? pdf?.imageFor(result.image.snapshotId) : undefined);
			} finally {
				if (pdf) await pdf.close();
			}
			if (pdf) loop.abortSignal.throwIfAborted();
			if (annotated && result.svg && stillRunning(jobId)) chatStore.saveImageSnapshot(job.chatId, annotated.snapshotId, annotated);
			if (isVisualFailure(result) && stillRunning(jobId))
				jobStore.updateJob(jobId, { error: result.notes ?? "visual build failed" });
			await finishJob(jobId, result);
		} catch (err) {
			if (loop.abortSignal.aborted) return;
			const reason = err instanceof Error ? err.message : String(err);
			if (stillRunning(jobId)) jobStore.updateJob(jobId, { error: reason });
			await finishJob(jobId, { svg: "", notes: `FAILED: ${reason}` });
		}
	}

	async function runPdfJob(
		jobId: string,
		model: PiEngine | undefined,
		passedInput: JobToolInput | undefined,
		loop: LoopContext,
	): Promise<void> {
		const ctx = jobContext(jobId);
		if (!ctx) return;
		const { job } = ctx;

		const input = (passedInput ?? resolveInput(job, passedInput)) as PdfToolInput | undefined;
		const path = typeof input?.path === "string" && input.path.trim() ? input.path.trim() : "";
		const question = typeof input?.question === "string" ? input.question : "";

		try {
			jobStore.updateJob(jobId, { activity: "reading pdf" });
			const result = await runPdfReaderAgent(
				{ path, question },
			{
				engine: model,
				abortSignal: loop.abortSignal,
				chatId: loop.chatId,
				resolveAttachment: deps.attachmentsForChat?.(job.chatId),
				onUsage: loop.onUsage,
				onActivity: (line) => jobStore.updateJob(jobId, { activity: line }),
			},
			);
			if (isPdfFailure(result) && stillRunning(jobId))
				jobStore.updateJob(jobId, { error: result.brief.replace(/^PDF failed:\s*/i, "") });
			await finishJob(jobId, result);
		} catch (err) {
			if (loop.abortSignal.aborted) return;
			const reason = err instanceof Error ? err.message : String(err);
			if (stillRunning(jobId)) jobStore.updateJob(jobId, { error: reason });
			await finishJob(jobId, { path, question, brief: `PDF failed: ${reason}`, pagesRead: [], pagesConsulted: [] });
		}
	}

	return { runJob };
}

function isDemoFailure(result: DemoResult): boolean {
	return typeof result.html !== "string" || result.html.length === 0;
}

function isVisualFailure(result: VisualResult): boolean {
	return typeof result.svg !== "string" || result.svg.length === 0;
}

function isPdfFailure(result: PdfResult): boolean {
	return /^PDF failed:/i.test(result.brief);
}

function activityLine(toolName: string, input: { query?: string; url?: string } | undefined): string {
	if (toolName === "web_search") return `web_search: "${input?.query ?? ""}"`;
	if (toolName === "web_fetch") return `web_fetch: ${hostOf(input?.url)}`;
	return toolName;
}

function hostOf(url: string | undefined): string {
	if (!url) return "(no url)";
	try {
		return new URL(url).hostname;
	} catch {
		return url.slice(0, 40);
	}
}

export function parseSources(
	brief: string,
	fetchedUrls: string[],
	subscriptionSources: ResearchResult["sources"] = [],
	fetchResponses?: ReadonlyMap<string, boolean>,
): ResearchResult["sources"] {
	const sources = subscriptionSources.filter(({ url }) => isWebSourceUrl(url) && fetchResponses?.get(url) !== false);
	const hasSubscriptionSources = subscriptionSources.length > 0;
	const seen = new Set(sources.map(({ url }) => url));
	for (const match of brief.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
		const title = (match[1] ?? "").trim();
		const url = match[2]!;
		if (!title || seen.has(url) || fetchResponses?.get(url) === false) continue;
		seen.add(url);
		sources.push({ title, url });
	}
	if (hasSubscriptionSources || sources.length === 0) {
		for (const url of fetchedUrls) {
			if (sources.length >= 10) break;
			if (seen.has(url) || !isWebSourceUrl(url)) continue;
			seen.add(url);
			sources.push({ title: hostOf(url), url });
		}
	}
	return sources.slice(0, 10);
}
