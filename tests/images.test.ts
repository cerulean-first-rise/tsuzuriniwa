import "fake-indexeddb/auto";
import { removeWork } from "../src/remove-work";
import { afterEach, expect, test, vi } from "vitest";
import {
	works,
	rows,
	addWork,
	openWork,
	assets,
	sizes,
	recalculate,
} from "../src/store";
import { backup, restore } from "../src/backup";
import { blank, create, id, occupiedCells, region } from "../src/domain";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
function stubImage() {
	vi.stubGlobal(
		"Image",
		class {
			naturalWidth = 5;
			naturalHeight = 2;
			async decode() {}
		},
	);
}
async function setup() {
	const w = create("画像テスト");
	const entry = (name: string) => ({ name, id: id(), workId: w.id });
	w.chapters.push({ ...entry("第2章"), sortOrder: 1 });
	const who = entry("主役"),
		mood = entry("感情");
	w.categories = [
		{ ...who, type: "人物" },
		{ ...mood, type: "表情", axis: w.axes?.[0].id },
	];
	const p = { ...entry("花"), standard: "花", aliases: [], category: who.id };
	w.people = [p];
	w.presets = [
		{
			...entry("基本"),
			createdAt: 1,
			updatedAt: 1,
			cols: 2,
			rows: 1,
			slots: [{ column: 0, row: 0, name: "笑顔", category: mood.id }],
		},
	];
	await addWork(w);
	const s = await openWork(w.id, () => {});
	const images = ["A.png", "B.png"].map((name) => ({
		...entry(name),
		width: 5,
		height: 2,
		cols: 2,
		rows: 1,
	}));
	const faces = [0, 0, 1].map((n, i) => ({
		...entry(`表情${i}`),
		image: images[n].id,
		person: p.id,
		category: mood.id,
		rect: region(images[n], 1, 0),
	}));
	await s.write(
		{ ...w, images, faces },
		[],
		[],
		[new Blob(["AAA"]), new Blob(["BB"])],
	);
	const blocks = faces.map((face, i) => ({
		...blank(w.id, w.chapters[i % 2].id, `「第${i}行」\n本文`),
		kind: "会話" as const,
		sortOrder: i === 2 ? 1 : 0,
		dialogue: { name: "花", face: face.id, person: p.id },
	}));
	await s.write(s.work, [], blocks);
	s.copied = faces[0].id;
	return { s, w, images, faces, blocks };
}
test("AT-IMG03/04 複数章の解除、履歴・コピー・容量・ZIP復元と他画像の保全", async () => {
	const { s, w, images, faces, blocks } = await setup();
	const key = images[0].id;
	expect(occupiedCells(images, faces).get(key)?.size).toBe(1);
	expect(s.imageUsage(key).faces.size).toBe(2);
	expect(s.imageUsage(key).blocks).toHaveLength(2);
	await s.replace({ ...s.current, rawText: "修正" });
	await s.replace({ ...s.current, rawText: "次" });
	await s.history(false);
	const before = s.all;
	expect((await sizes.get(w.id))?.imageBytes).toBe(5);
	await s.deleteImage(key);
	expect(await assets.get(key)).toBeUndefined();
	expect(s.copied).toBeUndefined();
	expect(s.work.faces).toEqual([faces[2]]);
	expect(s.work.images).toEqual([images[1]]);
	expect(s.work.people).toEqual(w.people);
	expect(s.work.categories).toEqual(w.categories);
	expect(s.work.presets).toEqual(w.presets);
	expect(s.all).toEqual(
		before.map((b) => (b.id === blocks[2].id ? b : { ...b, dialogue: null })),
	);
	expect(JSON.stringify([s.past, s.future])).not.toContain(faces[0].id);
	const cache = await sizes.get(w.id);
	expect(cache?.imageBytes).toBe(2);
	expect(cache).toEqual(await recalculate(w.id));
	await s.history(true);
	expect(s.current.rawText).toBe("次");
	expect(s.current.dialogue).toBeNull();
	await s.history(false);
	await s.history(false);
	expect(s.current.rawText).toBe(blocks[0].rawText);
	expect(s.current.dialogue).toBeNull();
	stubImage();
	const [copy] = await restore(await backup(w.id));
	const restored = await openWork(copy.id, () => {});
	expect(restored.work.images.map((x) => x.name)).toEqual(["B.png"]);
	expect(restored.work.faces).toHaveLength(1);
	expect(restored.all.map((x) => x.dialogue?.face ?? null)).toEqual([
		null,
		copy.faces[0].id,
		null,
	]);
	expect(restored.all.map((x) => x.rawText)).toEqual(
		s.all.map((x) => x.rawText),
	);
	expect((await sizes.get(copy.id))?.imageBytes).toBe(2);
});
test("AT-IMG05 容量書込失敗でも削除を全てロールバック", async () => {
	const { s, w, images, faces } = await setup();
	const old = await sizes.get(w.id);
	vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("容量書込失敗"));
	await expect(s.deleteImage(images[0].id)).rejects.toThrow("容量書込失敗");
	const reopened = await openWork(w.id, () => {});
	expect(reopened.work).toEqual(s.work);
	expect(reopened.all).toEqual(s.all);
	expect(await sizes.get(w.id)).toEqual(old);
	expect((await assets.get(images[0].id))?.bytes.byteLength).toBe(3);
	expect(s.copied).toBe(faces[0].id);
	expect(s.work.images).toHaveLength(2);
});
test("AT-IMG01 同一トランザクション内の書き込み失敗時は未確定の原本を残さない", async () => {
	const w = create("失敗");
	await addWork(w);
	const s = await openWork(w.id, () => {});
	const images = ["A", "B"].map((name) => ({
		name,
		id: id(),
		workId: w.id,
		width: 1,
		height: 1,
		cols: 1,
		rows: 1,
	}));
	await expect(
		s.write({ ...w, images }, [], [], [new Blob(["x"]), new Blob()]),
	).rejects.toThrow();
	expect(await assets.get(images[0].id)).toBeUndefined();
	expect(s.work.images).toEqual([]);
});

test("AT-IMG02 300枚の端数グリッドで重複マスを除き、空き・部分・全マスを区別", () => {
	const workId = id();
	const images = Array.from({ length: 300 }, (_, i) => ({
		workId,
		id: id(),
		name: `人物${i}.png`,
		cols: 4,
		rows: 2,
		width: 101,
		height: 51,
	}));
	const faces = images.flatMap((a, i) =>
		Array.from({ length: i % 9 }, (_, j) => ({
			workId,
			id: id(),
			person: id(),
			image: a.id,
			name: "表情",
			category: "",
			rect: region(a, j % 4, Math.floor(j / 4)),
		})),
	);
	const used = occupiedCells(images, [
		...faces,
		...faces.map((f) => ({ ...f, id: id(), person: id() })),
	]);
	for (const [i, a] of images.entries())
		expect(used.get(a.id)?.size ?? 0).toBe(i % 9);
});
test("AT-IMG05 他画面の変更を上書きせず、集計の欠落時も最後の画像まで削除できる", async () => {
	const { s, w, images, faces } = await setup();
	const stale = await openWork(w.id, () => {});
	await s.write({ ...s.work, title: "更新済み" });
	await expect(stale.deleteImage(images[0].id)).rejects.toThrow("別画面");
	expect(await assets.get(images[0].id)).toBeDefined();
	s.copied = faces[2].id;
	await sizes.delete(w.id);
	await s.deleteImage(images[0].id);
	expect(s.copied).toBe(faces[2].id);
	expect((await sizes.get(w.id))?.imageBytes).toBe(2);
	await s.deleteImage(images[1].id);
	expect((await sizes.get(w.id))?.imageBytes).toBe(0);
	expect((await openWork(w.id, () => {})).all.every((b) => !b.dialogue)).toBe(
		true,
	);
});

test("AT-M07 章履歴とブロック履歴の往復中に画像を削除しても参照を復活させない", async () => {
	const { s, w, images, blocks } = await setup();
	const [a, b] = w.chapters;
	const original = s.all;
	await s.replace({ ...s.current, rawText: "「《《装飾》》」" });
	const edited = s.all;
	await s.manage(a.id, "down");
	expect(s.all.map((x) => x.dialogue)).toEqual(edited.map((x) => x.dialogue));
	expect(s.current.rawText).toBe("「《《装飾》》」");
	await s.manage(b.id, "clear");
	expect(s.work.presets).toEqual(w.presets);
	expect(s.work.categories).toEqual(w.categories);
	await s.history(false);
	await s.history(false);
	expect(s.all).toEqual(edited);
	await s.history(false);
	expect(s.all).toEqual(original);
	await s.history(true);
	await s.history(true);
	await s.deleteImage(images[0].id);
	await s.history(true);
	expect(s.all).toHaveLength(0);
	await s.history(false);
	await s.history(false);
	await s.history(false);
	expect(s.all).toEqual(
		original.map((x) => (x.id === blocks[2].id ? x : { ...x, dialogue: null })),
	);
	expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
});
test("AT-M08 同名作品の保護、削除途中の障害、古い確認、成功時の全行消去", async () => {
	const { s, w } = await setup(),
		other = await setup();
	const snapshot = async (key: string) =>
		Promise.all([
			works.get(key),
			sizes.get(key),
			assets.where("workId").equals(key).toArray(),
			rows.where("workId").equals(key).toArray(),
		]);
	const source = await snapshot(w.id),
		kept = await snapshot(other.w.id);
	const stale = s.work;
	vi.spyOn(works, "delete").mockRejectedValueOnce(Error("失敗"));
	await expect(removeWork(stale, 3)).rejects.toThrow("失敗");
	expect(await snapshot(w.id)).toEqual(source);
	await s.replace({ ...s.current, rawText: "別画面で更新" });
	await expect(removeWork(stale, 3)).rejects.toThrow("内容が変わった");
	expect((await openWork(w.id, () => {})).current.rawText).toBe("別画面で更新");
	await removeWork(s.work, 3);
	expect(await snapshot(w.id)).toEqual([undefined, undefined, [], []]);
	expect(await snapshot(other.w.id)).toEqual(kept);
	await expect(removeWork(s.work, 3)).rejects.toThrow();
});

test("AT-M11 分割と並べ替えで装飾、会話設定、素材を維持", async () => {
	const { s, blocks } = await setup();
	await s.select(s.chapter, blocks[2].id);
	const b = {
		...s.current,
		rawText: "「｜花《はな》」",
		dialogue: { ...blocks[2].dialogue, name: "別名" },
	};
	await s.replace(b);
	const before = s.work;
	await s.splitChapter(b.id, "続き");
	const chapter = s.chapter;
	await s.reorder(chapter, 0);
	expect(s.current).toEqual({ ...b, chapter, sortOrder: 0 });
	expect(s.work).toMatchObject({
		people: before.people,
		faces: before.faces,
		images: before.images,
		presets: before.presets,
		categories: before.categories,
	});
	stubImage();
	const [copy] = await restore(await backup(before.id));
	const restored = await openWork(copy.id, () => {});
	expect(restored.work.chapters.map((c) => c.name)).toEqual(
		s.work.chapters.map((c) => c.name),
	);
	expect(restored.current.rawText).toBe(b.rawText);
	expect(restored.current.dialogue).toEqual({
		name: "別名",
		person: copy.people[0].id,
		face: copy.faces[2].id,
	});
	expect(restored.chapter).toBe(copy.chapters[0].id);
	expect((await openWork(before.id, () => {})).current).toEqual(s.current);
	await s.history(false);
	await s.history(false);
	expect(s.current).toEqual(b);

	await s.deleteImage(before.images[1].id);
	await s.history(true);
	await s.history(true);
	expect(s.current).toEqual({ ...b, chapter, sortOrder: 0, dialogue: null });
});
