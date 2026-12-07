import { MAX_RELEASED_AT_LENGTH, noteReleasedAt as sharedNoteReleasedAt } from "../../electron/release-dates.cjs";
import {
	MAX_RELEASE_NOTE_GROUPS as SHARED_MAX_GROUPS,
	MAX_RELEASE_NOTE_ITEMS as SHARED_MAX_ITEMS,
	MAX_RELEASE_NOTE_ITEM_LENGTH as SHARED_MAX_ITEM_LENGTH,
	MAX_NOTE_VERSION_LENGTH as SHARED_MAX_VERSION_LENGTH,
	MAX_OMITTED_RELEASE_COUNT as SHARED_MAX_OMITTED,
	MAX_TOTAL_ITEMS as SHARED_MAX_TOTAL_ITEMS,
	SUMMARY_LIMITS as SHARED_SUMMARY_LIMITS,
	truncateReleaseNoteItem as sharedTruncateItem,
	endsWithSummaryCopy as sharedEndsWithSummaryCopy,
	withoutSummaryEcho as sharedWithoutSummaryEcho,
	totalReleaseItems as sharedTotalReleaseItems,
} from "../../electron/release-note-rules.cjs";

export { MAX_RELEASED_AT_LENGTH };

export interface ReleaseNoteGroup {
	version: string;
	releasedAt?: string;
	items: string[];
	totalItems?: number;
	intro?: string;
	stats?: string;
	footer?: string;
	summaryCopy?: boolean;
}

export const MAX_RELEASE_NOTE_GROUPS: number = SHARED_MAX_GROUPS;
export const MAX_RELEASE_NOTE_ITEMS: number = SHARED_MAX_ITEMS;
export const MAX_RELEASE_NOTE_ITEM_LENGTH: number = SHARED_MAX_ITEM_LENGTH;
export const MAX_NOTE_VERSION_LENGTH: number = SHARED_MAX_VERSION_LENGTH;
export const MAX_OMITTED_RELEASE_COUNT: number = SHARED_MAX_OMITTED;
export const MAX_TOTAL_ITEMS: number = SHARED_MAX_TOTAL_ITEMS;
export const SUMMARY_LIMITS: Readonly<{ intro: number; stats: number; footer: number }> = SHARED_SUMMARY_LIMITS;

export const endsWithSummaryCopy: (items: readonly string[], summary: { intro?: string; footer?: string }) => boolean = sharedEndsWithSummaryCopy;
export const withoutSummaryEcho: (items: readonly string[], summary: { intro?: string; footer?: string; totalItems?: number; summaryCopy?: boolean }) => string[] = sharedWithoutSummaryEcho;
export const totalReleaseItems: (group: ReleaseNoteGroup) => number = sharedTotalReleaseItems;
export const truncateReleaseNoteItem: (item: string) => string = sharedTruncateItem;

export interface OfferedRelease {
	version: string;
	releasedAt?: unknown;
}

export const noteReleasedAt: (own: unknown, version: string, offered?: OfferedRelease) => string | undefined = sharedNoteReleasedAt;

export function capReleaseNoteGroups(groups: readonly ReleaseNoteGroup[]): { releaseNotes: ReleaseNoteGroup[]; omittedReleaseCount: number } {
	const shown = groups.slice(0, MAX_RELEASE_NOTE_GROUPS).map((group) => ({
		...group,
		totalItems: totalReleaseItems(group),
		...(group.items.length > MAX_RELEASE_NOTE_ITEMS && group.summaryCopy !== undefined ? { summaryCopy: false } : {}),
		items: group.items.slice(0, MAX_RELEASE_NOTE_ITEMS).map(truncateReleaseNoteItem),
	}));
	return { releaseNotes: shown, omittedReleaseCount: Math.max(0, groups.length - MAX_RELEASE_NOTE_GROUPS) };
}
