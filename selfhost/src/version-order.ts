const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)\.(\d{8})\.(\d+))?$/;

export function isExactVersion(version: string): boolean {
	return VERSION_RE.test(version);
}

export function compareVersions(a: string, b: string): number {
	const pa = VERSION_RE.exec(a);
	const pb = VERSION_RE.exec(b);
	if (!pa || !pb) throw new Error(`Not an exact version: ${!pa ? a : b}`);
	for (const i of [1, 2, 3]) {
		const d = Number(pa[i]) - Number(pb[i]);
		if (d !== 0) return d;
	}
	if (!pa[4] && pb[4]) return 1;
	if (pa[4] && !pb[4]) return -1;
	if (!pa[4] || !pb[4]) return 0;
	const date = Number(pa[5]) - Number(pb[5]);
	if (date !== 0) return date;
	return Number(pa[6]) - Number(pb[6]);
}

export function isNewerVersion(a: string | null | undefined, b: string | null | undefined): boolean {
	return !!a && !!b && isExactVersion(a) && isExactVersion(b) && compareVersions(a, b) > 0;
}

export function releaseTrack(version: string | null | undefined): string | null {
	const match = version ? VERSION_RE.exec(version) : null;
	return match ? (match[4] ?? "") : null;
}

export function sameReleaseTrack(a: string | null | undefined, b: string | null | undefined): boolean {
	const track = releaseTrack(a);
	return track !== null && track === releaseTrack(b);
}
