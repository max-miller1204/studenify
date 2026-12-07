"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { MaximizeIcon, MinusIcon, PlusIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fitGraphView, fitZoomFor, zoomedGraphView, type Viewport } from "@/components/pan-zoom";
import {
	ARROW_HEAD,
	blockLayout,
	chartMeasure,
	edgePathD,
	GLOW_BLUR,
	GLOW_MARGIN,
	GLOW_REACH,
	GRAPH_PAD,
	HEAD_H,
	HEAD_W,
	latestTree,
	NODE_W_MIN,
	STROKE_W,
	type LabelMeasure,
	type LayoutNode,
	type PlanLayout,
	type PopupMessage,
} from "@/src/core/plan-layout";
import type { PlanBlockData, PlanNodeStatus } from "@/src/core";
export { ARROW_HEAD, GLOW_BLUR, GLOW_MARGIN, GLOW_REACH, GRAPH_PAD, latestTree, type PopupMessage } from "@/src/core/plan-layout";
import { derivedNodeStatus, derivePlanStatuses } from "@/src/core";
import { Hint } from "@/components/ui/hint";
import { useAppearance } from "@/components/settings/appearance";
import { InteractionLayerOwner, useInteractionLayer } from "./interaction-layers";

const LABEL_TYPE = "text-xs";
const PROBE_TYPE = `${LABEL_TYPE} font-medium`;
const SENTINEL_TEXT = "Hamburgefonstiv 0123 漢字";

interface PlanProbe {
	sentinel: RefObject<SVGTextElement | null>;
	measurer: RefObject<SVGTextElement | null>;
	breaker: RefObject<HTMLDivElement | null>;
}

export function PlanLayoutProbe({ probe }: { probe: PlanProbe }) {
	return (
		<svg aria-hidden="true" visibility="hidden" data-plan-probe="" width={1} height={1}
			className="pointer-events-none absolute top-0 left-0 overflow-hidden"
			style={{ fontFamily: "var(--font-prose)" }}
		>
			<text ref={probe.sentinel} className={PROBE_TYPE}>{SENTINEL_TEXT}</text>
			<text ref={probe.measurer} className={PROBE_TYPE} />
			<foreignObject width={1} height={1} overflow="visible">
				<div
					ref={probe.breaker}
					className={PROBE_TYPE}
					style={{ width: "max-content", whiteSpace: "normal", overflowWrap: "normal", wordBreak: "normal", hyphens: "none" }}
				/>
			</foreignObject>
		</svg>
	);
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const HANGUL = /\p{Script=Hangul}/u;

function browserLines(box: HTMLDivElement, title: string, maxWidth: number): string[] {
	box.style.maxWidth = `${maxWidth}px`;
	box.style.wordBreak = HANGUL.test(title) ? "keep-all" : "normal";
	box.textContent = title;
	const text = box.firstChild;
	if (!text) return [""];
	const range = document.createRange();
	const lines: string[] = [];
	let line = "";
	let top: number | null = null;
	for (const { segment, index } of graphemes.segment(title)) {
		range.setStart(text, index);
		range.setEnd(text, index + segment.length);
		const rect = [...range.getClientRects()].find((r) => r.width > 0);
		if (rect && top !== null && Math.abs(rect.top - top) > rect.height / 2) {
			lines.push(line.trim());
			line = "";
		}
		if (rect) top = rect.top;
		line += segment;
	}
	lines.push(line.trim());
	const kept = lines.filter((l) => l !== "");
	return kept.length > 0 ? kept : [""];
}

function probeMeasure(el: SVGTextElement, box: HTMLDivElement): LabelMeasure {
	const widths = new Map<string, number>();
	const breaks = new Map<string, string[]>();
	return {
		fontSize: parseFloat(getComputedStyle(el).fontSize),
		width(text) {
			let w = widths.get(text);
			if (w === undefined) {
				el.textContent = text;
				w = el.getComputedTextLength();
				widths.set(text, w);
			}
			return w;
		},
		lines(title, maxWidth) {
			const key = `${maxWidth}\n${title}`;
			let lines = breaks.get(key);
			if (lines === undefined) {
				lines = browserLines(box, title, maxWidth);
				breaks.set(key, lines);
			}
			return lines;
		},
	};
}

const NO_NODES: readonly LayoutNode[] = [];
const NO_EDGES: ReadonlyArray<{ from: string; to: string }> = [];

export function usePlanLayout(plan: { nodes: readonly LayoutNode[]; edges: ReadonlyArray<{ from: string; to: string }> } | null) {
	const geometryKey = plan?.nodes.length ? JSON.stringify([
		plan.nodes.map(({ id, title }) => ({ id, title })),
		plan.edges.map(({ from, to }) => ({ from, to })),
	]) : "";
	const [nodes, edges] = useMemo((): readonly [readonly LayoutNode[], ReadonlyArray<{ from: string; to: string }>] => (
		geometryKey ? JSON.parse(geometryKey) : [NO_NODES, NO_EDGES]
	), [geometryKey]);
	const { appearance: { fontFamily } } = useAppearance();
	const sentinel = useRef<SVGTextElement>(null);
	const measurer = useRef<SVGTextElement>(null);
	const breaker = useRef<HTMLDivElement>(null);
	const chart = useMemo(() => blockLayout(nodes, edges, chartMeasure), [nodes, edges]);
	const [measured, setMeasured] = useState<{ nodes: typeof nodes; edges: typeof edges; layout: PlanLayout } | null>(null);
	useLayoutEffect(() => {
		const watch = sentinel.current;
		const el = measurer.current;
		const box = breaker.current;
		if (nodes.length === 0 || !watch || !el || !box || typeof el.getComputedTextLength !== "function") return;
		const measure = () => {
			if (watch.getComputedTextLength() === 0) return;
			setMeasured({ nodes, edges, layout: blockLayout(nodes, edges, probeMeasure(el, box)) });
		};
		measure();
		const remeasure = () => flushSync(measure);
		const frame = requestAnimationFrame(remeasure);
		const fonts = document.fonts;
		fonts?.addEventListener("loadingdone", remeasure);
		let active = true;
		void fonts?.ready.then(() => { if (active) remeasure(); });
		let observer: ResizeObserver | undefined;
		if (typeof ResizeObserver !== "undefined") {
			let seen = watch.getBBox();
			observer = new ResizeObserver(() => {
				const now = watch.getBBox();
				if (now.width === seen.width && now.height === seen.height) return;
				seen = now;
				remeasure();
			});
			observer.observe(watch);
		}
		return () => {
			active = false;
			cancelAnimationFrame(frame);
			fonts?.removeEventListener("loadingdone", remeasure);
			observer?.disconnect();
		};
	}, [nodes, edges, fontFamily]);
	const layout = measured && measured.nodes === nodes && measured.edges === edges ? measured.layout : chart;
	const probe: PlanProbe = { sentinel, measurer, breaker };
	return { layout, probe };
}

const BOX: Record<PlanNodeStatus, string> = {
	visited: "fill-background/50 stroke-line-strong",
	current: "fill-background/50 stroke-line-strong",
	upcoming: "fill-card stroke-border",
};
const TEXT: Record<PlanNodeStatus, string> = {
	visited: `fill-line-strong ${LABEL_TYPE}`,
	current: `fill-line-strong ${LABEL_TYPE} font-medium`,
	upcoming: `fill-muted-foreground/80 ${LABEL_TYPE}`,
};
const MONO_BOX = "fill-card stroke-line-strong";
const MONO_TEXT = `fill-foreground ${LABEL_TYPE}`;

export function PlanDiagram({
	layout,
	nodes,
	edges,
	statusOf,
	glowId,
	markerId,
	viewBoxOverride,
	pad: padUnits,
	textCap,
	naturalSize,
	monochrome,
	fill,
}: {
	layout: PlanLayout;
	nodes: readonly LayoutNode[];
	edges: ReadonlyArray<{ from: string; to: string }>;
	statusOf: (id: string) => PlanNodeStatus;
	glowId?: string | null;
	markerId: string;
	viewBoxOverride?: string;
	pad?: number;
	textCap?: number;
	naturalSize?: boolean;
	monochrome?: boolean;
	fill?: boolean;
}) {
	const pad = viewBoxOverride ? 0 : (padUnits ?? 0);
	const w = Math.max(layout.width, 1);
	const h = Math.max(layout.height, 1);
	const vbW = w + 2 * pad;
	const vbH = h + 2 * pad;
	const ox = viewBoxOverride ? 0 : (layout.originX ?? 0);
	const oy = viewBoxOverride ? 0 : (layout.originY ?? 0);
	return (
		<svg
			viewBox={viewBoxOverride ?? `${ox - pad} ${oy - pad} ${vbW} ${vbH}`}
			className={`block ${fill ? "h-full w-full" : `h-auto${naturalSize ? "" : " w-full"}`}${textCap ? " mx-auto" : ""}`}
			style={{
				fontFamily: "var(--font-prose)",
				...(textCap
					? { maxWidth: `${Math.round(((vbW * textCap) / layout.fontSize) * 100) / 100}px` }
					: naturalSize
						? { width: `${vbW}px` }
						: {}),
			}}
			role="img"
			aria-label="Plan diagram"
		>
			<defs>
				<marker
					id={markerId}
					viewBox="0 0 50.2 104"
					refX={27.2}
					refY={52}
					markerWidth={HEAD_W}
					markerHeight={HEAD_H}
					markerUnits="userSpaceOnUse"
					orient="auto"
				>
					<path d={ARROW_HEAD} className="fill-line-strong" />
				</marker>
				<marker
					id={`${markerId}-dim`}
					viewBox="0 0 50.2 104"
					refX={27.2}
					refY={52}
					markerWidth={HEAD_W}
					markerHeight={HEAD_H}
					markerUnits="userSpaceOnUse"
					orient="auto"
				>
					<path d={ARROW_HEAD} className="fill-border" />
				</marker>
				<filter id={`${markerId}-glow`} x="-60%" y="-60%" width="220%" height="220%">
					<feGaussianBlur stdDeviation={GLOW_BLUR} />
				</filter>
			</defs>
			{edges.map((e) => {
				const pts = layout.edgePts.get(`${e.from}->${e.to}`);
				if (!pts) return null;
				const tx = layout.x.get(e.to);
				const ty = layout.y.get(e.to);
				const target =
					tx !== undefined && ty !== undefined
						? { x: tx, y: ty, w: layout.nodeW.get(e.to) ?? NODE_W_MIN, h: layout.nodeH.get(e.to) ?? 0 }
						: undefined;
				const dim =
					!monochrome &&
					(statusOf(e.from) === "upcoming" || statusOf(e.to) === "upcoming");
				return (
					<path
						key={`${e.from}->${e.to}`}
						d={edgePathD(pts, target)}
						className={dim ? "fill-none stroke-border" : "fill-none stroke-line-strong"}
						strokeWidth={STROKE_W}
						markerEnd={`url(#${markerId}${dim ? "-dim" : ""})`}
					/>
				);
			})}
			{nodes.map((n) => {
				const status = statusOf(n.id);
				const glow = n.id === glowId && !monochrome;
				const lines = layout.lines.get(n.id) ?? [n.title];
				const h = layout.nodeH.get(n.id) ?? 0;
				const w = layout.nodeW.get(n.id) ?? NODE_W_MIN;
				const y0 = (h - lines.length * layout.lineH) / 2 + layout.lineH / 2;
				return (
					<g
						key={n.id}
						transform={`translate(${layout.x.get(n.id) ?? 0}, ${layout.y.get(n.id) ?? 0})`}
						data-testid={`plan-node-${n.id}`}
						data-status={status}
					>
						<rect
							width={w}
							height={h}
							className={monochrome ? MONO_BOX : BOX[status]}
							strokeWidth={STROKE_W}
						/>
						{glow && (
							<rect
								x={-GLOW_MARGIN}
								y={-GLOW_MARGIN}
								width={w + 2 * GLOW_MARGIN}
								height={h + 2 * GLOW_MARGIN}
								className="fill-yellow-400/25"
								filter={`url(#${markerId}-glow)`}
							/>
						)}
						{lines.map((line, i) => (
							<text
								key={i}
								x={w / 2}
								y={y0 + i * layout.lineH}
								textAnchor="middle"
								dominantBaseline="central"
								className={monochrome ? MONO_TEXT : TEXT[status]}
							>
								{line}
							</text>
						))}
					</g>
				);
			})}
		</svg>
	);
}

export function PlanBlock({ data, onOpen }: { data: PlanBlockData; onOpen: () => void }) {
	const markerId = useId().replace(/[^a-zA-Z0-9-]/g, "");
	const statusMap = useMemo(() => new Map(data.nodes.map((n) => [n.id, n.status] as const)), [data]);
	const statusOf = (id: string): PlanNodeStatus => statusMap.get(id) ?? "upcoming";
	const plan = usePlanLayout(data);
	const { appearance } = useAppearance();
	return (
		<Hint label="Open the full plan" side="bottom">
<button
			type="button"
			data-testid="plan-block-full"
			aria-label="Open the full plan"
			onClick={onOpen}
			className="block w-full text-left"
		>
		<PlanDiagram
			layout={plan.layout}
			nodes={data.nodes}
			edges={data.edges}
			statusOf={statusOf}
			markerId={markerId}
			pad={GRAPH_PAD}
			textCap={appearance.proseFontSize}
			monochrome
		/>
		<PlanLayoutProbe probe={plan.probe} />
		</button>
</Hint>
	);
}

const POPUP_PAD = GLOW_REACH;

export function PlanPopup({ messages, onClose }: { messages: readonly PopupMessage[]; onClose: () => void }) {
	const tree = useMemo(() => latestTree(messages), [messages]);
	const statuses = useMemo(
		() => (tree ? derivePlanStatuses(tree, messages as Parameters<typeof derivePlanStatuses>[1]) : null),
		[tree, messages],
	);
	const statusOf = (id: string): PlanNodeStatus => (statuses ? derivedNodeStatus(statuses, id) : "upcoming");

	const rootRef = useRef<HTMLDivElement>(null);
	const layer = useInteractionLayer({
		kind: "view", enabled: true, rootRef,
		onClose: () => { onClose(); return "closed"; },
	});

	const viewportRef = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState({ w: 0, h: 0 });
	useEffect(() => {
		const el = viewportRef.current;
		if (!el || typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	const plan = usePlanLayout(tree);
	const { layout } = plan;
	const box = useMemo(
		() => (tree ? { w: layout.width + 2 * POPUP_PAD, h: layout.height + 2 * POPUP_PAD } : { w: 0, h: 0 }),
		[tree, layout],
	);
	const fitZoom = useMemo(() => fitZoomFor(box, size), [box, size]);

	const [view, setView] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
	const userAdjustedRef = useRef(false);
	const atFloor = view.zoom <= fitZoom + 1e-9;
	const [settled, setSettled] = useState(false);

	useEffect(() => {
		if (atFloor) userAdjustedRef.current = false;
	}, [atFloor]);
	useEffect(() => {
		if (userAdjustedRef.current || !size.w || !size.h) return;
		setView(fitGraphView(box, size, fitZoom));
		const raf = requestAnimationFrame(() => setSettled(true));
		return () => cancelAnimationFrame(raf);
	}, [fitZoom, size, box]);

	useEffect(() => {
		const el = viewportRef.current;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
			const factor = Math.exp(-dy * 0.0015);
			const rect = el.getBoundingClientRect();
			setView((v) =>
				zoomedGraphView(v, factor, fitZoom, { x: e.clientX - rect.left, y: e.clientY - rect.top }, box, size),
			);
			userAdjustedRef.current = true;
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [fitZoom, box, size]);

	const [panning, setPanning] = useState(false);
	const dragRef = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
	const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0) return;
		if ((e.target as HTMLElement).closest("button")) return;
		if (atFloor) return;
		dragRef.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y, moved: false };
		setPanning(true);
		e.currentTarget.classList.add("cursor-grabbing");
		e.currentTarget.setPointerCapture(e.pointerId);
	};
	const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
		const d = dragRef.current;
		if (!d) return;
		d.moved = true;
		setView((v) =>
			v.zoom <= fitZoom + 1e-9 ? v : { ...v, x: d.x + (e.clientX - d.px), y: d.y + (e.clientY - d.py) },
		);
	};
	const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
		const d = dragRef.current;
		if (d) {
			dragRef.current = null;
			if (d.moved) userAdjustedRef.current = true;
		}
		setPanning(false);
		e.currentTarget.classList.remove("cursor-grabbing");
	};
	const stepZoom = (factor: number) => {
		userAdjustedRef.current = true;
		setView((v) => zoomedGraphView(v, factor, fitZoom, { x: size.w / 2, y: size.h / 2 }, box, size));
	};
	const fitView = () => {
		userAdjustedRef.current = false;
		if (!size.w || !size.h) return;
		setView(fitGraphView(box, size, fitZoom));
	};

	const markerId = useId().replace(/[^a-zA-Z0-9-]/g, "");

	return (
		<InteractionLayerOwner.Provider value={layer.id}>
		<div
			ref={rootRef}
			data-testid="plan-popup"
			className="pointer-events-auto absolute inset-0 z-40 flex flex-col bg-background/80 p-4 backdrop-blur-sm"
			style={{ zIndex: 100 + layer.order }}
			role="region"
			aria-label="The full plan"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="mb-2 flex items-center gap-2">
				<span className="text-sm font-medium">The plan</span>
				<span className="text-xs text-muted-foreground">live — statuses derive from your check outcomes</span>
				<Hint label="Close" binding="escape" side="left">
<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					data-testid="plan-popup-close"
					className="ml-auto rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				>
					<XIcon className="size-4" />
				</button>
</Hint>
			</div>
			<div
				ref={viewportRef}
				className={cn(
					"relative min-h-0 flex-1 touch-none overflow-hidden rounded-xl border select-none",
					atFloor ? "cursor-default" : "cursor-grab",
				)}
				onPointerDown={startDrag}
				onPointerMove={moveDrag}
				onPointerUp={endDrag}
				onPointerCancel={endDrag}
			>
				{tree ? (
					<>
						<div
							className="absolute top-0 left-0 origin-top-left"
							style={{
								transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
								opacity: settled ? 1 : 0,
								transition:
									panning || !settled
										? "none"
										: "transform 180ms ease-out, opacity 160ms ease-out",
							}}
						>
							<PlanDiagram
								layout={plan.layout}
								nodes={tree.nodes}
								edges={tree.edges}
								statusOf={statusOf}
								glowId={statuses?.current ?? null}
								markerId={markerId}
								pad={POPUP_PAD}
								naturalSize
							/>
						</div>
						<PlanLayoutProbe probe={plan.probe} />
						<div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-2">
							<span className="text-xs text-muted-foreground/60">Drag to pan · scroll to zoom</span>
							<div className="flex gap-1">
								<Hint label="Zoom out" side="bottom">
<button
									type="button"
									aria-label="Zoom out"
									onClick={() => stepZoom(1 / 1.25)}
									className="pointer-events-auto flex size-7 items-center justify-center rounded-md border border-border/70 bg-card/80 text-muted-foreground backdrop-blur transition-colors hover:bg-accent hover:text-foreground"
								>
									<MinusIcon className="size-3.5" />
								</button>
</Hint>
								<Hint label="Fit plan to screen" side="bottom">
<button
									type="button"
									aria-label="Fit plan to screen"
									onClick={fitView}
									data-testid="plan-popup-fit"
									className="pointer-events-auto flex size-7 items-center justify-center rounded-md border border-border/70 bg-card/80 text-muted-foreground backdrop-blur transition-colors hover:bg-accent hover:text-foreground"
								>
									<MaximizeIcon className="size-3.5" />
								</button>
</Hint>
								<Hint label="Zoom in" side="bottom">
<button
									type="button"
									aria-label="Zoom in"
									onClick={() => stepZoom(1.25)}
									className="pointer-events-auto flex size-7 items-center justify-center rounded-md border border-border/70 bg-card/80 text-muted-foreground backdrop-blur transition-colors hover:bg-accent hover:text-foreground"
								>
									<PlusIcon className="size-3.5" />
								</button>
</Hint>
							</div>
						</div>
					</>
				) : (
					<div className="flex h-full items-center justify-center text-sm text-muted-foreground">
						No plan in this session yet.
					</div>
				)}
			</div>
		</div>
		</InteractionLayerOwner.Provider>
	);
}