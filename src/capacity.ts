import { originals as allImages } from "./domain";
import type { Work, Block } from "./domain";

export const MiB = 1024 * 1024;
export const limits = {
	zip: 64 * MiB,
	json: 8 * MiB,
	combined: 16 * MiB,
	image: 16 * MiB,
	pixels: 24000000,
	files: 2000,
	index: MiB,
};
export const dataPath = (id: string) => `works/${id}/data.json`;
export const imagePath = (work: string, id: string) =>
	`works/${work}/assets/${id}.bin`;
// Decodable files may have a generic OS type. Use the ZIP's existing untyped form.
export const imageMimePattern = /^(image\/[a-zA-Z0-9.+-]+)?$/;
export const archiveMime = (mime: string) =>
	imageMimePattern.test(mime) ? mime : "";
const encoder = new TextEncoder();
export const jsonBytes = (value: unknown) =>
	encoder.encode(JSON.stringify(value)).length;
type Original = { id: string; size: number; mime: string };
export type Capacity = {
	id: string;
	revision: number;
	originals: Original[];
	blockBytes: number;
	json: number;
	imageBytes: number;
	largest: number;
	pixels: number;
	manifest: number;
	paths: number;
};
export const blockBytes = (blocks: Block[]) =>
	blocks.reduce((sum, b) => sum + jsonBytes(b), 0);
export function measure(
	w: Work,
	count: number,
	bytes: number,
	originals: Original[],
): Capacity {
	const path = dataPath(w.id);
	const assets = originals.map(({ id, mime }) => ({
		id,
		path: imagePath(w.id, id),
		mime: archiveMime(mime),
	}));
	let largest = 0,
		pixels = 0,
		imageBytes = 0;
	for (const image of allImages(w))
		pixels = Math.max(pixels, image.width * image.height);
	for (const a of originals) {
		imageBytes += a.size;
		largest = Math.max(largest, a.size);
	}
	return {
		id: w.id,
		revision: w.revision,
		originals,
		blockBytes: bytes,
		json: jsonBytes({ work: w, blocks: [] }) + bytes + Math.max(0, count - 1),
		imageBytes,
		largest,
		pixels,
		manifest: jsonBytes({ id: w.id, path, assets }),
		paths: path.length + assets.reduce((n, a) => n + a.path.length, 0),
	};
}
export function level(value: number, limit: number) {
	const ratio = value / limit;
	return ratio >= 1 ? 3 : ratio >= 0.95 ? 2 : ratio >= 0.8 ? 1 : 0;
}
export function estimate(items: Capacity[], all: boolean) {
	let images = 0,
		json = 0,
		largest = 0,
		pixels = 0,
		maxJSON = 0,
		files = 1,
		paths = "manifest.json".length;
	let manifest =
		jsonBytes({
			formatVersion: 1,
			exportedAt: new Date(0).toISOString(),
			works: [],
		}) + Math.max(0, items.length - 1);
	for (const item of items) {
		images += item.imageBytes;
		json += item.json;
		maxJSON = Math.max(maxJSON, item.json);
		largest = Math.max(largest, item.largest);
		pixels = Math.max(pixels, item.pixels);
		files += 1 + item.originals.length;
		paths += item.paths;
		manifest += item.manifest;
	}
	// STORE writer overhead measured with zip.js 2.28.1, ASCII paths.
	const directory = files * 55 + paths;
	const zip = images + json + manifest + 22 + files * 110 + paths * 2;
	const checks: [string, number, number][] = [
		["ZIP全体（64 MiB）", zip, limits.zip],
		["1作品のJSON（8 MiB）", maxJSON, limits.json],
		["画像1枚（16 MiB）", largest, limits.image],
		["画像1枚（2400万画素）", pixels, limits.pixels],
		["ファイル数（2000件）", files, limits.files],
		["管理情報（1 MiB）", Math.max(manifest, directory), limits.index],
	];
	if (all) checks.push(["全作品のJSON（16 MiB）", json, limits.combined]);
	const warnings = checks
		.map(([name, n, max]) => ({
			name,
			severity: level(n, max),
			percent: percent(n, max),
		}))
		.filter((x) => x.severity)
		.sort((a, b) => b.severity - a.severity);
	return { zip, images, json, files, warnings };
}
export function percent(n: number, max: number) {
	return `${Math.floor((n * 1000) / max) / 10}%`;
}
export function amount(n: number) {
	if (n < 1024) return `${n} B`;
	if (n < MiB) return `${(n / 1024).toFixed(1)} KiB`;
	return `${(n / MiB).toFixed(2)} MiB`;
}
