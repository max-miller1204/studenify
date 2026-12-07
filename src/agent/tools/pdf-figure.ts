import type { Stats } from "node:fs";
import * as fs from "node:fs/promises";
import { renderOpenPdfPage, type PdfCrop } from "../subagents/headless.ts";
import { openPdfBytes } from "../subagents/pdf-ops.ts";
import { learnerFileErrorMessage, resolveLearnerFile, type ResolveAttachment } from "./learner-file.ts";
import { learnerImageFromBytes, type LearnerImage } from "./learner-image.ts";

const FIGURE_LONG_SIDE = 1600;
const MAX_FIGURE_DPI = 300;
export const MIN_CROP_SIDE = 16;
const MAX_PDF_FIGURE_BYTES = 64 * 1024 * 1024;
const PDF_FIGURE_SIZE_ERROR = "PDF exceeds 64 MiB; provide a smaller PDF";

export interface PdfFigureImage extends LearnerImage {
	page: number;
	crop?: PdfCrop;
}

export interface CropBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface PdfFigureSource {
	path: string;
	page: number;
	pageImage: PdfFigureImage;
	crop(box: CropBox, signal?: AbortSignal): Promise<PdfFigureImage>;
	imageFor(snapshotId: string): PdfFigureImage | undefined;
	close(): Promise<void>;
}

function checkPdfFile(stat: Stats): void {
	if (!stat.isFile()) throw new Error("it is not a regular file");
	if (stat.size === 0) throw new Error("the file is empty");
	if (stat.size > MAX_PDF_FIGURE_BYTES) throw new Error(PDF_FIGURE_SIZE_ERROR);
}

async function readPdfFigureFile(absolute: string, signal?: AbortSignal): Promise<Uint8Array> {
	checkPdfFile(await fs.stat(absolute));
	signal?.throwIfAborted();
	const handle = await fs.open(absolute, "r");
	try {
		const before = await handle.stat();
		checkPdfFile(before);
		signal?.throwIfAborted();
		const bytes = new Uint8Array(before.size);
		for (let offset = 0; offset < bytes.length;) {
			const { bytesRead } = await handle.read(bytes, offset, Math.min(64 * 1024, bytes.length - offset), null);
			signal?.throwIfAborted();
			if (!bytesRead) throw new Error("the file changed while being read; try again");
			offset += bytesRead;
		}
		const { bytesRead: extra } = await handle.read(new Uint8Array(1), 0, 1, null);
		signal?.throwIfAborted();
		const after = await handle.stat();
		signal?.throwIfAborted();
		if (after.size > MAX_PDF_FIGURE_BYTES || (extra && bytes.length === MAX_PDF_FIGURE_BYTES)) {
			throw new Error(PDF_FIGURE_SIZE_ERROR);
		}
		if (extra || after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
			throw new Error("the file changed while being read; try again");
		}
		return bytes;
	} finally {
		await handle.close();
	}
}

async function openFigurePdf(rawPath: string, page: number, signal?: AbortSignal, lookup?: ResolveAttachment) {
	signal?.throwIfAborted();
	const file = resolveLearnerFile(rawPath, lookup);
	const path = file.source;
	let opened: Awaited<ReturnType<typeof openPdfBytes>>;
	try {
		opened = await openPdfBytes(await readPdfFigureFile(file.filename, signal), signal);
	} catch (error) {
		signal?.throwIfAborted();
		if (file.attachment) throw new Error(learnerFileErrorMessage(error, file));
		const reason = (error as NodeJS.ErrnoException).code === "ENOENT" ? "no such file" : error instanceof Error ? error.message : String(error);
		throw new Error(`Cannot open PDF ${path}: ${reason}`);
	}
	const { doc, task } = opened;
	if (!Number.isInteger(page) || page < 1 || page > doc.numPages) {
		const pages = doc.numPages;
		await task.destroy();
		signal?.throwIfAborted();
		throw new Error(`PDF ${path} has ${pages} page${pages === 1 ? "" : "s"}; page ${page} does not exist`);
	}
	return { path, doc, close: task.destroy };
}

export async function checkPdfPage(rawPath: string, page: number, signal?: AbortSignal, lookup?: ResolveAttachment): Promise<string> {
	const { path, close } = await openFigurePdf(rawPath, page, signal, lookup);
	await close();
	signal?.throwIfAborted();
	return path;
}

export async function loadPdfFigureSource(rawPath: string, page: number, signal?: AbortSignal, lookup?: ResolveAttachment): Promise<PdfFigureSource> {
	const { path, doc, close } = await openFigurePdf(rawPath, page, signal, lookup);
	try {
		signal?.throwIfAborted();
		const sourcePage = await doc.getPage(page);
		const made = new Map<string, PdfFigureImage>();

		const render = async (crop: PdfCrop | undefined, abort = signal): Promise<PdfFigureImage> => {
			const png = await renderOpenPdfPage(sourcePage, { dpi: MAX_FIGURE_DPI, fitLongSide: FIGURE_LONG_SIDE, crop }, abort);
			abort?.throwIfAborted();
			const image: PdfFigureImage = { ...(await learnerImageFromBytes(png, path, abort)), page, ...(crop ? { crop } : {}) };
			made.set(image.snapshotId, image);
			return image;
		};

		const pageImage = await render(undefined);
		return {
			path,
			page,
			pageImage,
			crop: (box, abort) => render(cropFraction(box, pageImage.width, pageImage.height), abort),
			imageFor: (snapshotId) => made.get(snapshotId),
			close,
		};
	} catch (error) {
		await close().catch(() => {});
		signal?.throwIfAborted();
		throw error;
	}
}

export function cropFraction(box: CropBox, pageWidth: number, pageHeight: number): PdfCrop {
	if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) throw new Error("x, y, width and height must be numbers");
	const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
	const left = clamp(box.x, pageWidth);
	const top = clamp(box.y, pageHeight);
	const right = clamp(box.x + box.width, pageWidth);
	const bottom = clamp(box.y + box.height, pageHeight);
	if (right - left < MIN_CROP_SIDE || bottom - top < MIN_CROP_SIDE) {
		throw new Error(`the crop must cover at least ${MIN_CROP_SIDE}×${MIN_CROP_SIDE} px of the ${pageWidth}×${pageHeight} page`);
	}
	const round = (v: number) => Math.round(v * 10_000) / 10_000;
	const x = round(left / pageWidth);
	const y = round(top / pageHeight);
	return { x, y, width: Math.min(round(right / pageWidth), 1) - x, height: Math.min(round(bottom / pageHeight), 1) - y };
}
