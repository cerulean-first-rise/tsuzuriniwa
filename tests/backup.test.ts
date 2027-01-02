import "fake-indexeddb/auto";
import { approve, checkers, execute, lookup, status } from "../src/checks";
import { recalculate } from "../src/store";
import { removeWork } from "../src/remove-work";
import { afterEach, it, expect, vi } from "vitest";
import {
	BlobWriter,
	ZipWriter,
	Uint8ArrayReader,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import { backup, restore } from "../src/backup";
import { copyWork } from "../src/copy-work";
import { assets, works, rows, sizes, openWork } from "../src/store";
import {
	create,
	id,
	blank,
	ensure,
	merge,
	split,
	moveVisible,
	moveFaces,
	registeredSlots,
	registerLayout,
	categorize,
	changeCategory,
	duplicateFaceCategory,
	moveFaceCategories,
	type Work,
} from "../src/domain";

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
it.each([
	"未対応版",
	"パス",
	"不正参照",
	"型",
	"重複ID",
	"画像欠損",
	"v5階層",
	"v6不正な親",
	"v6別の作品の親",
	"v7孫",
])("%s を含むZIPは先頭作品も追加しない", async (reason) => {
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
	if (reason.startsWith("v")) {
		const parent = {
			id: id(),
			workId: b.id,
			name: "普段着",
			type: "表情" as const,
		};
		if (reason === "v6別の作品の親")
			a.categories.push({ ...parent, workId: a.id });
		else b.categories.push(parent);
		b.categories.push({
			...parent,
			id: id(),
			name: "通常",
			parent: reason === "v6不正な親" ? id() : parent.id,
		});
	}
	if (reason === "v7孫")
		b.categories.push({
			...b.categories[1],
			id: id(),
			parent: b.categories[1].id,
		});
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
		formatVersion:
			reason === "未対応版"
				? 9
				: reason.startsWith("v")
					? Number(reason[1])
					: 1,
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
});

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

const checker = checkers[0];
async function checkedChapter() {
	const { w, b } = await fixture();
	const s = await openWork(w.id, () => {});
	const c = s.chapter;
	const blocks = ["レオン", "王子", "レオン"].map((name, i) => ({
		...b,
		id: i ? id() : b.id,
		sortOrder: i,
		dialogue: { person: w.people[0].id, face: w.faces[0].id, name },
	}));
	const second = { ...w.chapters[0], id: id(), name: "後章", sortOrder: 1 };
	await s.write(
		{ ...w, chapters: [...w.chapters, second] },
		[b],
		[...blocks, { ...blocks[1], id: id(), chapter: second.id, sortOrder: 0 }],
	);
	const record = () => {
		const r = lookup(s.work, c, checker.type);
		ensure(r);
		return r;
	};
	const run = () => execute(s, c, checker);
	const accept = (yes = true) => approve(s, record(), record().results[0], yes);
	expect(status(lookup(s.work, c, checker.type))).toBe("未実行");
	await run();
	expect(status(record())).toBe("確認中");
	expect(record().results).toHaveLength(1);
	return { s, c, record, run, accept, second };
}
it("AT-CK03 承認の継承・解除、無関係な編集、消滅後の再出現と実行履歴", async () => {
	const { s, c, record, run, accept, second } = await checkedChapter();
	const before = record();
	await accept();
	expect(status(record())).toBe("完了");
	await expect(approve(s, before, before.results[0], true)).rejects.toThrow();
	await s.replace({ ...s.current, rawText: "｜夜《よる》" });
	const extra = { ...s.work.faces[0], id: id(), name: "別表情" };
	await s.write({
		...s.work,
		faces: [...s.work.faces, extra],
		chapters: s.work.chapters.map((x) => ({ ...x, name: "改名" })),
	});
	const current = s.current;
	ensure(current.dialogue);
	await s.replace({
		...current,
		dialogue: { ...current.dialogue, face: extra.id },
	});
	const [a, b, d] = s.blocks;
	await s.edit([a, blank(s.work.id, c, "地の文"), b, d], 0);
	await s.reorder(c, 1);
	expect(status(record())).toBe("完了");
	await run();
	expect(record().history.map((h) => h.accepted)).toEqual([1, 1]);
	await accept(false);
	expect(record().history[0].completed).toBeNull();
	await accept();
	await execute(s, second.id, checker);
	expect(status(lookup(s.work, second.id, checker.type))).toBe("完了");
	await s.replace({ ...a, dialogue: null });
	expect(status(record())).toBe("再チェック推奨");
	await expect(accept(false)).rejects.toThrow();
	await run();
	expect(record().results).toHaveLength(0);
	expect(record().history[0].completed).toBe(record().history[0].ran);
	await s.history(false);
	await run();
	expect(record().history.map((h) => h.accepted)).toEqual([0, 0, 1, 1]);
	expect(status(record())).toBe("確認中");
});
it("AT-CK04 章分割・結合・削除と履歴、削除済み画像の承認を復活させない", async () => {
	const { s, c, record, accept, second } = await checkedChapter();
	await accept();
	await s.select(c, s.blocks[1].id);
	await s.splitChapter(s.current.id, "分割先");
	expect(record().stale).toBe(true);
	const split = s.chapter;
	expect(lookup(s.work, split, checker.type)).toBeUndefined();
	await execute(s, split, checker);
	await s.manage(split, "up");
	expect(lookup(s.work, split, checker.type)).toBeUndefined();
	expect(status(record())).toBe("完了");
	await s.history(false);
	expect(status(lookup(s.work, split, checker.type))).toBe("完了");
	await s.history(false);
	expect(status(record())).toBe("完了");
	await s.manage(c, "clear");
	expect(record().stale).toBe(true);
	await s.history(false);
	await s.manage(c, "down");
	expect(lookup(s.work, c, checker.type)).toBeUndefined();
	expect(lookup(s.work, second.id, checker.type)).toBeUndefined();
	await s.history(false);
	expect(status(record())).toBe("完了");
	await s.manage(c, "remove");
	expect(lookup(s.work, c, checker.type)).toBeUndefined();
	await s.history(false);
	expect(status(record())).toBe("完了");
	await s.history(true);
	await s.deleteImage(s.work.images[0].id);
	await s.history(false);
	expect(status(record())).toBe("再チェック推奨");
	await expect(accept(false)).rejects.toThrow();
});
it("AT-CK05 個別・全件ZIP、全コピーでIDと承認を再構築し独立、素材のみは未実行", async () => {
	const { s, c, record, accept, run } = await checkedChapter();
	await accept();
	await run();
	const original = s.work;
	expect(await sizes.get(original.id)).toEqual(await recalculate(original.id));
	const archive = await backup();
	const copies = [
		await copyWork(original.id, "複製", false),
		...(await restore(await backup(original.id))),
		...(await restore(archive)).filter((x) => x.checks),
	];
	expect(copies).toHaveLength(3);
	for (const copy of copies) {
		const next = await openWork(copy.id, () => {});
		const item = next.work.checks?.[0];
		ensure(item);
		expect(item.workId).toBe(copy.id);
		expect(item.chapter).toBe(next.chapter);
		expect(item.chapter).not.toBe(c);
		expect(item.history).toHaveLength(2);
		expect(item.history[0].id).not.toBe(record().history[0].id);
		expect(item.results[0].ids).toEqual(next.blocks.map((b) => b.id));
		expect(item.inputs.every((x) => x.person === next.work.people[0].id)).toBe(
			true,
		);
		expect(status(item)).toBe("完了");
		await execute(next, item.chapter, checker);
		const latest = next.work.checks?.[0];
		ensure(latest);
		expect(status(latest)).toBe("完了");
		await approve(next, latest, latest.results[0], false);
		expect(status(next.work.checks?.[0])).toBe("確認中");
		expect(await works.get(original.id)).toEqual(original);
	}
	expect((await copyWork(original.id, "続巻", true)).checks).toBeUndefined();
	await s.edit(s.blocks.slice(1), 0);
	const [stale] = await restore(await backup(original.id));
	expect(status(stale.checks?.[0])).toBe("再チェック推奨");
	expect(JSON.stringify(stale.checks)).not.toContain(record().inputs[0].block);
	await removeWork(s.work, s.all.length);
	expect(await works.get(original.id)).toBeUndefined();
});
it("AT-CK06 保存失敗で承認・履歴・容量を進めず、別セッションの結果を拒否", async () => {
	const { s, record, accept, run } = await checkedChapter();
	const other = await openWork(s.work.id, () => {});
	const old = s.work,
		cache = await sizes.get(old.id);
	const fail = vi.spyOn(sizes, "put");
	for (const action of [accept, run]) {
		fail.mockRejectedValueOnce(Error("保存失敗"));
		await expect(action()).rejects.toThrow("保存失敗");
		expect(s.work).toEqual(old);
		expect(await works.get(old.id)).toEqual(old);
		expect(await sizes.get(old.id)).toEqual(cache);
	}
	await execute(other, s.chapter, checker);
	await expect(accept()).rejects.toThrow("別画面");
	expect(status(record())).toBe("確認中");
});

it("AT-CK07 移動・削除・人物変更と履歴、無関係な挿入を区別する", async () => {
	const { s, record, run, accept } = await checkedChapter();
	await accept();
	const [a, b, c] = s.blocks;
	await s.edit([c, b, a], 1);
	expect(status(record())).toBe("再チェック推奨");
	await run();
	expect(status(record())).toBe("確認中");
	await s.history(false);
	expect(record().stale).toBe(true);
	await s.history(true);
	expect(record().stale).toBe(false);
	await accept();
	const person = { ...s.work.people[0], name: "ミリア", id: id() };
	const face = { ...s.work.faces[0], person: person.id, id: id() };
	await s.write({
		...s.work,
		people: [...s.work.people, person],
		faces: [...s.work.faces, face],
	});
	const extra = {
		...b,
		id: id(),
		dialogue: { person: person.id, face: face.id, name: "王子" },
	};
	await s.edit([c, extra, b, a], 0);
	expect(status(record())).toBe("完了");
	await run();
	expect(record().history[0].accepted).toBe(1);
	await s.replace({ ...s.blocks[2], dialogue: extra.dialogue });
	expect(record().stale).toBe(true);
	await s.history(false);
	expect(status(record())).toBe("完了");
	await s.edit(s.blocks.slice(1), 0);
	expect(record().stale).toBe(true);
	await s.history(false);
	expect(status(record())).toBe("完了");
});

it("AT-CK09 分割片が未割当なら承認維持、会話同士の結合で再確認、戻すと復帰", async () => {
	const { s, record, accept } = await checkedChapter();
	await accept();
	const [a, b, c] = s.blocks;
	await s.edit([...split(a, 1), b, c], 0);
	expect(status(record())).toBe("完了");
	await s.history(false);
	await s.edit([merge(a, b), c], 0);
	expect(status(record())).toBe("再チェック推奨");
	await s.history(false);
	expect(status(record())).toBe("完了");
	await s.history(true);
	expect(status(record())).toBe("再チェック推奨");
});
it("AT-CK10 検査項目のない旧形式を未実行として開き、改変された検査参照を拒否", async () => {
	const { w } = await fixture();
	const [copy] = await restore(await backup(w.id));
	expect(copy.checks).toBeUndefined();
	const s = await openWork(copy.id, () => {});
	await execute(s, s.chapter, checker);
	expect(status(s.work.checks?.[0])).toBe("完了");
	const bad = structuredClone(s.work);
	ensure(bad.checks);
	bad.checks[0].inputs[0].person = w.people[0].id;
	await works.put(bad);
	await expect(backup(copy.id)).rejects.toThrow();
	await expect(copyWork(copy.id, "誤参照", false)).rejects.toThrow();
});

it("AT-FINAL03 ZIP v2の論理同一性と容量書込時の全件ロールバック", async () => {
	const { s, accept, run } = await checkedChapter();
	await accept();
	await run();
	async function snapshotWork(session: typeof s) {
		const { work: w, all } = session;
		const ids = [
			w,
			...w.chapters,
			...w.people,
			...w.categories,
			...w.images,
			...w.faces,
			...w.presets,
			...all,
			...(w.checks ?? []).flatMap((c) => c.history),
		].map((x) => x.id);
		const refs = new Map(ids.map((key, i) => [key, `ref-${i}`]));
		const images = await Promise.all(
			w.images.map(async (meta) => {
				const asset = await assets.get(meta.id);
				ensure(asset);
				return { ...asset, bytes: Array.from(new Uint8Array(asset.bytes)) };
			}),
		);
		// Compare the entire fixture with stable identity labels, including every reference.
		const logical = JSON.parse(
			JSON.stringify(
				{ work: { ...w, revision: 0, updated: 0 }, all, images },
				(_, v) => refs.get(v) ?? v,
			),
		);
		return { ids, logical };
	}
	const source = await snapshotWork(s);
	const all = await backup();
	const before = await snapshot(),
		capacity = await sizes.toArray();
	vi.spyOn(sizes, "bulkPut").mockImplementationOnce(() => {
		throw Error("容量不足");
	});
	await expect(restore(all)).rejects.toThrow("保存に失敗");
	expect(await snapshot()).toEqual(before);
	expect(await sizes.toArray()).toEqual(capacity);
	for (const zip of [all, await backup(s.work.id)]) {
		const added = await restore(zip);
		const copy = added.find((x) => x.checks);
		ensure(copy);
		const next = await snapshotWork(await openWork(copy.id, () => {}));
		expect(next.ids.some((k) => source.ids.includes(k))).toBe(false);
		expect(next.logical).toEqual(source.logical);
		expect(await sizes.get(copy.id)).toEqual(await recalculate(copy.id));
		expect(await snapshotWork(await openWork(s.work.id, () => {}))).toEqual(
			source,
		);
	}
});

it("AT-FINAL04 現行エクスポータに依存しない固定の旧形式v1を復元", async () => {
	const key = "1".repeat(32),
		chapter = "2".repeat(32),
		block = "3".repeat(32);
	const path = `works/${key}/data.json`;
	const writer = new ZipWriter(new BlobWriter(), {
		level: 0,
		useWebWorkers: false,
	});
	const add = (name: string, value: unknown) =>
		writer.add(
			name,
			new Uint8ArrayReader(new TextEncoder().encode(JSON.stringify(value))),
		);
	await add("manifest.json", {
		formatVersion: 1,
		exportedAt: "2026-12-24T01:02:03.000Z",
		works: [{ id: key, path, assets: [] }],
	});
	const rawText = "　旧稿\r\n\n｜星《ほし》 ";
	await add(path, {
		work: {
			id: key,
			title: "旧稿",
			revision: 1,
			updated: 1,
			show: false,
			position: { chapter, block, index: 0 },
			chapters: [{ id: chapter, workId: key, name: "初章", sortOrder: 0 }],
			people: [],
			categories: [],
			images: [],
			faces: [],
			presets: [],
		},
		blocks: [
			{
				id: block,
				workId: key,
				chapter,
				sortOrder: 0,
				kind: "地の文",
				manual: false,
				dialogue: null,
				rawText,
			},
		],
	});
	const [w] = await restore(await writer.close());
	const s = await openWork(w.id, () => {});
	expect(s.current.rawText).toBe(rawText);
	expect(s.current.id).not.toBe(block);
	expect(s.work.show).toBe(false);
	expect(status(lookup(w, s.chapter, checker.type))).toBe("未実行");
});

it("AT-TYPE02 作品別と一括ZIP v3、両コピー、旧版読み込み、設定と検査の独立性", async () => {
	const { s, accept } = await checkedChapter();
	await accept();
	const original = structuredClone(s.all);
	const previous = await backup(s.work.id);
	const reading = { font: "gothic", size: 26 } as const;
	await s.write({ ...s.work, reading });
	expect(s.all).toEqual(original);
	expect(await sizes.get(s.work.id)).toEqual(await recalculate(s.work.id));
	const single = await backup(s.work.id);
	expect(new TextDecoder().decode(await single.arrayBuffer())).toContain(
		'"formatVersion":3',
	);
	const [old] = await restore(previous);
	expect(old.reading).toBeUndefined();
	expect(status(old.checks?.[0])).toBe("完了");
	const all = await restore(await backup());
	expect(all.filter((w) => w.reading)).toHaveLength(1);
	const copy = await copyWork(s.work.id, "全て", false);
	for (const w of [
		copy,
		...(await restore(single)),
		...all.filter((w) => w.reading),
	]) {
		expect(w.reading).toEqual(reading);
		expect(status(w.checks?.[0])).toBe("完了");
		const next = await openWork(w.id, () => {});
		expect(next.all.map((b) => [b.rawText, b.dialogue?.name])).toEqual(
			original.map((b) => [b.rawText, b.dialogue?.name]),
		);
		await next.write({ ...w, reading: { font: "mincho", size: 14 } });
	}
	const sequel = await copyWork(s.work.id, "続巻", true);
	expect(sequel.reading).toEqual(reading);
	expect(sequel.checks).toBeUndefined();
	expect((await works.get(s.work.id))?.reading).toEqual(reading);
	expect((await openWork(s.work.id, () => {})).all).toEqual(original);
});

it.each([
	[3, "mincho", 13],
	[3, "gothic", 27],
	[3, "gothic", 19.5],
	[3, "unknown", 19],
	[2, "mincho", 19],
	[1, "gothic", 14],
] as const)(
	"AT-TYPE04 不正な本文設定 v%s/%s/%s を復元しない",
	async (formatVersion, font, size) => {
		const w = create("合成作品");
		const writer = new ZipWriter(new BlobWriter(), {
			level: 0,
			useWebWorkers: false,
		});
		const add = (name: string, value: unknown) =>
			writer.add(
				name,
				new Uint8ArrayReader(new TextEncoder().encode(JSON.stringify(value))),
			);
		const path = `works/${w.id}/data.json`;
		await add("manifest.json", {
			formatVersion,
			exportedAt: new Date().toISOString(),
			works: [{ id: w.id, path, assets: [] }],
		});
		await add(path, { work: { ...w, reading: { font, size } }, blocks: [] });
		await expect(restore(await writer.close())).rejects.toThrow("破損");
		expect(await snapshot()).toEqual([[], [], []]);
	},
);

it("AT-OUT01 公開設定とタイトル画像をv4・両コピーで独立させ、変更・失敗・解除・削除を容量と同期", async () => {
	const { w } = await fixture();
	const s = await openWork(w.id, () => {});
	const publication = {
		title: "公開名",
		author: "ミリア",
		mode: "both",
		initial: "scroll",
	} as const;
	await s.write({ ...s.work, publication });
	const cover = { ...w.images[0], id: id(), cols: 1 };
	const file = new Blob(["title"], { type: "image/png" });
	await s.setCover(cover, file);
	expect((await sizes.get(w.id))?.imageBytes).toBe(8);
	expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
	const single = await backup(w.id);
	expect(new TextDecoder().decode(await single.arrayBuffer())).toContain(
		'"formatVersion":4',
	);
	const both = await backup();
	const copies = [
		await copyWork(w.id, "全", false),
		await copyWork(w.id, "素材", true),
		...(await restore(single)),
		...(await restore(both)).filter((x) => x.cover),
	];
	expect(copies).toHaveLength(4);
	for (const c of copies) {
		expect(c.publication).toEqual(publication);
		expect(c.cover?.id).not.toBe(cover.id);
		expect(c.cover?.workId).toBe(c.id);
		expect(c.images).toHaveLength(1);
		expect(await sizes.get(c.id)).toEqual(await recalculate(c.id));
		const next = await openWork(c.id, () => {});
		await removeWork(c, next.all.length);
		expect(await assets.where("workId").equals(c.id).count()).toBe(0);
	}
	const before = await snapshot();
	await expect(
		s.setCover({ ...cover, id: w.images[0].id }, file),
	).rejects.toThrow();
	expect(await snapshot()).toEqual(before);
	const replace = { ...cover, id: id() };
	await s.setCover(replace, file);
	expect(await assets.get(cover.id)).toBeUndefined();
	await s.setCover();
	expect((await sizes.get(w.id))?.imageBytes).toBe(3);
	expect(await assets.get(replace.id)).toBeUndefined();
	expect(s.work.images).toEqual(w.images);
});

it("AT-F20 絞り込み並べ替え、同一マスの代表と全コピー・素材コピー・ZIPの互換性", async () => {
	const { w, b } = await fixture();
	const p = w.people[0],
		f = w.faces[0];
	const other = { ...p, id: id(), name: "レオン", category: "" };
	const third = { ...p, id: id(), name: "ミリア" };
	w.people.push(other, third);
	const [pc, fc] = w.categories;
	w.categories.push(
		{ ...pc, id: id(), name: "旅人" },
		{ ...fc, id: id(), name: "哀" },
	);
	const newer = { ...f, id: id(), name: "微笑" };
	w.faces.push(
		{ ...f, id: id(), person: other.id },
		{ ...f, id: id(), name: "涙", category: "", rect: { ...f.rect, x: 0 } },
		newer,
	);
	await works.put(w);
	const legacy = await backup(w.id);
	const s = await openWork(w.id, () => {});
	const before = structuredClone(s.work);
	const slots = registeredSlots(w, w.images[0], p.id);
	expect(slots.get(1)?.name).toBe("微笑");
	const people = moveVisible(w.people, [p, third], 1, 0);
	const categories = moveVisible(
		w.categories,
		w.categories.filter((x) => x.type === "表情"),
		0,
		1,
	);
	const faces = moveFaces(w, [f, newer], 0, 1);
	expect(w).toEqual(before);
	expect(people.map((x) => x.id)).toEqual([third.id, other.id, p.id]);
	expect(faces.map((x) => x.id)).toEqual([
		newer.id,
		w.faces[1].id,
		w.faces[2].id,
		f.id,
	]);
	expect(categories.map((x) => x.name)).toEqual(["主役", "哀", "旅人", "喜"]);
	await s.write({ ...w, people, faces, categories });
	expect(s.all).toEqual([b]);
	expect(s.work.presets).toEqual(w.presets);
	expect(registeredSlots(s.work, w.images[0], p.id)).toEqual(slots);
	expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
	const single = await backup(w.id);
	expect(new TextDecoder().decode(await single.arrayBuffer())).toContain(
		'"formatVersion":5',
	);
	const all = await backup();
	const names = (items: { name: string }[]) => items.map((x) => x.name);
	function check(work: Work) {
		expect(names(work.people)).toEqual(names(people));
		expect(names(work.faces)).toEqual(names(faces));
		expect(names(work.categories)).toEqual(names(categories));
		expect(work.faces[0].person).toBe(work.people[2].id);
		expect(work.faces[0].category).toBe(work.categories[3].id);
		expect(work.faces[1].person).toBe(work.people[1].id);
		expect(work.faces[3].rect).toEqual(f.rect);
		expect(work.presets[0].slots[0].category).toBe(work.categories[3].id);
		expect(
			registeredSlots(work, work.images[0], work.people[2].id).get(1)?.name,
		).toBe("微笑");
	}
	check((await openWork(w.id, () => {})).work);
	const copies = [
		await copyWork(w.id, "全", false),
		await copyWork(w.id, "素材", true),
		...(await restore(single)),
		...(await restore(all)).filter((x) => x.faces.length),
	];
	expect(copies).toHaveLength(4);
	for (const copy of copies) {
		check(copy);
		const blocks = await rows.where("workId").equals(copy.id).toArray();
		if (copy.title === "素材") expect(blocks).toHaveLength(0);
		else expect(blocks[0].dialogue?.face).toBe(copy.faces[3].id);
	}
	const [old] = await restore(legacy);
	expect(names(old.faces)).toEqual(names(w.faces));
	const appended = registerLayout(
		s.work,
		{
			cols: 2,
			rows: 1,
			slots: [{ column: 1, row: 0, name: "驚き", category: "" }],
		},
		f.image,
		p.id,
	);
	expect(appended.faces.at(-1)?.name).toBe("驚き");
	expect(registeredSlots(appended, w.images[0], p.id).get(1)?.name).toBe(
		"驚き",
	);
	expect(moveFaces(s.work, [newer, f], 1, 0)).toEqual(w.faces);
	expect(() => moveVisible(people, [p, third], 0, 1)).toThrow();
	expect(() => moveFaces(w, [f, w.faces[1]], 1, 0)).toThrow();
});

it("AT-F21 表情をID指定で更新し位置・代表・本文を保ち、一括操作の最終状態を検査", async () => {
	const { w, b, image } = await fixture();
	const f = w.faces[0],
		p = f.person;
	const slot = w.presets[0].slots[0];
	const session = await openWork(w.id, () => {});
	const changed = registerLayout(
		w,
		{
			cols: 2,
			rows: 1,
			slots: [
				{ ...slot, category: "" },
				{ ...slot, column: 0 },
			],
		},
		image.id,
		p,
		new Map([[1, f]]),
	);
	expect(changed.faces[0]).toEqual({ ...f, category: "" });
	expect(changed.faces[1].id).not.toEqual(f.id);
	await session.write(changed);
	const both = new Set(changed.faces.map((x) => x.id));
	const before = await snapshot();
	expect(() => categorize(changed, p, both, "")).toThrow(/笑顔.*未分類/);
	expect(() => categorize(changed, p, both, f.category)).toThrow(/笑顔.*喜/);
	expect(await snapshot()).toEqual(before);
	expect(() =>
		registerLayout(
			changed,
			{ cols: 2, rows: 1, slots: [slot] },
			image.id,
			p,
			new Map([[1, f]]),
		),
	).toThrow("別画面");
	const swap = registerLayout(
		changed,
		{ cols: 2, rows: 1, slots: [slot, { ...slot, column: 0, category: "" }] },
		image.id,
		p,
		new Map([
			[1, changed.faces[0]],
			[0, changed.faces[1]],
		]),
	);
	expect(swap.faces.map((x) => x.id)).toEqual(changed.faces.map((x) => x.id));
	await session.write({ ...session.work, faces: swap.faces });
	const plus = registerLayout(
		session.work,
		{ cols: 2, rows: 1, slots: [{ ...slot, name: "真顔" }] },
		image.id,
		p,
	);
	const edited = registerLayout(
		plus,
		{ cols: 2, rows: 1, slots: [{ ...slot, name: " 微笑 " }] },
		image.id,
		p,
		new Map([[1, plus.faces[0]]]),
	);
	expect(registeredSlots(edited, w.images[0], p).get(1)?.name).toBe("真顔");
	await session.write(edited);
	expect((await openWork(w.id, () => {})).work.faces[0]).toEqual({
		...f,
		name: "微笑",
	});
	expect(await rows.get(b.id)).toEqual(b);
	expect((await works.get(w.id))?.presets).toEqual(w.presets);
});
it("AT-F22 子カテゴリと同名表情、プリセット、ZIP v6・両コピー・整合性とロールバック", async () => {
	const { w, b } = await fixture(),
		f = w.faces[0];
	const root = w.categories[1],
		other = { ...root, id: id(), name: "戦闘服" },
		child = { ...root, id: id(), name: "通常", parent: root.id },
		second = { ...child, id: id(), parent: other.id };
	const s = await openWork(w.id, () => {});
	const third = { ...child, id: id(), parent: second.id };
	for (const bad of [
		{ ...child, parent: child.id },
		{ ...child, parent: w.categories[0].id },
		{ ...child, parent: id() },
		{ ...child, type: "人物" as const },
		{ ...child, parent: third.id },
	]) {
		await expect(
			s.write({
				...w,
				categories: [...w.categories, other, second, third, bad],
			}),
		).rejects.toThrow("親");
	}
	await expect(
		s.write({
			...w,
			categories: [...w.categories, child, { ...child, id: id() }],
		}),
	).rejects.toThrow("重複");
	const updated = {
		...w,
		categories: [...w.categories, other, child, second],
		faces: [
			f,
			...[child, second].map((c) => ({ ...f, id: id(), category: c.id })),
		],
		presets: [
			{
				...w.presets[0],
				slots: [
					w.presets[0].slots[0],
					{ ...w.presets[0].slots[0], category: child.id, column: 0 },
				],
			},
		],
	};
	await s.write(updated);
	const before = await snapshot();
	const previous = await sizes.get(w.id);
	expect(previous).toEqual(await recalculate(w.id));
	const fault = vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("保存失敗"));
	await expect(
		s.write(categorize(s.work, f.person, new Set([f.id]), "")),
	).rejects.toThrow("保存失敗");
	fault.mockRestore();
	expect(await snapshot()).toEqual(before);
	expect(await sizes.get(w.id)).toEqual(previous);
	const single = await backup(w.id),
		all = await backup();
	for (const zip of [single, all])
		expect(new TextDecoder().decode(await zip.arrayBuffer())).toContain(
			'"formatVersion":6',
		);
	const copies = [
		await copyWork(w.id, "全", false),
		await copyWork(w.id, "素材", true),
		...(await restore(single)),
		...(await restore(all)).filter((x) => x.faces.length),
	];
	expect(copies).toHaveLength(4);
	for (const x of copies) {
		expect(x.categories[3].parent).toBe(x.categories[1].id);
		expect(x.categories[4].parent).toBe(x.categories[2].id);
		expect(x.presets[0].slots[1].category).toBe(x.categories[3].id);
		expect(x.faces.map((y) => y.category)).toEqual(
			[1, 3, 4].map((i) => x.categories[i].id),
		);
		expect(x.faces.map((y) => y.name)).toEqual(["笑顔", "笑顔", "笑顔"]);
		for (const c of updated.categories)
			expect(JSON.stringify(x)).not.toContain(c.id);
		const blocks = await rows.where("workId").equals(x.id).toArray();
		if (x.title === "素材") expect(blocks).toHaveLength(0);
		else expect(blocks[0].dialogue?.face).toBe(x.faces[0].id);
	}
	expect(await rows.get(b.id)).toEqual(b);
	expect(await works.get(w.id)).toEqual(s.work);
});
it("AT-F23 親のみでも異なる所属の同名表情または同名配置があればv6", async () => {
	const { w } = await fixture();
	const f = w.faces[0];
	w.faces.push({ ...f, id: id(), category: "" });
	await works.put(w);
	for (const pass of [1, 2]) {
		const zip = await backup(w.id);
		expect(new TextDecoder().decode(await zip.arrayBuffer())).toContain(
			'"formatVersion":6',
		);
		const [x] = await restore(zip);
		expect(x.faces).toHaveLength(pass === 1 ? 2 : 1);
		if (pass === 1) {
			w.faces.pop();
			w.presets[0].slots.push({
				...w.presets[0].slots[0],
				column: 0,
				category: "",
			});
			await works.put(w);
		}
	}
});

it("AT-F26 改名後の旧名を個別・混在保存で再利用し、入れ替えても本文参照を維持", async () => {
	const { w, b, image } = await fixture();
	const f = w.faces[0],
		slot = w.presets[0].slots[0];
	const newSlot = { ...slot, column: 0 };
	const rename = { ...slot, name: "微笑" };
	const apply = (
		work: Work,
		slots: (typeof slot)[],
		targets: Map<number, typeof f>,
	) =>
		registerLayout(
			work,
			{ cols: 2, rows: 1, slots },
			image.id,
			f.person,
			targets,
		);
	const edit = new Map([[1, f]]);
	const renamed = apply(w, [rename], edit);
	expect(renamed.faces).toEqual([{ ...f, name: "微笑" }]);
	const separate = apply(renamed, [newSlot], new Map());
	const mixed = apply(w, [rename, newSlot], edit);
	for (const next of [separate, mixed]) {
		expect(next.faces.map((x) => x.name)).toEqual(["微笑", "笑顔"]);
		expect(next.faces[0].id).toBe(b.dialogue?.face);
		expect(next.faces[1].id).not.toBe(f.id);
		const targets = new Map([
			[1, next.faces[0]],
			[0, next.faces[1]],
		]);
		expect(() => apply(next, [slot], new Map([[1, next.faces[0]]]))).toThrow(
			/笑顔.*喜/,
		);
		expect(() => apply(next, [slot], targets)).toThrow("変更対象");
		const swapped = apply(next, [slot, { ...newSlot, name: "微笑" }], targets);
		expect(swapped.faces).toEqual([f, { ...next.faces[1], name: "微笑" }]);
	}
	const session = await openWork(w.id, () => {});
	await session.write(mixed);
	expect((await works.get(w.id))?.faces).toEqual(mixed.faces);
	expect(await rows.get(b.id)).toEqual(b);
	const person = { ...w.people[0], id: id(), name: "ミリア" };
	const other = registerLayout(
		{ ...mixed, people: [...w.people, person] },
		w.presets[0],
		image.id,
		person.id,
	);
	expect(other.faces.at(-1)?.name).toBe(f.name);
});

it("AT-F27 カテゴリ改名・所属変更・未使用のみ削除、子・人物・表情・配置の参照を保護", async () => {
	const { w, b } = await fixture();
	const [pc, fc] = w.categories;
	const root = { ...fc, id: id(), name: "普段着" };
	const another = { ...fc, id: id(), name: "戦闘服" };
	const work = { ...w, categories: [pc, fc, root, another] };
	expect(() => changeCategory(work, pc)).toThrow("人物が使用中");
	expect(() => changeCategory(work, fc)).toThrow("表情が使用中");
	expect(() => changeCategory({ ...work, faces: [] }, fc)).toThrow(
		"プリセット",
	);
	expect(() =>
		changeCategory(work, pc, { name: "旅人", parent: root.id }),
	).toThrow();
	expect(() =>
		changeCategory(work, fc, { name: "普段着", parent: "" }),
	).toThrow("重複");
	const next = changeCategory(work, fc, { name: "通常", parent: root.id });
	expect(() => changeCategory(next, root)).toThrow("子カテゴリ");
	expect(() =>
		changeCategory(next, root, { name: "服", parent: fc.id }),
	).toThrow();
	expect(() => changeCategory(next, fc)).toThrow("変更されています");
	const moved = changeCategory(next, next.categories[3], {
		name: "通常",
		parent: another.id,
	});
	const final = changeCategory(changeCategory(moved, root), pc, {
		name: "旅人",
		parent: "",
	});
	const session = await openWork(w.id, () => {});
	await session.write(final);
	expect(final.categories).toEqual([
		{ ...pc, name: "旅人" },
		another,
		{ ...fc, name: "通常", parent: another.id },
	]);
	expect(final.people).toEqual(w.people);
	expect(final.presets).toEqual(w.presets);
	expect(final.faces).toEqual(w.faces);
	expect(await rows.get(b.id)).toEqual(b);
	const [copy] = await restore(await backup(w.id));
	const child = copy.categories.find((c) => c.parent);
	expect(child?.parent).toBe(
		copy.categories.find((c) => c.name === "戦闘服")?.id,
	);
	expect(copy.faces[0].category).toBe(child?.id);
	expect(copy.presets[0].slots[0].category).toBe(child?.id);
});

import { themeOf } from "../src/themes";
import { checked } from "../src/archive-data";

it("AT-THEME02 テーマの両コピー・ZIP・旧作品と未知値の安全な復帰", async () => {
	const { s } = await checkedChapter();
	const old = await backup(s.work.id);
	expect(themeOf((await restore(old))[0].reading?.theme)).toBe("standard");
	const reading = { font: "mincho", size: 19, theme: "wine-night" } as const;
	await s.write({ ...s.work, reading });
	const zip = await backup(s.work.id);
	expect(new TextDecoder().decode(await zip.arrayBuffer())).toContain(
		'"formatVersion":7',
	);
	for (const w of [
		await copyWork(s.work.id, "全", false),
		await copyWork(s.work.id, "素材", true),
		...(await restore(zip)),
	])
		expect(w.reading).toEqual(reading);
	expect(
		(await restore(await backup())).filter(
			(w) => w.reading?.theme === "wine-night",
		),
	).toHaveLength(4);
	const unknown = checked(
		{
			work: { ...s.work, reading: { ...reading, theme: '"><script>' } },
			blocks: s.all,
		},
		new Set(),
	);
	expect(themeOf(unknown.work.reading?.theme)).toBe("standard");
	expect(unknown.work.reading).toEqual({ font: "mincho", size: 19 });
	expect((await works.get(s.work.id))?.reading).toEqual(reading);
});

it("AT-F30 親子の複製はカテゴリだけを独立させ、書込途中の失敗では全体を戻す", async () => {
	const { w, b, asset } = await fixture();
	const [person, child] = w.categories;
	const root = { ...child, id: id(), name: "普段着" };
	const next = { ...root, id: id(), name: "冬服" };
	const sibling = { ...child, id: id(), name: "通常", parent: root.id };
	const s = await openWork(w.id, () => {});
	await s.write({
		...s.work,
		categories: [sibling, root, person, next, { ...child, parent: root.id }],
	});
	const before = structuredClone(s.work);
	expect(() => duplicateFaceCategory(s.work, person.id)).toThrow();
	expect(() => duplicateFaceCategory(s.work, child.id)).toThrow();
	const copy = duplicateFaceCategory(s.work, root.id);
	expect(s.work).toEqual(before);
	const [, original, added, a, c] = copy.categories;
	expect(original).toEqual(root);
	expect(added.name).toBe("普段着（コピー）");
	expect([a.name, c.name]).toEqual(["通常", "喜"]);
	expect([a.parent, c.parent]).toEqual([added.id, added.id]);
	expect(
		new Set([...before.categories, added, a, c].map((x) => x.id)).size,
	).toBe(before.categories.length + 3);
	const cache = await sizes.get(w.id);
	const fault = vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("保存失敗"));
	await expect(s.write(copy)).rejects.toThrow("保存失敗");
	fault.mockRestore();
	expect(await works.get(w.id)).toEqual(before);
	expect(await sizes.get(w.id)).toEqual(cache);
	expect(s.work).toEqual(before);
	await s.write(copy);
	const reopened = await openWork(w.id, () => {});
	expect(reopened.work.categories).toEqual(copy.categories);
	expect(reopened.work.faces).toEqual(w.faces);
	expect(reopened.work.presets).toEqual(w.presets);
	expect(reopened.work.images).toEqual(w.images);
	expect(reopened.all).toEqual([b]);
	expect(await assets.toArray()).toEqual([asset]);
	const changed = changeCategory(reopened.work, a, {
		name: "朝",
		parent: added.id,
	});
	expect(changed.categories.find((x) => x.id === sibling.id)).toEqual(sibling);
	expect(() => duplicateFaceCategory(changed, next.id)).toThrow("子を持つ");
	const [restored] = await restore(await backup(w.id));
	const parent = restored.categories.find((x) => x.name === added.name);
	expect(parent?.id).not.toBe(added.id);
	expect(
		restored.categories
			.filter((x) => x.parent === parent?.id)
			.map((x) => x.name),
	).toEqual(["通常", "喜"]);
});

it("AT-F32 孫の所属・配置・複製・ZIP v8・両コピーと循環、階層超過、兄弟重複", async () => {
	const { w, b } = await fixture();
	const root = w.categories[1];
	const child = { ...root, id: id(), name: "朝", parent: root.id };
	const leaf = { ...child, id: id(), name: "笑顔", parent: child.id };
	const sibling = { ...leaf, id: id(), name: "通常" };
	const other = { ...child, id: id(), name: "夜" };
	const next = {
		...w,
		categories: [
			...w.categories,
			leaf,
			other,
			child,
			sibling,
			{ ...leaf, id: id(), parent: other.id },
		],
	};
	const s = await openWork(w.id, () => {});
	for (const parent of [leaf.id, child.id])
		expect(() => changeCategory(next, root, { name: "喜", parent })).toThrow(
			"親",
		);
	expect(() =>
		changeCategory(next, child, { name: "朝", parent: other.id }),
	).toThrow("親");
	expect(() =>
		changeCategory(next, leaf, { name: " 通常 ", parent: child.id }),
	).toThrow("重複");
	const assigned = categorize(
		next,
		w.people[0].id,
		new Set([w.faces[0].id]),
		leaf.id,
	);
	assigned.presets = assigned.presets.map((p) => ({
		...p,
		slots: p.slots.map((x) => ({ ...x, category: leaf.id })),
	}));
	const copy = duplicateFaceCategory(assigned, root.id);
	const copies = copy.categories.filter(
		(c) => !assigned.categories.some((o) => c.id === o.id),
	);
	expect(copies.map((c) => c.name)).toEqual([
		"喜（コピー）",
		"夜",
		"笑顔",
		"朝",
		"笑顔",
		"通常",
	]);
	expect(copies.map((c) => c.parent)).toEqual([
		undefined,
		copies[0].id,
		copies[1].id,
		copies[0].id,
		copies[3].id,
		copies[3].id,
	]);
	await s.write(copy);
	expect(await rows.get(b.id)).toEqual(b);
	expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
	const one = await backup(w.id),
		all = await backup();
	for (const zip of [one, all])
		expect(new TextDecoder().decode(await zip.arrayBuffer())).toContain(
			'"formatVersion":8',
		);
	for (const x of [
		await copyWork(w.id, "全", false),
		await copyWork(w.id, "素材", true),
		...(await restore(one)),
		...(await restore(all)),
	].filter((x) => x.faces.length)) {
		const cats = x.categories;
		expect(cats.map((c) => c.name)).toEqual(copy.categories.map((c) => c.name));
		for (const [i, c] of copy.categories.entries()) {
			expect(cats[i].id).not.toBe(c.id);
			expect(cats[i].parent).toBe(
				cats[copy.categories.findIndex((x) => x.id === c.parent)]?.id,
			);
		}
		const target = cats[copy.categories.indexOf(leaf)].id;
		expect(x.faces[0].category).toBe(target);
		expect(x.presets[0].slots[0].category).toBe(target);
	}
});

it("AT-F34 枝ごとの移動・ツリー順・失敗時のロールバック・ID参照・ZIP復元", async () => {
	const { w, b, asset } = await fixture();
	const [person, faceCat] = w.categories;
	const source = { ...faceCat, id: id(), name: "春" };
	const target = { ...source, id: id(), name: "秋" };
	const first = { ...source, id: id(), name: "朝", parent: source.id };
	const branch = { ...first, id: id(), name: "昼" };
	const leaf = { ...faceCat, parent: branch.id };
	const existing = { ...first, id: id(), parent: target.id, name: "夜" };
	const same = { ...first, id: id(), parent: target.id };
	const s = await openWork(w.id, () => {});
	await s.write({
		...w,
		categories: [person, leaf, source, first, branch, target, existing],
	});
	const initial = s.work;
	const move = (ids: string[], dest: string) =>
		moveFaceCategories(initial, new Set(ids), dest);
	const promoted = changeCategory(initial, branch, {
		name: branch.name,
		parent: "",
	});
	expect(promoted.categories.at(-1)).toEqual({
		...source,
		id: branch.id,
		name: branch.name,
	});
	expect(promoted.categories.find((x) => x.id === leaf.id)).toEqual(leaf);
	const moved = changeCategory(
		promoted,
		promoted.categories[promoted.categories.length - 1],
		{ name: branch.name, parent: target.id },
	);
	expect(moved.categories.at(-1)?.parent).toBe(target.id);
	expect(moved.categories.find((c) => c.id === leaf.id)).toEqual(leaf);
	for (const dest of [branch.id, leaf.id, existing.id, person.id, id()])
		expect(() => move([branch.id], dest)).toThrow();
	expect(() => move([source.id], target.id)).toThrow();
	expect(() => move([person.id, leaf.id], "")).toThrow();
	expect(() => move([first.id, branch.id], "")).not.toThrow();
	const conflict = { ...initial, categories: [...initial.categories, same] };
	expect(() =>
		moveFaceCategories(conflict, new Set([branch.id, first.id]), target.id),
	).toThrow("重複");
	expect(() =>
		moveFaceCategories(conflict, new Set([first.id, same.id]), ""),
	).toThrow("重複");
	const next = move([leaf.id, branch.id, first.id], target.id);
	expect(
		next.categories.filter((c) => c.parent === target.id).map((c) => c.id),
	).toEqual([existing.id, first.id, branch.id]);
	expect(next.categories.find((c) => c.id === leaf.id)).toEqual(leaf);
	const before = await snapshot(),
		size = await sizes.get(w.id);
	const fail = vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("容量不足"));
	await expect(s.write(next)).rejects.toThrow("容量不足");
	fail.mockRestore();
	expect(s.work).toEqual(initial);
	expect(await snapshot()).toEqual(before);
	expect(await sizes.get(w.id)).toEqual(size);
	await s.write(next);
	const reopened = await openWork(w.id, () => {});
	expect(reopened.work.categories).toEqual(next.categories);
	expect(reopened.work.faces).toEqual(w.faces);
	expect(reopened.work.presets).toEqual(w.presets);
	expect(reopened.work.people).toEqual(w.people);
	expect(reopened.all).toEqual([b]);
	expect(await assets.get(asset.id)).toEqual(asset);
	expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
	for (const zip of [await backup(w.id), await backup()]) {
		const restored = (await restore(zip)).find((x) => x.faces.length);
		ensure(restored);
		const find = (name: string) =>
			restored.categories.find((x) => x.name === name);
		expect(find(leaf.name)?.parent).toBe(find("昼")?.id);
		expect(
			restored.categories
				.filter((c) => c.parent === find("秋")?.id)
				.map((c) => c.name),
		).toEqual(["夜", "朝", "昼"]);
		expect(restored.faces[0].category).toBe(find(leaf.name)?.id);
		expect(restored.presets[0].slots[0].category).toBe(
			restored.faces[0].category,
		);
		expect((await openWork(restored.id, () => {})).all[0].dialogue?.face).toBe(
			restored.faces[0].id,
		);
	}
});

it("AT-F36 中間の枝の複製は同じ所属内で採番し、元の参照・画像・順序を維持する", async () => {
	const { w, b, asset } = await fixture();
	const [person, used] = w.categories;
	const root = { ...used, id: id(), name: "旅装" };
	const other = { ...root, id: id(), name: "普段着" };
	const branch = { ...root, id: id(), parent: root.id, name: "朝" };
	const foreign = {
		...branch,
		id: id(),
		parent: other.id,
		name: "朝（コピー）",
	};
	const after = { ...branch, id: id(), name: "夜" };
	const leaf = { ...used, parent: branch.id };
	const first = { ...leaf, id: id(), name: "通常" };
	const original = {
		...w,
		categories: [person, first, root, branch, other, foreign, after, leaf],
	};
	const s = await openWork(w.id, () => {});
	await s.write(original);
	const before = structuredClone(s.work);
	const once = duplicateFaceCategory(s.work, branch.id);
	const twice = duplicateFaceCategory(once, branch.id);
	expect(s.work).toEqual(before);
	expect(
		twice.categories.filter((c) => c.parent === root.id).map((c) => c.name),
	).toEqual(["朝", "朝（コピー2）", "朝（コピー）", "夜"]);
	expect(
		twice.categories.filter((c) =>
			before.categories.some((o) => o.id === c.id),
		),
	).toEqual(before.categories);
	expect(new Set(twice.categories.map((c) => c.id)).size).toBe(
		before.categories.length + 6,
	);
	await s.write(twice);
	const reopened = await openWork(w.id, () => {});
	expect(reopened.work.categories).toEqual(twice.categories);
	expect(reopened.work.images).toEqual(w.images);
	expect(reopened.work.faces).toEqual(w.faces);
	expect(reopened.work.presets).toEqual(w.presets);
	expect(reopened.all).toEqual([b]);
	expect(await assets.toArray()).toEqual([asset]);
	const [restored] = await restore(await backup(w.id));
	for (const work of [reopened.work, restored]) {
		const top = work.categories.find((c) => c.name === root.name);
		const children = work.categories.filter((c) => c.parent === top?.id);
		expect(children.map((c) => c.name)).toEqual([
			"朝",
			"朝（コピー2）",
			"朝（コピー）",
			"夜",
		]);
		for (const c of children.slice(0, 3))
			expect(
				work.categories.filter((x) => x.parent === c.id).map((x) => x.name),
			).toEqual(["通常", "喜"]);
		const assigned = work.categories.find(
			(c) => c.id === work.faces[0].category,
		);
		expect(assigned?.parent).toBe(children[0].id);
		expect(work.presets[0].slots[0].category).toBe(assigned?.id);
	}
});
