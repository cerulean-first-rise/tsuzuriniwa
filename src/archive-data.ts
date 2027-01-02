import { themeOf } from "./themes";
import { imageMimePattern } from "./capacity";
import { itemIds, assignment, originals as allImages } from "./domain";
import { validateInspections, remapInspections } from "./checks";
import { z } from "zod";
import {
	minSize,
	maxSize,
	ensure,
	id,
	validate,
	type Block,
	type Work,
} from "./domain";

const key = z.string().regex(/^[a-f0-9]{32}$/);
const text = z.string();
const selection = z.string().regex(/^(?:[a-f0-9]{32}(?:\.[a-f0-9]{32})*)?$/);
const index = z.int().nonnegative();
const category = z.union([key, z.literal("")]);
const entry = { id: key, workId: key, name: text };
const position = z.strictObject({ chapter: key, block: key.optional(), index });
const timestamp = index.max(8640000000000000);
const inspection = z.strictObject({
	workId: key,
	chapter: key,
	type: z.literal("displayName"),
	stale: z.boolean(),
	inputs: z.array(z.strictObject({ block: key, person: key, name: text })),
	results: z.array(
		z.strictObject({
			ids: z.tuple([key, key, key]),
			approved: timestamp.nullable(),
		}),
	),
	history: z
		.array(
			z.strictObject({
				id: key,
				ran: timestamp,
				completed: timestamp.nullable(),
				total: index,
				accepted: index,
				version: z.literal(1),
			}),
		)
		.min(1),
});
const image = z.strictObject({
	...entry,
	width: index,
	height: index,
	cols: index,
	rows: index,
});
const work = z.strictObject({
	publication: z
		.strictObject({
			title: text,
			author: text,
			mode: z.enum(["page", "scroll", "both"]),
			initial: z.enum(["page", "scroll"]),
		})
		.optional(),
	cover: image.optional(),
	reading: z
		.strictObject({
			theme: z.unknown().transform(themeOf).optional(),
			font: z.enum(["mincho", "gothic"]),
			size: z.int().min(minSize).max(maxSize),
		})
		.optional(),
	checks: z.array(inspection).optional(),
	id: key,
	title: text,
	revision: index,
	updated: index,
	show: z.boolean(),
	position: position.optional(),
	chapters: z.array(z.strictObject({ ...entry, sortOrder: index })),
	axes: z.array(z.strictObject(entry)).optional(),
	categories: z.array(
		z.strictObject({
			...entry,
			type: z.enum(["人物", "表情"]),
			parent: key.optional(),
			axis: key.optional(),
		}),
	),
	people: z.array(
		z.strictObject({
			...entry,
			standard: text,
			aliases: z.array(text),
			category,
		}),
	),
	images: z.array(image),
	faces: z.array(
		z.strictObject({
			...entry,
			person: key,
			secondary: z.literal(true).optional(),
			image: key,
			category: selection,
			rect: z.strictObject({ x: index, y: index, w: index, h: index }),
		}),
	),
	presets: z.array(
		z.strictObject({
			...entry,
			cols: index,
			rows: index,
			createdAt: index,
			updatedAt: index,
			slots: z.array(
				z.strictObject({
					column: index,
					row: index,
					name: text,
					category: selection,
				}),
			),
		}),
	),
});
const block = z.strictObject({
	id: key,
	workId: key,
	chapter: key,
	sortOrder: index,
	rawText: text,
	kind: z.enum(["会話", "地の文", "未設定"]),
	manual: z.boolean(),
	dialogue: z.strictObject({ name: text, person: key, face: key }).nullable(),
});
const data = z.strictObject({ work, blocks: z.array(block) });
export type Payload = { work: Work; blocks: Block[] };
export const version = 9;
export function needsV8(w: Work) {
	const nested = new Set(w.categories.filter((c) => c.parent).map((c) => c.id));
	return w.categories.some((c) => c.parent && nested.has(c.parent));
}
// Emit the oldest format that can represent the work without ambiguous names.
export function needsV6(w: Work) {
	if (w.categories.some((c) => c.parent)) return true;
	const seen = new Set<string>();
	for (const f of w.faces) {
		const key = JSON.stringify([f.person, f.name.trim()]);
		if (seen.has(key)) return true;
		seen.add(key);
	}
	return w.presets.some(
		(p) => new Set(p.slots.map((x) => x.name.trim())).size !== p.slots.length,
	);
}
export const manifestSchema = z.strictObject({
	formatVersion: z.union([
		z.literal(1),
		z.literal(2),
		z.literal(3),
		z.literal(4),
		z.literal(5),
		z.literal(6),
		z.literal(7),
		z.literal(8),
		z.literal(version),
	]),
	exportedAt: z.iso.datetime(),
	works: z
		.array(
			z.strictObject({
				id: key,
				path: text,
				assets: z.array(
					z.strictObject({
						id: key,
						path: text,
						mime: z.string().regex(imageMimePattern),
					}),
				),
			}),
		)
		.min(1),
});
export type Manifest = z.infer<typeof manifestSchema>;

export function checked(value: unknown, keys: Set<string>): Payload {
	const parsed = data.safeParse(value);
	ensure(parsed.success, "作品データの項目や型が正しくありません");
	const { work: w, blocks } = parsed.data;
	if (w.reading?.theme === "standard") delete w.reading.theme;
	validate(w, blocks);
	for (const item of [
		w,
		...w.chapters,
		...(w.axes ?? []),
		...w.categories,
		...w.people,
		...allImages(w),
		...w.faces,
		...w.presets,
		...blocks,
	]) {
		ensure(!keys.has(item.id), "データのIDが重複しています");
		keys.add(item.id);
	}
	validateInspections(w, blocks, keys);
	const pos = w.position;
	if (pos) {
		const chapter = blocks.filter((b) => b.chapter === pos.chapter);
		ensure(
			w.chapters.some((c) => c.id === pos.chapter) &&
				(pos.block ? chapter[pos.index]?.id === pos.block : pos.index === 0),
			"編集位置が正しくありません",
		);
	}
	return { work: w, blocks };
}

// Both restore and work copy pass a detached payload from checked().
export function reissue({ work: w, blocks }: Payload) {
	const keys = new Map<string, string>();
	const ref = (old: string) => {
		const result = keys.get(old);
		ensure(result);
		return result;
	};
	const entries = [
		...w.chapters,
		...(w.axes ?? []),
		...w.categories,
		...w.people,
		...allImages(w),
		...w.faces,
		...w.presets,
		...blocks,
	];
	for (const item of [w, ...entries]) {
		const next = id();
		keys.set(item.id, next);
		item.id = next;
	}
	for (const item of entries) item.workId = w.id;
	for (const c of w.categories) {
		if (c.parent) c.parent = ref(c.parent);
		if (c.axis) c.axis = ref(c.axis);
	}
	for (const person of w.people)
		if (person.category) person.category = ref(person.category);
	for (const face of w.faces) {
		face.person = ref(face.person);
		face.image = ref(face.image);
		if (face.category)
			face.category = assignment(itemIds(face.category).map(ref));
	}
	for (const preset of w.presets)
		for (const slot of preset.slots)
			if (slot.category)
				slot.category = assignment(itemIds(slot.category).map(ref));
	for (const b of blocks) {
		b.chapter = ref(b.chapter);
		if (b.dialogue) {
			b.dialogue.person = ref(b.dialogue.person);
			b.dialogue.face = ref(b.dialogue.face);
		}
	}
	if (w.position) {
		w.position.chapter = ref(w.position.chapter);
		if (w.position.block) w.position.block = ref(w.position.block);
	}
	remapInspections(w, keys, ref);
	w.revision = 0;
	w.updated = Date.now();
	validate(w, blocks);
	return ref;
}
