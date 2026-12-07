"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import type { ViewReaderRef, NativeQuestionViewState } from "./session-view-readers";
import { ArrowDownIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { finishDictation, isDictationActive, joinDictation, useDictationTarget } from "@/components/dictation";
import { useEnterSubmits } from "@/components/enter-submits";
import { useOptionalInteractionLayers } from "./interaction-layers";
import { isInteractionScopeEligible } from "./plugin-input-focus";
import { PathInput, pathInputClassName } from "@/components/path-input";
import { MalformedQuestion } from "@/components/malformed-question";
import { ToolContentResponse } from "@/components/ai-elements/message";
import { QuestionPreview } from "@/components/question-preview";
import { cn } from "@/lib/utils";
import {
	buildAnswer,
	toClientQuestion,
	normalizeQuizType,
	CONFIDENCE_STOPS,
	DEFAULT_CONFIDENCE_INDEX,
	emptyDockSelection,
	displayedOptionLetter,
	questionDisplayOptions,
	resolveCorrect,
	toolQuestionKind,
	parseAskInput,
	parseQuizInput,
	parseExplainInput,
	toggleOption,
	toggleOther,
	type AnswerRequest,
	type AskToolInput,
	type DockSelection,
	type ExplainToolInput,
	type QuestionAnswerData,
	type QuestionFormDraft,
	type QuestionData,
	type QuestionMode,
	type QuizToolInput,
	type SelectMode,
	type Phase3,
} from "@/src/core";
import type { PrepareBuiltinSubmission } from "./plugin-submission-adapters";
import { CONFIDENCE_COLORS, confidenceRailStyle } from "@/components/confidence-rail";
import {
	ANSWER_COLUMN_FRAME,
	ANSWER_OPTIONS_PAD,
	CONFIDENCE_ROW_PAD,
	QUESTION_COLUMN_PAD,
	STACKED_AREA_PAD,
	cloneWithImageSizes,
	type QuestionLayout,
} from "@/components/question-layout";
import { useQuestionLayout, type QuestionLayoutRequest } from "@/components/use-question-layout";
import { captureReadingPosition, holdAcrossSwitch, restoreReadingPosition, revealFocused, trackReadingPosition, visibleFocused } from "@/components/dock-switch";

export type { QuestionLayoutRequest } from "@/components/use-question-layout";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const QC_LABEL = "mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground";
const QC_QUESTION = "mb-3 font-medium";
const QC_CONTEXT = "mb-3 text-sm text-muted-foreground";
const QC_OPTION_LIST = "flex flex-col gap-2 pb-2";
const QC_OPTION_ROW = "flex items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm outline-none transition-colors";
const QC_OPTION_MARK = "flex size-4 shrink-0 items-center justify-center border";
const QC_OPTION_LETTER = "text-[0.625rem] font-medium leading-none";
const QC_OTHER_INPUT = "lh-input w-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground";
const OTHER_PLACEHOLDER = "Type your own answer…";
const QC_CONFIDENCE_ROW = "flex items-center gap-3";
const QC_CONFIDENCE_LABEL = "shrink-0 text-xs font-medium uppercase tracking-wide";
const QC_CONFIDENCE_TRACK = "relative h-4 min-w-0 flex-1";
const QC_CONFIDENCE_VALUE = "w-[4ch] shrink-0 text-center font-mono text-sm tabular-nums";

export function questionCardLabel(tool: string | undefined, kind: string, questionType: string | undefined): string {
	if (tool === "probe") return "Probe";
	if (tool === "recall") return "Recall";
	if (kind === "quiz") return questionType === "predict" ? "Prediction" : "Check";
	if (kind === "explain") return "Explain";
	return "Question";
}

export interface QuestionCardContent {
	label: string;
	kind: "quiz" | "ask";
	multiSelect: boolean;
	question: HTMLElement;
	context: HTMLElement | null;
	options: HTMLElement[];
	optionLetters?: readonly (string | undefined)[];
}

export function questionCardStandIn(doc: Document, c: QuestionCardContent): { question: HTMLElement; options: HTMLElement; confidence: HTMLElement | null } {
	const el = (tag: string, className: string, ...children: (Node | string)[]) => {
		const node = doc.createElement(tag);
		node.className = className;
		node.append(...children);
		return node;
	};
	const contents = (live: HTMLElement) => [...live.childNodes].map((n) => (n instanceof HTMLElement ? cloneWithImageSizes(n) : n.cloneNode(true)));
	const question = el("div", "",
		el("div", QC_LABEL, c.label + (c.multiSelect ? " · select all that apply" : "")),
		el("div", QC_QUESTION, ...contents(c.question)),
	);
	if (c.context) question.append(el("div", QC_CONTEXT, ...contents(c.context)));
	const mark = (round: boolean) => el("span", cn(QC_OPTION_MARK, round ? "rounded-full" : "rounded-sm", "border-muted-foreground/40"));
	const list = el("div", QC_OPTION_LIST);
	for (const [i, option] of c.options.entries()) {
		const icon = mark(!c.multiSelect);
		const letter = c.optionLetters?.[i];
		if (letter) icon.append(el("span", QC_OPTION_LETTER, letter));
		list.append(el("button", QC_OPTION_ROW, icon, el("span", "", ...contents(option))));
	}
	if (c.kind === "quiz") list.append(el("button", cn(QC_OPTION_ROW, "border-dashed"), mark(true), el("span", "", "I don't know")));
	if (c.kind === "ask") {
		const input = el("div", cn(pathInputClassName(true), QC_OTHER_INPUT));
		input.dataset.empty = "true";
		input.dataset.placeholder = OTHER_PLACEHOLDER;
		list.append(el("div", cn(QC_OPTION_ROW, "border-dashed"), mark(!c.multiSelect), input));
	}
	const options = el("div", "", list);
	const confidence = c.kind === "quiz"
		? el("div", CONFIDENCE_ROW_PAD,
			el("div", QC_CONFIDENCE_ROW,
				el("span", QC_CONFIDENCE_LABEL, "Confidence"),
				el("div", QC_CONFIDENCE_TRACK),
				el("span", QC_CONFIDENCE_VALUE, "50%")))
		: null;
	return { question, options, confidence };
}

export interface QuestionDockProps {
	viewReader?: ViewReaderRef<NativeQuestionViewState>;
	toolName: "quiz" | "probe" | "ask_user_question" | "explain" | "recall";
	toolCallId: string;
	input: QuizToolInput | AskToolInput | ExplainToolInput;
	expanded: boolean;
	reveal?: boolean;
	onExpand: () => void;
	onSubmit: (output: QuestionAnswerData) => void;
	onPrepareSubmission?: PrepareBuiltinSubmission;
	hasPendingInput?: (question: QuestionData) => boolean;
	preparing?: boolean;
	initialDraft?: QuestionFormDraft;
	onSaveDraft?: (draft: QuestionFormDraft) => void;
	onEscape?: () => void;
	workingRef?: { current: string };
	active?: boolean;
	phase?: Phase3;
	dictationClaim?: boolean;
	compactionRunning?: boolean;
	layoutRequest?: QuestionLayoutRequest | null;
	onLayout?: (layout: QuestionLayout | null) => void;
}

export function QuestionDock({
	viewReader,
	toolName,
	toolCallId,
	input,
	expanded,
	reveal = false,
	onExpand,
	onSubmit,
	onPrepareSubmission,
	hasPendingInput,
	preparing,
	initialDraft,
	onSaveDraft,
	onEscape,
	phase = "probe",
	dictationClaim = true,
	compactionRunning = false,
	workingRef,
	layoutRequest,
	onLayout,
}: QuestionDockProps) {
	const canonical =
		toolName === "probe" ? "quiz" : toolName === "recall" ? "explain" : toolName;
	const toolLabel = toolName === "probe" ? "Probe" : toolName === "recall" ? "Recall" : undefined;
	const parsed = useMemo(() =>
		canonical === "quiz" ? parseQuizInput(input) : canonical === "explain" ? parseExplainInput(input) : parseAskInput(input), [canonical, input]);
	if (!parsed) {
		return <MalformedQuestion />;
	}
	return (
		<>
			{!expanded && (
				<QuestionDockBar
					toolName={canonical}
					question={parsed.question}
					onExpand={onExpand}
					variant={reveal ? "reveal" : "collapsed"}
					toolLabel={toolLabel}
					label={
						(canonical === "quiz" || canonical === "explain") &&
						normalizeQuizType((parsed as { type?: unknown }).type) === "predict"
							? "Prediction"
							: undefined
					}
				/>
			)}
			<div className={expanded ? "dock-variant" : "invisible h-0 overflow-hidden"}>
				<QuestionDockForm
					viewReader={viewReader}
					toolName={toolName}
					toolCallId={toolCallId}
					input={parsed}
					phase={phase}
					active={expanded}
					onSubmit={onSubmit}
					onPrepareSubmission={onPrepareSubmission}
					hasPendingInput={hasPendingInput}
					preparing={preparing}
					initialDraft={initialDraft}
					onSaveDraft={onSaveDraft}
					onEscape={onEscape}
					workingRef={workingRef}
					dictationClaim={dictationClaim}
					compactionRunning={compactionRunning}
					layoutRequest={layoutRequest}
					onLayout={onLayout}
				/>
			</div>
		</>
	);
}

export function QuestionDockBar({
	toolName,
	question,
	onExpand,
	variant = "collapsed",
	label,
	toolLabel,
}: {
	toolName: "quiz" | "ask_user_question" | "explain";
	question: string;
	onExpand: () => void;
	variant?: "collapsed" | "reveal";
	label?: string;
	toolLabel?: string;
}) {
	if (variant === "reveal") {
		return (
			<button
				type="button"
				data-testid="teach-check-reveal"
				onClick={onExpand}
				className="dock-variant flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40"
			>
				<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
					<PlayIcon className="size-3.5" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block text-sm font-medium">Check your understanding</span>
					<span className="block text-xs text-muted-foreground">
						<QuestionPreview>{question}</QuestionPreview>
					</span>
				</span>
				<span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
					Open <ChevronRightIcon className="size-3.5" />
				</span>
			</button>
		);
	}
	return (
		<button
			type="button"
			data-testid="question-dock-bar"
			onClick={onExpand}
			className="dock-variant flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm transition-colors hover:bg-accent/40"
		>
			<span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
				{label ??
							toolLabel ??
							(toolName === "quiz" ? "Check" : toolName === "explain" ? "Explain" : "Question")}
			</span>
			<span className="min-w-0 flex-1 text-muted-foreground">
				<QuestionPreview>{question}</QuestionPreview>
			</span>
			<span className="flex shrink-0 items-center gap-1 text-xs font-medium">
				Answer <ArrowDownIcon className="size-3.5" />
			</span>
		</button>
	);
}

function QuestionDockForm({
	viewReader,
	toolName,
	toolCallId,
	input,
	phase = "probe",
	active,
	onSubmit,
	onPrepareSubmission,
	hasPendingInput,
	preparing,
	initialDraft,
	onSaveDraft,
	onEscape,
	dictationClaim = true,
	compactionRunning = false,
	workingRef,
	layoutRequest,
	onLayout,
}: Omit<QuestionDockProps, "expanded" | "onExpand" | "reveal">) {
	const kind = toolQuestionKind(toolName);
	const controller = useOptionalInteractionLayers();
	const rootRef = useRef<HTMLDivElement>(null);
	const questionPartRef = useRef<HTMLDivElement>(null);
	const optionsRef = useRef<HTMLDivElement>(null);
	const confidenceRef = useRef<HTMLDivElement>(null);

	const qd = useMemo<QuestionData>(() => {
		const quizInput = kind === "quiz" ? (input as QuizToolInput) : null;
		const askInput = kind === "ask" ? (input as AskToolInput) : null;
		const explainInput = kind === "explain" ? (input as ExplainToolInput) : null;
		const multi = input instanceof Object && "multiSelect" in input ? input.multiSelect === true : false;
		const mode: QuestionMode =
			kind === "quiz"
				? multi
					? "multi-select"
					: "single-select"
				: askInput?.options?.length
					? multi
						? "multi-select"
						: "single-select"
						: "text";
		const { options: ordered, optionOrder } = questionDisplayOptions(quizInput?.options ?? askInput?.options, kind, multi, toolCallId);
		const q: QuestionData = {
			id: toolCallId,
			kind,
			questionType: kind === "quiz" ? normalizeQuizType((input as { type?: unknown }).type) : undefined,
			question: input.question,
			context: input.details,
			mode,
			options: ordered,
			optionOrder,
			createdAt: new Date().toISOString(),
		};
		if (quizInput) {
			const resolved = resolveCorrect(quizInput.correctAnswer, ordered);
			if (resolved.error) console.error("[quiz] correctAnswer did not resolve:", resolved.error);
			q.correctIndices = resolved.indices;
			q.explanation = quizInput.explanation;
		}
		if (explainInput) {
			q.committedAnswer = explainInput.correctAnswer;
		}
		return q;
	}, [toolCallId, kind, input]);

	const [sel, setSel] = useState<DockSelection>(() => initialDraft?.selection ?? emptyDockSelection());
	const [thinking, setThinking] = useState(initialDraft?.thinking ?? "");
	const [other, setOther] = useState(initialDraft?.other ?? "");
	const [text, setText] = useState(initialDraft?.text ?? "");
	useEffect(() => {
		if (workingRef) workingRef.current = (qd.mode === "text" ? text : thinking).trim();
	}, [workingRef, qd.mode, text, thinking]);
	useEffect(() => () => { if (workingRef) workingRef.current = ""; }, [workingRef]);
	const thinkingTextRef = useRef(initialDraft?.thinking ?? "");
	const answerTextRef = useRef(initialDraft?.text ?? "");
	const [confIdx, setConfIdx] = useState<number>(initialDraft?.confidenceIndex ?? DEFAULT_CONFIDENCE_INDEX);
	const selectMode: SelectMode = qd.mode === "multi-select" ? "multi-select" : "single-select";

	useDictationTarget(
		useCallback(
			(t: string) => {
				if (qd.mode === "text") {
					const v = joinDictation(answerTextRef.current, t);
					answerTextRef.current = v;
					setText(v);
				} else {
					const v = joinDictation(thinkingTextRef.current, t);
					thinkingTextRef.current = v;
					setThinking(v);
				}
			},
			[qd.mode],
		),
		dictationClaim,
	);

	const toggle = (idx: number) => setSel(toggleOption(selectMode, sel, idx));

	const nativeCanSubmit =
		qd.mode === "text"
			? text.trim().length > 0
			: sel.dontKnow || (sel.otherSelected && other.trim().length > 0) || sel.selected.size > 0;

	const canSubmit = nativeCanSubmit || hasPendingInput?.(qd) === true;
	const currentQuestion = useRef(qd); currentQuestion.current = qd;
	const mounted = useRef(true);
	useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
	const formValues = useRef({ sel, other, confIdx }); formValues.current = { sel, other, confIdx };
	useLayoutEffect(() => {
		if (!viewReader) return;
		const read = (): NativeQuestionViewState => {
			const { sel, other, confIdx } = formValues.current;
			return { question: qd, draft: { dontKnow: sel.dontKnow,
				values: [...sel.selected].flatMap(index => qd.options[index] ? [qd.options[index]!.value] : []),
				otherSelected: sel.otherSelected, other, text: answerTextRef.current, thinking: thinkingTextRef.current,
				...(kind === "quiz" ? { confidence: CONFIDENCE_STOPS[confIdx] } : {}) } };
		};
		viewReader.current = read;
		return () => { if (viewReader.current === read) viewReader.current = null; };
	}, [viewReader, qd, kind]);
	const viewPresentationKey = JSON.stringify({ ...toClientQuestion(qd), questionType: qd.questionType });
	useLayoutEffect(() => { viewReader?.changed?.(); }, [viewReader, sel, other, text, thinking, confIdx, viewPresentationKey]);
	const submit = () => {
		if (!canSubmit || compactionRunning || preparing) return;
		if (onPrepareSubmission) {
			onPrepareSubmission({ question: qd, isCurrent: () => mounted.current && currentQuestion.current === qd && isInteractionScopeEligible(rootRef.current, controller), capture: captureRequest });
			return;
		}
		if (!isDictationActive()) {
			doSubmit();
			return;
		}
		void finishDictation().then(doSubmit);
	};
	const captureRequest = (): AnswerRequest => {
		const { sel, other, confIdx } = formValues.current;
		const req: AnswerRequest = {
			dontKnow: sel.dontKnow,
			values: [...sel.selected].map((i) => qd.options[i]!.value),
			other: sel.otherSelected ? other : undefined,
			text: qd.mode === "text" ? answerTextRef.current : undefined,
			thinking: qd.mode !== "text" ? thinkingTextRef.current.trim() || undefined : undefined,
			confidence: kind === "quiz" ? CONFIDENCE_STOPS[confIdx] : undefined,
		};
		onSaveDraft?.({
			selection: { ...sel, selected: new Set(sel.selected) },
			thinking: thinkingTextRef.current,
			other,
			text: answerTextRef.current,
			confidenceIndex: confIdx,
		});
		return req;
	};
	const doSubmit = () => {
		if (!canSubmit) return;
		onSubmit(buildAnswer(qd, captureRequest(), toolName));
	};

	useEnterSubmits(submit, rootRef);

	const selectOther = () => setSel(toggleOther(selectMode, sel));

	const [kbdIdx, setKbdIdx] = useState<number | null>(null);
	const otherInputRef = useRef<HTMLDivElement>(null);
	const thinkingRef = useRef<HTMLDivElement>(null);
	const optionCount = qd.mode === "text" ? 0 : qd.options.length;
	const rowCount = qd.mode === "text" ? 0 : optionCount + 1;

	const kbdAct = (idx: number) => {
		if (idx < optionCount) toggle(idx);
		else if (kind === "quiz")
			setSel((prev) => ({ ...prev, selected: new Set(), otherSelected: false, dontKnow: !prev.dontKnow }));
		else {
			if (sel.otherSelected) setSel((prev) => ({ ...prev, otherSelected: false, dontKnow: false }));
			else {
				otherInputRef.current?.focus();
				selectOther();
			}
		}
	};

	const focusRow = (idx: number) => {
		const row = rootRef.current?.querySelector(`[data-kbdrow="${idx}"]`) as HTMLElement | null;
		if (!row) return;
		const el = (row.querySelector("input, [data-file-path-input]") as HTMLElement | null) ?? row;
		el.focus();
	};

	useEffect(() => {
		if (!active || rowCount === 0) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (!isInteractionScopeEligible(rootRef.current, controller)) return;
			const t = e.target as HTMLElement | null;
			const typing =
				!!t &&
				((t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range") ||
					t.tagName === "TEXTAREA" ||
					t.isContentEditable);
			const modded = e.altKey || e.metaKey || e.ctrlKey;
			if (e.key === "Tab" && !e.shiftKey && !modded) {
				e.preventDefault();
				e.stopPropagation();
				if (t?.closest?.("[data-kbdrow]")) thinkingRef.current?.focus();
				else {
					const idx = kbdIdx ?? 0;
					setKbdIdx(idx);
					focusRow(idx);
				}
				return;
			}
			if (typing || modded) return;
			if (e.key === "ArrowDown") {
				e.preventDefault();
				const next = Math.min((kbdIdx ?? -1) + 1, rowCount - 1);
				setKbdIdx(next);
				if (t?.closest?.("[data-kbdrow]")) focusRow(next);
			} else if (e.key === "ArrowUp") {
				e.preventDefault();
				const next = Math.max((kbdIdx ?? rowCount) - 1, 0);
				setKbdIdx(next);
				if (t?.closest?.("[data-kbdrow]")) focusRow(next);
			} else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
				if (kind !== "quiz" || sel.dontKnow) return;
				e.preventDefault();
				setConfIdx((i) =>
					Math.min(
						CONFIDENCE_STOPS.length - 1,
						Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)),
					),
				);
				confidenceRef.current?.scrollIntoView({ block: "nearest" });
			} else if (e.key === " ") {
				if (kbdIdx === null) return;
				e.preventDefault();
				kbdAct(kbdIdx);
			} else if (e.key === "Enter") {
				if (kbdIdx === null || !canSubmit) return;
				e.preventDefault();
				submit();
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	});

	useEffect(() => {
		if (kbdIdx === null) return;
		rootRef.current
			?.querySelector(`[data-kbdrow="${kbdIdx}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [kbdIdx]);

	const switchPosition = useRef<{ anchors: ReturnType<typeof captureReadingPosition>; focused: Element | null } | null>(null);
	const readingPosition = useRef<{ id: string; anchors: ReturnType<typeof captureReadingPosition> } | null>(null);
	const holdingPosition = useRef(false);
	const trackPosition = layoutRequest != null;
	useIsoLayoutEffect(() => {
		const question = questionPartRef.current;
		if (!trackPosition || !question) return;
		return trackReadingPosition(question, () => optionsRef.current, (anchors) => {
			if (!holdingPosition.current) readingPosition.current = { id: qd.id, anchors };
		});
	}, [trackPosition, qd.id]);

	const layout = useQuestionLayout({
		cacheId: qd.id,
		request: layoutRequest ?? null,
		identity: qd,
		live: () => {
			const root = rootRef.current;
			const question = questionPartRef.current;
			if (!root || !question) return null;
			return { root, question, options: optionsRef.current, observe: [question, optionsRef.current] };
		},
		parts: (live) => ({ root: live.root, question: live.question, options: live.options, confidence: confidenceRef.current }),
		onLayout,
		onSwitch: (_, to) => {
			const question = questionPartRef.current;
			const saved = readingPosition.current;
			const anchors = saved?.id === qd.id ? saved.anchors : question ? captureReadingPosition(question, optionsRef.current, to?.kind === "columns") : [];
			const root = rootRef.current;
			switchPosition.current = {
				anchors: to?.kind === "columns" ? anchors : anchors.filter((a) => a.edge === "top" && a.section === question),
				focused: root && visibleFocused(root),
			};
		},
	});
	const columns = layout?.kind === "columns" ? layout : null;

	const arrangement = columns ? "columns" : "stacked";
	useIsoLayoutEffect(() => {
		const root = rootRef.current;
		const position = switchPosition.current;
		switchPosition.current = null;
		if (!position || !root) return;
		const { anchors, focused } = position;
		if (!anchors.length && !focused) return;
		holdingPosition.current = true;
		return holdAcrossSwitch(root, () => {
			restoreReadingPosition(anchors);
			if (focused && root.ownerDocument.activeElement === focused) revealFocused(root);
		}, { onStop: () => { holdingPosition.current = false; } });
	}, [arrangement, qd.id]);

	const confidenceRow = kind === "quiz" ? (
			<div ref={confidenceRef} data-question-confidence="" className={CONFIDENCE_ROW_PAD}>
				<div className={QC_CONFIDENCE_ROW}>
					<span
						className={cn(
							QC_CONFIDENCE_LABEL,
							sel.dontKnow ? "text-muted-foreground/50" : "text-muted-foreground",
						)}
					>
						Confidence
					</span>
					<div
						className={cn(QC_CONFIDENCE_TRACK, sel.dontKnow && "opacity-40")}
						data-testid="confidence-track"
					>
						<div
							aria-hidden
							data-testid="confidence-rail"
							className="pointer-events-none absolute top-1/2 left-2 right-2 h-1.5 -translate-y-1/2 rounded-full border border-border"
							style={confidenceRailStyle(CONFIDENCE_STOPS[confIdx]!)}
						/>
						<input
							type="range"
							min={0}
							max={100}
							step={1}
							value={CONFIDENCE_STOPS[confIdx]}
							disabled={sel.dontKnow}
							aria-label="Confidence — the probability your selected answer is correct"
							aria-valuetext={`${CONFIDENCE_STOPS[confIdx]} percent`}
							title="The probability your selected answer is correct — 50% is a coin flip. Adjust with ←/→."
							data-testid="confidence-slider"
							onChange={(e) => {
								const v = Number(e.target.value);
								let best = 0;
								for (let i = 1; i < CONFIDENCE_STOPS.length; i++) {
									if (Math.abs(CONFIDENCE_STOPS[i]! - v) < Math.abs(CONFIDENCE_STOPS[best]! - v)) best = i;
								}
								setConfIdx(best);
							}}
							style={{ color: CONFIDENCE_COLORS[confIdx] }}
							className={cn(
								"absolute inset-0 h-4 w-full cursor-pointer appearance-none bg-transparent outline-none",
								"[&::-webkit-slider-runnable-track]:h-4 [&::-webkit-slider-runnable-track]:bg-transparent",
								"[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-current",
								"[&::-moz-range-track]:h-4 [&::-moz-range-track]:bg-transparent",
								"[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-current",
							)}
						/>
					</div>
					<span
						data-testid="confidence-value"
						className={cn(
							QC_CONFIDENCE_VALUE,
							sel.dontKnow && "text-muted-foreground/50",
						)}
					>
						{sel.dontKnow ? "—" : `${CONFIDENCE_STOPS[confIdx]}%`}
					</span>
				</div>
			</div>
	) : null;

	const questionPart = (
		<div ref={questionPartRef} data-question-part="">
			<div className={QC_LABEL}>
				{questionCardLabel(toolName, kind, qd.questionType)}
				{qd.mode === "multi-select" && " · select all that apply"}
			</div>
			<div className={QC_QUESTION}>
				<ToolContentResponse>{qd.question}</ToolContentResponse>
			</div>
			{qd.context && (
				<div className={QC_CONTEXT}>
					<ToolContentResponse>{qd.context}</ToolContentResponse>
				</div>
			)}
		</div>
	);
	const optionList = qd.mode === "text" ? null : (
		<div ref={optionsRef} data-question-options="">
			<div className={QC_OPTION_LIST} role={qd.mode === "multi-select" ? "group" : "radiogroup"}>
				{qd.options.map((opt, i) => {
					const isSel = sel.selected.has(i);
					const letter = displayedOptionLetter(qd.optionOrder, i + 1);
					return (
						<button
							key={opt.value}
							type="button"
							role={qd.mode === "multi-select" ? "checkbox" : "radio"}
							aria-checked={isSel}
							data-kbdrow={i}
							onClick={() => toggle(i)}
							className={cn(
								QC_OPTION_ROW,
								isSel ? "border-primary bg-accent" : "hover:bg-accent/50",
								i === kbdIdx && !isSel && "ring-1 ring-border bg-accent/40",
							)}
						>
							<span
								className={cn(
									QC_OPTION_MARK,
									qd.mode === "multi-select" ? "rounded-sm" : "rounded-full",
									isSel ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
								)}
							>
								{letter ? (
									<span data-option-letter={letter} className={cn(QC_OPTION_LETTER, !isSel && "text-muted-foreground/70")}>
										{letter}
									</span>
								) : isSel && (
									<span className={cn(qd.mode === "multi-select" ? "text-base leading-none" : "size-1.5 rounded-full bg-current")}>
										{qd.mode === "multi-select" ? "✓" : ""}
									</span>
								)}
							</span>
							<span>
								<ToolContentResponse>{opt.label}</ToolContentResponse>
								{kind !== "quiz" && opt.description && (
									<ToolContentResponse className="lh-prose block text-xs text-muted-foreground">
										{opt.description}
									</ToolContentResponse>
								)}
							</span>
						</button>
					);
				})}

				{kind === "quiz" && (
					<button
						type="button"
						onClick={() =>
							setSel((prev) => ({ ...prev, selected: new Set(), otherSelected: false, dontKnow: !prev.dontKnow }))
						}
						data-kbdrow={optionCount}
						aria-pressed={sel.dontKnow}
						className={cn(
							QC_OPTION_ROW, "border-dashed",
							sel.dontKnow ? "border-primary text-foreground" : "text-muted-foreground",
							kbdIdx === optionCount && !sel.dontKnow && "ring-1 ring-border bg-accent/40",
						)}
					>
						<span
							className={cn(
								QC_OPTION_MARK, "rounded-full",
								sel.dontKnow
									? "border-primary bg-primary text-primary-foreground"
									: "border-muted-foreground/40",
							)}
						>
							{sel.dontKnow && <span className="size-1.5 rounded-full bg-current" />}
						</span>
						<span>I don't know</span>
					</button>
				)}

				{kind === "ask" && (
					<div
						role={qd.mode === "multi-select" ? "checkbox" : "radio"}
						aria-checked={sel.otherSelected}
						data-testid="other-option"
						data-kbdrow={optionCount}
						onClick={selectOther}
						className={cn(
							QC_OPTION_ROW,
							sel.otherSelected ? "border-primary bg-accent" : "border-dashed hover:bg-accent/50",
							kbdIdx === optionCount && !sel.otherSelected && "ring-1 ring-border bg-accent/40",
						)}
					>
						<span
							className={cn(
								QC_OPTION_MARK,
								qd.mode === "multi-select" ? "rounded-sm" : "rounded-full",
								sel.otherSelected
									? "border-primary bg-primary text-primary-foreground"
									: "border-muted-foreground/40",
							)}
						>
							{sel.otherSelected && (
								<span className={cn(qd.mode === "multi-select" ? "text-base leading-none" : "size-1.5 rounded-full bg-current")}>
									{qd.mode === "multi-select" ? "✓" : ""}
								</span>
							)}
						</span>
						<PathInput
							ref={otherInputRef}
							singleLine
							value={other}
							onValueChange={(value) => {
								setOther(value);
								setSel((prev) => (prev.otherSelected ? prev : toggleOther(selectMode, prev)));
							}}
							onKeyDown={(e) => {
								if (!isInteractionScopeEligible(e.currentTarget, controller)) return;
								if (e.key === "Escape") {
									controller?.claimEscape(e);
									e.preventDefault();
									e.stopPropagation();
									e.currentTarget.blur();
									setKbdIdx(optionCount);
								}
									if (e.key === "Enter") {
										e.preventDefault();
										submit();
									}
							}}
							placeholder={OTHER_PLACEHOLDER}
							className={QC_OTHER_INPUT}
							onClick={(e) => e.stopPropagation()}
						/>
					</div>
				)}
			</div>
		</div>
	);

	return (
		<div ref={rootRef} data-testid="question-dock" data-question-layout={columns ? "columns" : "stacked"} className="relative">
			<div
				data-dock-height-region={columns ? "" : undefined}
				data-dock-scroll-area={columns ? undefined : ""}
				data-session-find-root=""
				data-testid={columns ? "question-columns" : undefined}
				className={columns ? "grid" : cn("max-h-[var(--dock-max-h,55dvh)] overflow-y-auto", STACKED_AREA_PAD)}
				style={columns ? { gridTemplateColumns: `minmax(0, 1fr) ${columns.answer}px` } : undefined}
			>
				<div
					data-dock-scroll-area={columns ? "" : undefined}
					className={columns ? cn("max-h-[var(--dock-max-h,55dvh)] min-w-0 overflow-y-auto", QUESTION_COLUMN_PAD) : "contents"}
				>
					{questionPart}
				</div>
				<div className={columns ? cn("max-h-[var(--dock-max-h,55dvh)] min-h-0 min-w-0", ANSWER_COLUMN_FRAME) : "contents"}>
					<div
						data-dock-scroll-area={columns ? "" : undefined}
						className={columns ? cn("flex min-h-0 flex-col overflow-y-auto", ANSWER_OPTIONS_PAD) : "contents"}
					>
						{optionList}
						{confidenceRow}
					</div>
				</div>
			</div>

			<form
				className="border-t border-border/60 p-1.5"
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<div
					data-testid={qd.mode === "text" ? "answer-field" : "thinking-field"}
					className="rounded-[10px] border border-border/70 bg-background/60 transition-colors focus-within:border-primary/50"
				>
					<div className="px-2.5 pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
						{qd.mode === "text" ? "Your answer" : "YOUR THINKING"}
					</div>
					{qd.mode === "text" ? (
						<PathInput
							value={text}
							onValueChange={(value) => {
								answerTextRef.current = value;
								setText(value);
							}}
							onKeyDown={(e) => {
								if (!isInteractionScopeEligible(e.currentTarget, controller)) return;
								if (e.key === "Escape" && onEscape) {
									e.preventDefault();
									e.stopPropagation();
									controller?.claimEscape(e);
									onEscape();
									return;
								}
								if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
									e.preventDefault();
									submit();
								}
							}}
							placeholder="Type your answer…"
							className="field-sizing-content lh-input max-h-48 min-h-10 w-full resize-none bg-transparent px-2.5 py-2 outline-none placeholder:text-muted-foreground"
						/>
					) : (
						<PathInput
							ref={thinkingRef}
							value={thinking}
							onValueChange={(value) => {
								thinkingTextRef.current = value;
								setThinking(value);
							}}
							onKeyDown={(e) => {
								if (!isInteractionScopeEligible(e.currentTarget, controller)) return;
								if (e.key === "Escape" && onEscape) {
									e.preventDefault();
									e.stopPropagation();
									controller?.claimEscape(e);
									onEscape();
									return;
								}
								if (e.key === "Enter" && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
									e.preventDefault();
									submit();
								}
							}}
							placeholder="Why this answer? Whatever comes to mind."
							className={cn(
								"field-sizing-content lh-input max-h-48 w-full resize-none bg-transparent px-2.5 py-2 outline-none placeholder:text-muted-foreground/70",
								phase === "teach" ? "min-h-[4.5rem]" : "min-h-10",
							)}
						/>
					)}
					<div className="flex items-center justify-between gap-2 p-1">
						<span aria-hidden className="pl-1.5 text-xs text-muted-foreground">
								{compactionRunning ? "compacting session…" : "↵ submits · ⇧↵ newline"}
						</span>
						<Button
							type="submit"
							disabled={!canSubmit || compactionRunning || preparing}
							className="ml-auto h-9 rounded-[6px] px-3.5 text-sm font-medium"
						>
							Submit answer
						</Button>
					</div>
				</div>
			</form>
		</div>
	);
}
