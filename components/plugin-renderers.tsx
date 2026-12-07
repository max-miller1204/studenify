"use client";

import { useContext, useMemo, type ReactNode } from "react";
import { QUESTION_TOOLS, type ArtifactPartProps, type LhViewPart, type PluginToolRenderProps } from "@/src/core";
import { usePlugins } from "@/components/plugins-context";
import { BUILTIN_MERMAID_LANGUAGE, PluginCodeBlock, RendererMount } from "@/components/plugin-code-block";
import { type PluginMount } from "@/components/plugin-manager";
import { artifactRenderers } from "@/components/artifacts";
import { LiveToolCard } from "@/components/artifacts/live-tool-card";
import { ToolCallCard } from "@/components/artifacts/tool-call-card";
import { DispatchCard } from "@/components/artifacts/dispatch-card";
import { JobsContext } from "@/components/jobs-context";

export { BUILTIN_MERMAID_LANGUAGE, PluginCodeBlock };

export function reservedToolRendererNames(): string[] {
	return [...new Set([...Object.keys(artifactRenderers), ...QUESTION_TOOLS, "plan_init"])];
}

export function nativeToolResultText(result: PluginToolRenderProps["result"]): string | undefined {
	if (!result) return;
	return result.content.map(block => block.type === "text" ? block.text : `[Image attached to the model: ${block.mimeType}]`).join("\n");
}

export function toolFallbackPart(part: LhViewPart): ArtifactPartProps["part"] {
	return {
		...part, type: part.type, state: part.state ?? "input-available", toolCallId: part.toolCallId ?? "",
		output: part.output ?? part.result?.details ?? nativeToolResultText(part.result),
	};
}

export function PluginToolRenderer({ part, fallback: suppliedFallback }: { part: LhViewPart; fallback?: ReactNode }) {
	const { snapshot } = usePlugins();
	const jobs = useContext(JobsContext);
	const toolName = part.type.slice("tool-".length);
	const background = part.background as PluginToolRenderProps["background"];
	const pluginId = background?.pluginId, taskId = background?.taskId, status = background?.status;
	const registration = snapshot.toolRenderers.find(entry => entry.renderer.toolName === toolName);
	const content = part.result?.content, details = part.result?.details, isError = part.result?.isError;
	const mount = useMemo<PluginMount>(() => (container, signal) => {
		if (!registration || !isToolState(part.state)) return;
		return registration.renderer.mount(container, {
			toolName, toolCallId: part.toolCallId ?? "", input: part.input, state: part.state,
			output: part.output, errorText: part.errorText,
			...(content ? { result: { content, details, isError: isError ?? false } } : {}),
			...(pluginId !== undefined && taskId !== undefined && status !== undefined ? { background: { pluginId, taskId, status } } : {}), signal,
		});
	}, [registration, toolName, part.toolCallId, part.input, part.state, part.output, part.errorText, content, details, isError, pluginId, taskId, status]);
	const ack = details as { jobId?: unknown; dispatched?: unknown } | null | undefined;
	const dispatched = !background && part.state === "output-available" && !isError && (
		jobs.some(job => job.kind === "plugin" && job.toolCallId === part.toolCallId) ||
		(ack !== null && typeof ack === "object" && typeof ack.jobId === "string" && ack.dispatched === true)
	);
	if (part.pluginQuestion) return <p role="status" className="text-xs text-muted-foreground">Question unavailable</p>;
	const fallback = suppliedFallback ?? (dispatched
		? <DispatchCard kind="plugin" toolCallId={part.toolCallId ?? ""} />
		: <UnsettledOrSettledCard part={part} />);
	if (!registration || !isToolState(part.state)) return fallback;
	return <RendererMount registration={registration} mount={mount} label={`Plugin tool (${toolName})`} fallback={fallback} />;
}

function UnsettledOrSettledCard({ part }: { part: LhViewPart }) {
	if (part.state === "input-streaming") return <LiveToolCard part={part as ArtifactPartProps["part"]} />;
	const fallback = toolFallbackPart(part);
	return <ToolCallCard part={part.state === "input-available" ? { ...fallback, input: undefined } : fallback} />;
}

function isToolState(state: unknown): state is PluginToolRenderProps["state"] {
	return state === "input-streaming" || state === "input-available" || state === "output-available" || state === "output-error";
}

export function ToolPartRenderer({ part }: { part: LhViewPart }) {
	if (part.pluginQuestion) return <p role="status" className="text-xs text-muted-foreground">Question unavailable</p>;
	const toolName = part.type.slice("tool-".length);
	const Builtin = Object.hasOwn(artifactRenderers, toolName) ? artifactRenderers[toolName] : undefined;
	const reserved = Builtin || toolName === "plan_init" || (QUESTION_TOOLS as readonly string[]).includes(toolName);
	if (reserved && part.state === "input-streaming") return <LiveToolCard part={part as ArtifactPartProps["part"]} />;
	if (Builtin) return <Builtin part={part as ArtifactPartProps["part"]} />;
	if (reserved) return null;
	return <PluginToolRenderer part={part} />;
}
