import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { LhMessage } from "../native-messages.ts";
import type { Phase3 } from "../phases.ts";
import type { PlanNodeStatus, PlanTree } from "./plan.ts";
import type { EmissionStats } from "./graph.ts";

/** Session kind: teach is the default when a saved record omits kind.
 * Practice uses the adaptive-practice agent without teaching extraction or
 * graph writes. Reading an absent kind does not require a record migration. */
export type ChatKind = "teach" | "practice";

/** One persisted native session under data/chats/<id>.json. Messages retain
 * native agent history; transcript rendering groups them into a separate view.
 * Usage, images, plan state and side conversations are session-owned records. */
export interface ChatRecord {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	messages: LhMessage[];
	/** Session-local processed pictures; artifact records carry references only. */
	imageSnapshots?: Record<string, ImageSnapshot>;
	/** The session's kind; an absent field reads as teach. */
	kind?: ChatKind;
	/** The session's plan tree, written by the native plan tools. */
	tree?: PlanTree;
	/** Append-only usage log, separate from message history: one entry per billed
	 * turn, deduplicated by request identity. messageId associates usage with the
	 * transcript; token/cost aggregates are computed from the log at read time. */
	turns?: TurnUsage[];
	/** Append-only background-extraction usage for this chat, separate from
	 * messages. Finished runs include failed runs with usage; appends are
	 * idempotent by startedAt. */
	extractions?: ExtractionRunUsage[];
	/** Per-chat model/thinking overrides for the conversation agents. */
	settings?: ChatSettings;
	/** Durable clarification threads. Each explanation and associated check
	 * shares one thread. Every main request appends new raw exchanges across
	 * all threads; already-recorded teacher history is never rewritten. */
	sideChats?: SideChatThread[];
	/** Schema version. Absence denotes version 1; writes stamp the current
	 * supported version. Reads refuse records stamped newer than this build
	 * so a downgraded app cannot rewrite an unsupported record. */
	version?: number;
}

export const CURRENT_CHAT_VERSION = 2;

/** Per-session model and thinking choices for native conversation agents.
 * Each absent field falls back independently to the strong model slot; no
 * configured model means conversation work is unavailable. Choices resolve
 * when composing a turn, not midway through an active request. Background
 * worker roles use their own model resolution. */
export interface ChatSettings {
	/** Explicit provider-qualified model coordinates from the host catalog. */
	model?: { provider: string; id: string };
	/** pi thinking level — must be in the chosen model's supported list
	 *  (getSupportedThinkingLevels; enforced by the settings route). */
	thinkingLevel?: ThinkingLevel;
}


/** One pipeline stage's model usage — the stage's model + every step it
 *  billed (CallUsage per agent step). Steps, not a sum: cost and context
 *  folds happen at read time (core/prices.ts). */
export interface ExtractionStageUsage {
	/** The model that ran this stage, provider-qualified ("provider:id")
	 * for key-independent Pi catalog lookup at read time. */
	model: string;
	steps: CallUsage[];
}

/** One finished (or failed mid-flight) extraction run's usage record.
 *  Appended to the chat's `extractions` log when the run ends — success or
 *  failure, because money was spent either way; `stats` is present only
 *  when the merger actually ran. */
export interface ExtractionRunUsage {
	/** The run's registry startedAt (ms) — the idempotency key. */
	startedAt: number;
	at: string;
	durationMs: number;
	/** What the run merged into the graph; absent when it failed first. */
	stats?: EmissionStats;
	/** Model usage per stage, in pipeline order (merger is deterministic —
	 *  no model call, no entry). */
	stages: {
		extractor: ExtractionStageUsage;
		auditor: ExtractionStageUsage;
		/** Extract files images (item 26): the Vision call that described the image. */
		imageReader?: ExtractionStageUsage;
	};
}

/** Where a side thread sits in the transcript: after one paragraph-level
 *  block (Streamdown's markdown block split) of one teacher prose part.
 *  Settled teacher prose never changes, so (partId, blockIndex) is stable. */
export interface SideChatAnchor {
	/** The native assistant message carrying the prose. */
	messageId: string;
	/** projectView's text-part identity (`<messageId>-t<n>`). */
	partId: string;
	/** 0-based block index inside that part's rendered markdown. */
	blockIndex: number;
	/** The block's markdown source when the thread was opened — the
	 *  default quote, and the anchor's text if the record is ever re-split. */
	blockText: string;
}

/** One message in a side thread. Plain text, never native pi history: the
 *  thread is replayed to the side model as user/assistant text turns. */
export interface SideChatMessage {
	id: string;
	role: "user" | "assistant";
	/** The learner's question, or the side answer (markdown). */
	text: string;
	/** user only: the passages the learner attached to this question. */
	quotes?: string[];
	/** Matching canonical Tutor quote links retain each passage's actual
	 * native source and exact-text selector, independent of segment identity.
	 * Legacy string-only quotes remain readable without a guessed target. */
	quoteCitations?: string[];
	/** ISO time the message was saved. */
	at: string;
	/** assistant only: provider-qualified model ("provider:id"). */
	model?: string;
	/** Idempotency identity of the ask/retry producing this reply. */
	requestId?: string;
	/** assistant only: the learner stopped the answer; `text` is partial. */
	stopped?: boolean;
	/** Delivery snapshot only: this reply was still generating at capture. */
	pending?: boolean;
	/** assistant only: the call failed; `text` is whatever arrived. */
	error?: string;
}

/** One side thread per explanation and associated question, displayed in
 * the shared floating/docked companion rather than inline windows. */
export interface SideChatThread {
	id: string;
	anchor: SideChatAnchor;
	/** Saved open/closed state for this thread. */
	open: boolean;
	createdAt: string;
	messages: SideChatMessage[];
	/** Compatibility snapshot retained when reading records that use a one-shot
	 * context cutoff. Current delivery uses immutable native update entries. */
	contextSnapshot?: SideChatMessage[];
}

/** Persisted token accounting for one model call. Undefined means the
 * provider did not report that field; absence must not be interpreted as zero. */
export interface CallUsage {
	/** Pi-normalized fresh input tokens; cache buckets are disjoint. */
	inputTokens: number | undefined;
	outputTokens: number | undefined;
	/** Cached input tokens READ (billed at the cache-read rate, if any). */
	cacheReadTokens: number | undefined;
	/** Input tokens written to the cache this call; undefined when not reported. */
	cacheWriteTokens: number | undefined;
	/** Subset of cacheWriteTokens written with one-hour retention. Missing
	 * on older logs; new native captures explicitly record zero if absent. */
	cacheWrite1hTokens?: number;
	/** The reasoning portion of the output tokens. */
	reasoningTokens: number | undefined;
	/** API-dollar cost computed from the active model catalog when this call
	 * ran. Absent on older records, unpriced models, subscriptions, CLI and
	 * custom endpoints. */
	costUsd?: number;
}

/** Usage for one native conversation-handler invocation, including user and
 * wake turns. A tool-using turn may span several separately billed model calls.
 * Accounting is captured when the turn persists, including each call's costUsd
 * when priced; older calls without costUsd fall back to catalog lookup at read
 * time. */
export interface TurnUsage {
	/** Request identity for one handler invocation and the append-only log's
	 * idempotency key. Distinct from the transcript association in messageId. */
	id: string;
	/** The assistant message the turn produced — provenance, keys this
	 *  entry to the transcript (the block this turn "belongs" to). */
	messageId: string;
	at: string;
	/** The model that ran the turn, provider-qualified ("provider:id")
	 * for key-independent Pi catalog lookup at read time. */
	model: string;
	/** One entry per agent step (model call) in this turn. */
	steps: CallUsage[];
}

export const HANDOFF_TEXT =
	"Next: plan the full teaching arc from my current understanding to the goal understanding. " +
	"Apply the teaching methodology in your system prompt, and find the optimal way to teach me this. " +
	"Find the unconditional truths, plan the motivated derivations/discoveries, so every reasoning step has to land as obviously true. " +
	"Take your time here and really think this through. " +
	"When it's genuinely reasoned out, call plan_init and present the plan; I'll accept it or ask for changes.";

export const THINKING_LABEL = "Your thinking";

export const CONCLUDE_ACK_TEXT =
	"Problem concluded. Say your closing words about the learner's work if useful, then END YOUR TURN — no further tool calls. The next problem is NEVER posed here: it waits for the learner's explicit go-ahead (a *Next problem* message, or their own words asking for the next one). Between problems, answer their questions about the concluded one.";

export const NEXT_PROBLEM_TEXT =
	"[NEXT PROBLEM] — the learner's explicit go-ahead: pose the next problem now per the selection rules, or wrap the session in text if the arc is complete.";

export const COMPACTED_HISTORY_HEADER =
	"[SESSION HISTORY COMPACTED] The transcript before this point was summarized to fit the context window; the summary below replaces it. Everything after this message is the verbatim recent transcript.";


export interface PlanBlockData {
	kind: "full";
	at: string;
	current: string | null;
	nodes: Array<{ id: string; title: string; status: PlanNodeStatus }>;
	edges: Array<{ from: string; to: string }>;
}

/** Saved-session summary with a message count instead of full history.
 * Phase and pending-input flags derive from native transcript events.
 * Live turn/compaction state is added separately in ChatListItem, not
 * inferred from the saved record. */
export interface ChatSummary {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	/** Normalized kind (absent record field reads as teach). */
	kind: ChatKind;
	messageCount: number;
	/** Transcript-derived phase: probe ends at successful probe_done completion;
	 * plan ends at the first node-tagged teaching question call, not its answer. */
	phase: Phase3;
	/** An unanswered quiz/ask question is waiting for the learner. */
	pendingQuestion: boolean;
	/** A practice problem is posed but not concluded. False on teaching sessions. */
	pendingProblem: boolean;
	/** Saved per-session model/thinking choices included in the list payload. */
	settings?: ChatSettings;
}

/** Session-list row combining a saved summary with live server state.
 * busy means a native conversation turn is in flight; detached background
 * jobs do not make the session busy. These flags are not persisted status. */
export interface ChatListItem extends ChatSummary {
	busy: boolean;
	/** True while background context compaction holds the chat's model gate.
	 * Supplied by the live compaction registry, not by saved compaction markers. */
	compacting: boolean;
}

export interface SessionCoverage {
	totalMessages: number;
	coveredCount: number;
	uncoveredCount: number;
	coveredTokens: number;
	uncoveredTokens: number;
	running: boolean;
	lastFoldedAt: string | null;
}

/** One upright, metadata-free picture, stored once per session. */
export interface ImageSnapshot {
	mimeType: "image/png" | "image/jpeg";
	data: string;
	width: number;
	height: number;
}

export interface ShowImageDetails {
	path: string;
	caption?: string;
	mimeType: "image/png" | "image/jpeg";
	snapshotId: string;
	width: number;
	height: number;
}

export interface ArtifactPartProps {
	part: {
		type: string;
		state: string;
		toolCallId: string;
		input?: unknown;
		output?: unknown;
		problemInput?: unknown;
		reveal?: unknown;
	};
}
