import type { CallUsage, ExtractionRunUsage } from "./chat.ts";

/** Directed relation derived from stored reasoning chains, not an independent
 * ledger record. Canvas edges connect a single premise directly to its
 * conclusion, or multiple premises through a derived implication node.
 * Logical edges connect proposition premises directly to conclusions. */
export interface GraphEdge {
	from: string;
	to: string;
}

/** Stored argument whose premises jointly entail its conclusion. Independent
 * arguments remain separate chains even when their conclusion is shared.
 * Multi-premise chains produce a derived implication node with the chain's
 * arg_ ID; single-premise chains render as direct arrows. Removing a
 * proposition cascades to chains referencing it. */
export interface GraphChain {
	/** "arg_" + nanoid-like (store-assigned, the node-minting pattern). */
	id: string;
	/** Node ids of the argument's premises — at least one, jointly
	 *  sufficient. Extractor-local at the wire; node ids after resolution. */
	premises: string[];
	/** The node id the premises jointly imply. */
	conclusion: string;
	/** Every (chat, message) point where this argument was asserted —
	 *  unioned across assertion lines at read time. */
	provenance: ProvenancePoint[];
	createdAt: string;
}

/** Counts merged into graph ledgers by one extraction run, also saved with
 * extraction usage. Older usage records may omit chains and carry edge counts
 * instead; current merges write chain counts. */
export interface EmissionStats {
	/** New graph nodes appended. */
	nodes: number;
	/** New reasoning chains appended. */
	chains?: number;
	/** Chains removed by simplification during this merge, separate from new
	 * appends counted in chains. Omitted when none are removed; records without
	 * this field contribute zero removals. */
	droppedChains?: number;
}

/** Source location for a proposition or reasoning-chain assertion. A message
 * ID anchors to a native transcript passage; chat-level and imported-file
 * provenance can omit that anchor by using an empty messageId. */
export interface ProvenancePoint {
	/** The chat this point anchors to — or a notes source id ("src_…"):
	 *  imports carry no message anchors (provenance is the file itself,
	 *  recorded through the mapping line + the source record). */
	chatId: string;
	messageId: string;
}

/** Imported notes source processed by the extractor → auditor → merger pipeline.
 * Provenance identifies the file rather than a chat message, and the source
 * owns its extraction usage log. IDs are src_ plus a deterministic file-path
 * hash, so re-importing the same path uses the same source identity. */
export interface NotesSource {
	id: string;
	filePath: string;
	/** ISO — when this file was imported (the checkpoint's foldedAt). */
	importedAt: string;
	/** Legacy content fingerprint. Accepted when reading old records, but
	 * ignored: every explicit notes import processes the whole file. New
	 * imports do not compute or write this field. No migration is needed. */
	contentFp?: string;
	/** The run's usage log — same append-only discipline as
	 *  ChatRecord.extractions, idempotent per startedAt. */
	extractions?: ExtractionRunUsage[];
}

export interface NamingRunStats {
	detected: number;
	claimed: number;
	named: number;
	appended: number;
}

export const CURRENT_GRAPH_FORMAT_VERSION = 1;


export interface GraphNode {
	/** Opaque stable id, store-assigned: "n_" + nanoid-like. */
	id: string;
	/** A very short label for the node — a compact handle like a glossary
	 *  headword ("Will to power", "Divine command theory"): what the graph
	 *  shows at a glance. Presentational only — not unique, not an identity
	 *  key, never precise: the statement carries the precision. Set at
	 *  creation (first line defines); a link-append never changes it. */
	name: string;
	/** The minimal proposition — one true, self-contained statement, at
	 *  full precision. The IDENTITY ANCHOR: the auditor recognizes a
	 *  re-encounter by judgment against this (link-or-create), not by
	 *  string matching. Shown in the detail card; the canvas label is the
	 *  name. */
	statement: string;
	/** Verbatim phrasings sessions used for this proposition (the identity
	 *  audit trail — how the world said what the node says). */
	aliases: string[];
	createdAt: string;
	/** Every (chat, message) point where this proposition came up. */
	provenance: ProvenancePoint[];
}

/** sessions.jsonl line — the emission checkpoint for one chat (which chats
 *  have been folded, and through which updatedAt — never fold twice). */
export interface SessionCheckpoint {
	chatId: string;
	/** The chat record's `updatedAt` at the time of the fold. */
	foldedAt: string;
}

/** coverage.jsonl entry marking one extracted message by its extraction-view
 * fingerprint. Uncovered content is derived by comparing current fingerprints;
 * an answer changing a question's view reopens only that message. Chat
 * extraction records message coverage; notes imports use source checkpoints. */
export interface CoverageEntry {
	chatId: string;
	/** sha256 of the message's view lines — "covered" means exactly this. */
	fp: string;
	/** chars/4 estimate of the message's view — display + budgeting. */
	tokens: number;
	/** ISO — when this message's last extraction run merged. */
	foldedAt: string;
}

export interface ExtractedProposition {
	id: string;
	name: string;
	statement: string;
	aliases: string[];
	messageId?: string;
}

export interface ExtractedChain {
	premises: string[];
	conclusion: string;
}

export interface SessionFindings {
	propositions: ExtractedProposition[];
	chains: ExtractedChain[];
}

export interface IdentityLink {
	id: string;
	linkTo: string;
}

export interface AuditVerdicts {
	links: IdentityLink[];
}

/** Rendered cluster in a graph snapshot. Members are proposition node IDs;
 * hull geometry is derived from their positions at render time. */
export interface Cluster {
	/** The labeling record id when claimed; unlabeled clusters still
	 * appear (hull, no name) with a member-hash id. */
	id: string;
	/** null until the naming call has minted/claimed a labeling. */
	label: string | null;
	/** Node ids, sorted. Hull + centroid are renderer concerns. */
	members: string[];
}

/** Graph projection containing stored propositions/chains and derived rendering,
 * layout and provenance data. Derived arrows/junctions are not stored arguments. */
export interface GraphSnapshot {
	/** Canvas nodes: propositions plus derived implication nodes for multi-premise
	 * chains. Each implication node uses its chain's ID. */
	nodes: GraphNode[];
	/** The STORED proposition nodes alone (no derived implication nodes)
	 *  — the stored truth, like `chains`: consumers that read the world
	 *  (the chain table) take this list, never the canvas image. */
	propositions: GraphNode[];
	/** Derived canvas arrows: direct premise → conclusion for single-premise
	 * chains, or premise → implication node → conclusion for multi-premise chains.
	 * Rebuilt from chains, not stored separately. */
	edges: GraphEdge[];
	/** Derived direct premise → conclusion arrows over proposition IDs only.
	 * Depth calculations use these rather than implication-node geometry. */
	logicalEdges: GraphEdge[];
	/** Derived junction linkage for each live multi-premise chain. Layout uses
	 * premise/conclusion rows to position its implication node between them. */
	impLinks: Array<{ id: string; premises: string[]; conclusion: string }>;
	/** The STORED reasoning chains (merged by (premises, conclusion) at
	 *  read): the chain table's and the practice pipeline's input — they
	 * read the truth, never the derived fan-out. */
	chains: GraphChain[];
	/** chatId → title, for every chat that touched the graph. */
	sessions: Record<string, string>;
	/** srcId → file path, for every IMPORTED NOTES file that touched the
	 *  graph (the format-agnostic front door): a static provenance entry —
	 *  the detail card shows the path as plain text, not a link. */
	fileSources: Record<string, string>;
	/** nodeId → chatIds that touched the node (click-through provenance). */
	nodeSessions: Record<string, string[]>;
	/** Birth-session communities (core/session-clusters.ts: each
	 * proposition joins the cluster of the session that birthed it —
	 * session provenance, no Louvain, no embeddings), MIN_CLUSTER_SIZE
	 * ≥ 3 as the hull presentation rule. Propositions only — implication
	 * nodes are never partitioned. Purely provenance-derived — never
	 * depends on layout. */
	clusters: Cluster[];
	/** Resting layout positions per node id, when a positions ledger
	 *  exists (core/layout.ts settle writes it). Absent on a fresh graph —
	 *  the view then falls back to its own one-shot forceAtlas2 pass. */
	positions?: Record<string, Position>;
}

/** A node's resting position in layout space (the positions ledger). */
export interface Position {
	x: number;
	y: number;
}

export const TITLE_MAX_CHARS = 72;

export function titleFromPrompt(prompt: string): string {
	const oneLine = prompt.replace(/\s+/g, " ").trim();
	if (oneLine.length <= TITLE_MAX_CHARS) return oneLine;
	let cut = -1;
	for (let i = TITLE_MAX_CHARS; i > 0; i--) {
		if (oneLine[i - 1] === " ") {
			cut = i - 1;
			break;
		}
	}
	if (cut < 0) cut = TITLE_MAX_CHARS;
	return `${oneLine.slice(0, cut)}…`;
}
