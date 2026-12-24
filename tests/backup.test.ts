import "fake-indexeddb/auto";
import { afterEach, it, expect, vi } from "vitest";
import {
	BlobWriter,
	ZipWriter,
	Uint8ArrayReader,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import { backup, restore } from "../src/backup";
import { copyWork } from "../src/copy-work";
import { assets, works, rows, sizes, openWork } from "../src/store";
import { create, id, blank } from "../src/domain";

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	await Promise.all([
		works.clear(),
		rows.clear(),
		assets.clear(),
		sizes.clear(),
	]);
});
const snapshot = () =>
	Promise.all([works.toArray(), rows.toArray(), assets.toArray()]);
async function fixture() {
	vi.stubGlobal(
		"Image",
		class {
			naturalWidth = 2;
			naturalHeight = 1;
			async decode() {}
		},
	);
	const w = create("同名"),
		other = create("同名");
	const entry = (name: string) => ({ name, id: id(), workId: w.id });
	const person = entry("人物"),
		image = entry("絵.png"),
		face = entry("笑顔"),
		pc = entry("主役"),
		fc = entry("喜");
	w.show = false;
	w.categories = [
		{ ...pc, type: "人物" },
		{ ...fc, type: "表情" },
	];
	w.people = [{ ...person, standard: "花", aliases: ["？"], category: pc.id }];
	w.images = [{ ...image, width: 2, height: 1, cols: 2, rows: 1 }];
	w.faces = [
		{
			...face,
			person: person.id,
			image: image.id,
			category: fc.id,
			rect: { x: 1, y: 0, w: 1, h: 1 },
		},
	];
	w.presets = [
		{
			...entry("配置"),
			cols: 2,
			rows: 1,
			createdAt: 10,
			updatedAt: 20,
			slots: [{ column: 1, row: 0, name: "笑顔", category: fc.id }],
		},
	];
	const b = blank(w.id, w.chapters[0].id, "  「｜花《はな》」\r\n\n　");
	b.dialogue = { person: person.id, face: face.id, name: "？" };
	b.manual = true;
	b.kind = "会話";
	w.position = { chapter: b.chapter, block: b.id, index: 0 };
	const asset = {
		id: image.id,
		workId: w.id,
		mime: "image/png",
		bytes: new Uint8Array([0, 255, 42]).buffer,
	};
	await works.bulkAdd([w, other]);
	await rows.add(b);
	await assets.add(asset);
	return { w, b, image, asset };
}
it("全作品の原文、元画像、カテゴリ、プリセット、編集位置と参照を保持し、元作品は不変", async () => {
	const { w, b, image, asset } = await fixture();
	const original = await snapshot();
	const zip = await backup();
	const added = await restore(zip);
	expect(added).toHaveLength(2);
	const next = added.find((x) => !x.show);
	if (!next) throw Error("設定が復元されていません");
	const [block] = await rows.where("workId").equals(next.id).toArray();
	const ids = [
		next,
		...next.chapters,
		...next.people,
		...next.images,
		...next.faces,
		...next.categories,
		...next.presets,
		block,
	];
	for (const item of ids)
		expect(JSON.stringify(original)).not.toContain(item.id);
	expect(new Set(ids.map((x) => x.id)).size).toBe(ids.length);
	expect(next.people[0]).toEqual({
		...w.people[0],
		id: next.people[0].id,
		workId: next.id,
		category: next.categories[0].id,
	});
	expect(next.faces[0]).toEqual({
		...w.faces[0],
		id: next.faces[0].id,
		workId: next.id,
		person: next.people[0].id,
		image: next.images[0].id,
		category: next.categories[1].id,
	});
	expect(next.presets[0].slots).toEqual([
		{ ...w.presets[0].slots[0], category: next.categories[1].id },
	]);
	expect(next.position).toEqual({
		chapter: next.chapters[0].id,
		block: block.id,
		index: 0,
	});
	expect(block).toEqual({
		...b,
		id: block.id,
		workId: next.id,
		chapter: next.chapters[0].id,
		dialogue: { name: "？", person: next.people[0].id, face: next.faces[0].id },
	});
	expect(await assets.get(next.images[0].id)).toEqual({
		...asset,
		id: next.images[0].id,
		workId: next.id,
	});
	expect(await works.bulkGet(original[0].map((x) => x.id))).toEqual(
		original[0],
	);
	expect(await rows.get(b.id)).toEqual(b);
	expect(await assets.get(image.id)).toEqual(asset);
	expect(await works.count()).toBe(4);
});
it("全作品の追加後、ブロック保存に失敗しても全件ロールバック", async () => {
	const w = create("作品");
	await works.bulkAdd([w, create("作品")]);
	await rows.add(blank(w.id, w.chapters[0].id, "原文"));
	const zip = await backup(),
		before = await snapshot();
	vi.spyOn(rows, "bulkAdd").mockImplementationOnce(() => {
		throw Error("容量不足");
	});
	await expect(restore(zip)).rejects.toThrow("保存に失敗");
	expect(await snapshot()).toEqual(before);
});
it("破損、CRC不一致、過大サイズを拒否", async () => {
	await works.add(create("xxx"));
	const zip = await backup();
	const bytes = new Uint8Array(await zip.arrayBuffer());
	const at = new TextDecoder().decode(bytes).includes("xxx");
	expect(at).toBe(true);
	const index = bytes.findIndex(
		(v, i) => v === 120 && bytes[i + 1] === 120 && bytes[i + 2] === 120,
	);
	bytes[index] = 121;
	await expect(restore(new Blob([bytes]))).rejects.toThrow("破損");
	await expect(restore(zip.slice(0, -1))).rejects.toThrow();
	await expect(restore({ size: 64 * 1024 * 1024 + 1 } as Blob)).rejects.toThrow(
		"容量上限",
	);
	expect(await works.count()).toBe(1);
});
it.each(["未対応版", "パス", "不正参照", "型", "重複ID", "画像欠損"])(
	"%s を含むZIPは先頭作品も追加しない",
	async (reason) => {
		const a = create("正常"),
			b = create("不正");
		const path = (key: string) => `works/${key}/data.json`;
		const writer = new ZipWriter(new BlobWriter(), {
			level: 0,
			useWebWorkers: false,
		});
		const add = (name: string, v: unknown) =>
			writer.add(
				name,
				new Uint8ArrayReader(new TextEncoder().encode(JSON.stringify(v))),
			);
		const block = blank(b.id, b.chapters[0].id);
		if (reason === "不正参照") block.chapter = a.chapters[0].id;
		if (reason === "重複ID") block.id = a.id;
		if (reason === "型") Object.assign(b, { show: 1 });
		if (reason === "画像欠損")
			b.images.push({
				workId: b.id,
				id: id(),
				name: "画像",
				width: 1,
				height: 1,
				cols: 1,
				rows: 1,
			});
		await add("manifest.json", {
			formatVersion: reason === "未対応版" ? 2 : 1,
			exportedAt: new Date().toISOString(),
			works: [a, b].map((w) => ({
				id: w.id,
				path: reason === "パス" ? "../data.json" : path(w.id),
				assets: [],
			})),
		});
		await add(path(a.id), { work: a, blocks: [] });
		await add(path(b.id), { work: b, blocks: [block] });
		await expect(restore(await writer.close())).rejects.toThrow(
			reason === "未対応版" ? /バージョン/ : /破損/,
		);
		expect(await snapshot()).toEqual([[], [], []]);
	},
);

it("作品単位の出力を繰り返し復元しても対象外の作品や復元済みの作品を変更しない", async () => {
	const source = create("対象"),
		other = create("対象外");
	await works.bulkAdd([source, other]);
	const zip = await backup(source.id);
	const first = await restore(zip);
	expect(first.map((w) => w.title)).toEqual(["対象"]);
	const second = await restore(zip);
	expect(second.map((w) => w.title)).toEqual(["対象"]);
	expect(await works.count()).toBe(4);
	expect(await works.bulkGet([source.id, other.id, first[0].id])).toEqual([
		source,
		other,
		first[0],
	]);
});
it("元画像を読み取れない場合や画像寸法が異なる場合は書き込まない", async () => {
	const w = create("画像検証");
	const image = {
		id: id(),
		workId: w.id,
		name: "画像.png",
		width: 2,
		height: 2,
		cols: 1,
		rows: 1,
	};
	w.images.push(image);
	await works.add(w);
	await assets.add({
		id: image.id,
		workId: w.id,
		mime: "image/png",
		bytes: new Uint8Array([1, 2, 3]).buffer,
	});
	const original = await snapshot();
	class DummyImage {
		naturalWidth = 2;
		naturalHeight = 2;
		async decode() {}
	}
	vi.stubGlobal("Image", DummyImage);
	const file = await backup();
	vi.stubGlobal(
		"Image",
		class extends DummyImage {
			naturalHeight = 3;
		},
	);
	await expect(restore(file)).rejects.toThrow("画像サイズ");
	vi.stubGlobal(
		"Image",
		class extends DummyImage {
			async decode() {
				throw Error("decode");
			}
		},
	);
	await expect(restore(file)).rejects.toThrow("元画像");
	expect(await snapshot()).toEqual(original);
});

it.each([false, true])(
	"AT-WC03 IDと素材の独立性、装飾・別名・カテゴリとZIP往復（素材のみ %s）",
	async (materials) => {
		const { w, b, asset } = await fixture();
		const second = { id: id(), workId: w.id, sortOrder: 1, name: "第二章" };
		w.chapters.push(second);
		await works.put(w);
		const ending = blank(w.id, second.id, "《《終》》");
		await rows.add(ending);
		const source = await openWork(w.id, () => {});
		source.copied = w.faces[0].id;
		source.setManuscript("未確定");
		const progress = vi.fn();
		const next = await copyWork(w.id, w.title, materials, progress);
		expect(progress.mock.calls).toEqual([
			[0, 1],
			[1, 1],
		]);
		const session = await openWork(next.id, () => {});
		expect(session.copied).toBeUndefined();
		expect(session.manuscript).toBe("");
		expect(session.past).toEqual([]);
		expect(session.future).toEqual([]);
		expect(next.position).toBeUndefined();
		expect(next.show).toBe(false);
		expect(next.title).toBe(w.title);
		const ids = (work: typeof w) =>
			[
				work,
				...work.chapters,
				...work.categories,
				...work.people,
				...work.faces,
				...work.images,
				...work.presets,
			].map((x) => x.id);
		const all = [
			...ids(w),
			b.id,
			ending.id,
			...ids(next),
			...session.all.map((x) => x.id),
		];
		expect(new Set(all).size).toBe(all.length);
		expect(next.people[0]).toMatchObject({
			standard: "花",
			aliases: ["？"],
			category: next.categories[0].id,
			workId: next.id,
		});
		expect(next.faces[0]).toMatchObject({
			image: next.images[0].id,
			person: next.people[0].id,
			category: next.categories[1].id,
		});
		expect(next.presets[0].slots).toEqual([
			{ ...w.presets[0].slots[0], category: next.categories[1].id },
		]);
		expect(next.chapters.map((c) => c.name)).toEqual(
			materials ? ["無題の章"] : ["無題の章", "第二章"],
		);
		expect(session.all.map((x) => x.rawText)).toEqual(
			materials ? [] : [b.rawText, ending.rawText],
		);
		if (!materials) {
			expect(session.all[0].dialogue).toEqual({
				person: next.people[0].id,
				face: next.faces[0].id,
				name: "？",
			});
			expect(session.all.map((x) => x.chapter)).toEqual(
				next.chapters.map((c) => c.id),
			);
		}
		expect(await assets.get(next.images[0].id)).toEqual({
			...asset,
			id: next.images[0].id,
			workId: next.id,
		});
		expect(await sizes.get(next.id)).toMatchObject({
			imageBytes: 3,
			revision: 0,
		});
		const [roundtrip] = await restore(await backup(next.id));
		const reopened = await openWork(roundtrip.id, () => {});
		expect(reopened.all.map((x) => x.rawText)).toEqual(
			session.all.map((x) => x.rawText),
		);
		expect(roundtrip.faces[0].image).toBe(roundtrip.images[0].id);
		await session.deleteImage(next.images[0].id);
		expect(await assets.get(next.images[0].id)).toBeUndefined();
		expect(await works.get(w.id)).toEqual(w);
		expect(await rows.get(b.id)).toEqual(b);
		expect(await assets.get(asset.id)).toEqual(asset);
	},
);
it("AT-WC04 画像追加後の容量不足で新規レコードを全て取り消す", async () => {
	const { w } = await fixture();
	const original = await snapshot();
	const failure = new DOMException("quota", "QuotaExceededError");
	vi.spyOn(sizes, "add").mockRejectedValueOnce(failure);
	await expect(copyWork(w.id, "複製", false)).rejects.toThrow("空き容量が不足");
	expect(await snapshot()).toEqual(original);
	expect(await sizes.count()).toBe(0);
});
it("AT-WC04 ZIPの単作品JSON上限を超える原文をコピーできる", async () => {
	const w = create("長編");
	await works.add(w);
	const text = "文".repeat(2800000);
	await rows.add(blank(w.id, w.chapters[0].id, text));
	const next = await copyWork(w.id, "新作", false);
	expect((await sizes.get(next.id))?.json).toBeGreaterThan(8 * 1024 * 1024);
	expect(
		(await rows.where("workId").equals(next.id).first())?.rawText === text,
	).toBe(true);
});
