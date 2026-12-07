/**
 * The LearnHarness client protocol (roadmap item 21,
 * docs/specs/client-protocol.md): the contract a client released separately
 * from the server (a phone app, the desktop app pointed at a remote
 * server) codes against. Modeled on T3 Code's packages/contracts (MIT,
 * Copyright (c) 2026 T3 Tools Inc.): its environment descriptor, its
 * ORCHESTRATION_PROTOCOL_VERSION and its compatibility messages.
 *
 * THE RULE. Client and server must speak the same CLIENT_PROTOCOL_VERSION
 * exactly. A change that would break a client built against this file
 * (removing or renaming a field, changing a type, changing a route) bumps
 * the version. A change a client can live without (a new route, a new
 * optional field) adds a capability string instead, and clients hide the
 * feature when the server doesn't list it.
 *
 * Dependency-free at runtime: Node built-ins nowhere, imports are type-only,
 * and the TypeScript is erasable, so any client bundler can import it. The
 * record types are the server's own (src/core), re-exported, so the two
 * can't drift apart. tests/client-protocol.test.ts fingerprints this file,
 * every repo declaration it reaches through the type checker, and the
 * pinned pi versions (the turn stream is pi's event shape): when that test fails,
 * decide bump or capability, then update the recorded fingerprint.
 */
import type { AgentEvent, AgentMessage } from "@earendil-works/pi-agent-core";
import type { ChatKind, ChatListItem, ChatRecord, ImageSnapshot, SessionCoverage } from "../core/contracts/chat.ts";
import type { ServerEvents, ServerEventType } from "../core/events.ts";
import type { ChatInput } from "../core/input-events.ts";
import type { AttachmentReference } from "../core/attachments.ts";
import type { GraphContextPick, LhMessage } from "../core/native-messages.ts";
import type { SessionPricing } from "../core/prices.ts";
import type { JobKind, JobRecord, JobStatus } from "../core/contracts/jobs.ts";
import type { ChatDeleteMode, ChatDeletionStats } from "../core/graph-deletion.ts";
import type { QuestionAnswerData } from "../core/question-core.ts";

export type { AttachmentReference, ChatDeleteMode, ChatDeletionStats, ChatInput, ChatKind, ChatListItem, ChatRecord, GraphContextPick, ImageSnapshot, JobKind, JobRecord, JobStatus, LhMessage, QuestionAnswerData, ServerEvents, ServerEventType, SessionCoverage, SessionPricing };

export const CLIENT_PROTOCOL_VERSION = 1;
export const PROTOCOL_HEADER = "x-learnharness-protocol";
/** The same, for streams whose client can't set headers (T3's socket query). */
export const PROTOCOL_QUERY_PARAM = "protocol";
export const PROTOCOL_INCOMPATIBLE = "protocol_incompatible";

export interface ProtocolIncompatibleResponse {
	error: string;
	code: typeof PROTOCOL_INCOMPATIBLE;
	protocolVersion: number;
}

export const OPENING_DELETED = "opening-deleted" as const;
export const OPENING_DELETED_V1 = "opening-deleted-v1";

export const ATTACHMENT_UPLOADS = "attachment-uploads-v1";
export const ATTACHMENT_FOLDERS = "attachment-folders-v1";
export const ATTACHMENT_STATUS = "attachment-status-v1";

export const SERVER_INFO_PATH = "/.well-known/learnharness/server";

export type AuthBootstrapMethod = "one-time-token" | "desktop-bootstrap";
export type AuthSessionMethod = "browser-session-cookie" | "bearer-access-token";

export interface ServerInfo {
	name: string;
	version: string;
	protocolVersion: number;
	auth: {
		required: true;
		bootstrapMethods: AuthBootstrapMethod[];
		sessionMethods: AuthSessionMethod[];
		sessionCookieName: string;
		tokenEndpoint: string;
	};
	capabilities: string[];
}

export interface ProtocolMismatch {
	reason: "client-too-old" | "server-too-old";
	/** T3's two messages, for the client to show as they are. */
	message: string;
}

export function protocolMismatch(info: Pick<ServerInfo, "name" | "protocolVersion">, clientVersion: number = CLIENT_PROTOCOL_VERSION): ProtocolMismatch | null {
	if (info.protocolVersion === clientVersion) return null;
	return info.protocolVersion > clientVersion
		? { reason: "client-too-old", message: `This app is too old for ${info.name}. Update the app to connect.` }
		: { reason: "server-too-old", message: `${info.name} runs an older LearnHarness. Update LearnHarness on ${info.name} to connect.` };
}

export function hasCapability(info: Pick<ServerInfo, "capabilities">, capability: string): boolean {
	return info.capabilities.includes(capability);
}

const segment = (value: string) => encodeURIComponent(value);

export const PROTOCOL_ROUTES = {
	serverInfo: SERVER_INFO_PATH,
	token: "/oauth/token",
	session: "/api/auth/session",
	chats: "/api/chats",
	chat: (chatId: string) => `/api/chats/${segment(chatId)}`,
	send: "/api/chat",
	turnStream: (chatId: string) => `/api/chats/${segment(chatId)}/stream`,
	abort: "/api/activity/abort",
	events: "/api/events",
	attachments: "/api/attachments",
	removeAttachment: (id: string) => `/api/attachments/${segment(id)}`,
	attachmentStatus: (id: string, chatId: string) => `/api/attachments/${segment(id)}?chatId=${segment(chatId)}`,
	renewAttachmentFolder: (id: string) => `/api/attachments/${segment(id)}`,
	startWithAttachments: "/api/attachments/start",
	image: (chatId: string, snapshotId: string) => `/api/chats/${segment(chatId)}/images/${segment(snapshotId)}`,
} as const;

export interface ErrorResponse {
	error: string;
	code?: string;
}

export interface TokenExchangeRequest {
	grant_type: "urn:ietf:params:oauth:grant-type:token-exchange";
	subject_token: string;
	subject_token_type: "urn:learnharness:params:oauth:token-type:pairing-code";
	requested_token_type?: "urn:ietf:params:oauth:token-type:access_token";
	client_label?: string;
	client_device_type?: "desktop" | "mobile" | "tablet" | "bot" | "unknown";
	client_os?: string;
}

export interface TokenExchangeResponse {
	access_token: string;
	issued_token_type: "urn:ietf:params:oauth:token-type:access_token";
	token_type: "Bearer";
}

export interface OAuthErrorResponse {
	error: string;
	error_description: string;
}

export type SessionStateResponse =
	| { authenticated: false }
	| { authenticated: true; sessionId: string; expiresAt?: string };

export interface ChatListResponse {
	chats: ChatListItem[];
}

export interface CreateChatRequest {
	title?: string;
	kind?: "practice";
	graphContext?: { propositions: GraphContextPick[] };
}

export interface CreateChatResponse {
	id: string;
	title: string;
}

export type ChatResponse = Omit<ChatRecord, "imageSnapshots"> & {
	pluginQuestionAvailability?: { questionId: string; status: "available" | "unavailable" } | undefined;
	pluginProblemAvailability?: { problemId: string; status: "available" | "unavailable" } | undefined;
	pricing: SessionPricing;
	turnInFlight: boolean;
	turnError?: string;
	compacting: boolean;
	unavailableAttachmentIds?: string[];
	coverage: SessionCoverage | null;
};

export type AttachmentTarget = { draftId: string } | { chatId: string };

export type AttachmentGrantRequest = AttachmentTarget & {
	name: string;
	mimeType: string;
	size: number;
};

export interface AttachmentGrantResponse {
	id: string;
	uploadUrl: string;
	expiresAt: number;
}

export type AttachmentFolderRequest = AttachmentTarget & {
	name: string;
	files: { path: string; mimeType: string; size: number }[];
};

export interface AttachmentFolderGrantResponse {
	id: string;
	expiresAt: number;
	files: { path: string; uploadUrl: string }[];
}

export interface AttachmentSend {
	attachmentUploadIds: string[];
	sendId: string;
}

export type StartWithAttachmentsRequest = CreateChatRequest & AttachmentSend & { draftId: string };

export interface SendRequest {
	chatId: string;
	input: ChatInput;
	attachmentUploadIds?: string[];
	sendId?: string;
}

export interface SendResponse {
	ok: true;
}

export type TurnStreamEvent =
	| AgentEvent
	| { type: "message_update"; message: AgentMessage }
	| { type: "error"; errorText: string }
	| { type: "turn-settled" };

export interface AbortTurnRequest {
	kind: "turn";
	id: string;
}

export type AbortTurnResponse = { ok: true } | { ok: false; reason: "not_running" };

export type EventFrame = { [T in ServerEventType]: { event: T; data: ServerEvents[T] } }[ServerEventType];


export const PRACTICE_CONTROLS_V1 = "practice-controls-v1";
export const BROWSER_HANDOFF_V1 = "browser-handoff-v1";

export const PRACTICE_CONTROL_ROUTES = {
	propositions: "/api/practice/propositions",
	dismiss: (chatId: string) => `/api/chats/${segment(chatId)}/dismiss`,
} as const;

export interface PracticePropositionsResponse {
	propositions: GraphContextPick[];
}

export interface PracticeDismissRequest {
	input: { type: "dismiss-problem"; problemCallId: string };
}

export type PracticeDismissResponse = { ok: true; parked?: true };

export const BROWSER_HANDOFF_ROUTES = {
	pairingToken: "/api/auth/pairing-token",
	chat: (chatId: string) => `/chat/${segment(chatId)}`,
	pair: (chatId: string, credential: string) => `/pair#token=${segment(credential)}&chat=${segment(chatId)}`,
} as const;

export interface PairingTokenRequest {
	label?: string;
}

export interface PairingTokenResponse {
	id: string;
	credential: string;
	expiresAt: string;
	label?: string;
	tailscaleOrigin?: string;
}

export const LESSON_VIEW_V1 = "lesson-view-v1";

export const LESSON_VIEW_ROUTES = {
	jobs: (chatId: string) => `/api/jobs?chatId=${segment(chatId)}`,
	dismiss: (chatId: string) => `/api/chats/${segment(chatId)}/dismiss`,
} as const;

export interface JobsResponse {
	jobs: JobRecord[];
	turnInFlight: boolean;
}

export interface QuestionDismissRequest {
	input: { type: "dismiss"; toolCallId: string; answer: QuestionAnswerData };
}

export type QuestionDismissResponse = { ok: true; parked?: true };

export const QUESTION_OPTION_ORDER_V1 = "question-option-order-v1";

export const CALL_USAGE_COST_V1 = "call-usage-cost-v1";

export const SESSION_BASICS_V1 = "session-basics-v1";

export const SESSION_BASICS_ROUTES = {
	rename: (chatId: string) => `/api/chats/${segment(chatId)}`,
	remove: (chatId: string, mode: ChatDeleteMode) => `/api/chats/${segment(chatId)}?mode=${mode}`,
	markdown: (chatId: string) => `/api/chats/${segment(chatId)}/markdown`,
} as const;

export interface RenameSessionRequest {
	title: string;
}

export interface RenameSessionResponse {
	title: string;
}

export interface DeleteSessionResponse {
	ok: true;
	mode: ChatDeleteMode;
	stats: ChatDeletionStats;
	jobsRemoved: number;
	graphRevision: number;
}
