import "fake-indexeddb/auto";
import { expect, test, vi, afterEach } from "vitest";
import { blank, create, id } from "../src/domain";
import { addWork, openWork, works, sizes, recalculate } from "../src/store";
import { backup, restore } from "../src/backup";
afterEach(() => {
	vi.restoreAllMocks();
});
async function setup(texts = ["ABC", "DEF", "GHI"]) {
	const w = create("試験");
	w.chapters = texts.map((_, sortOrder) => ({
		id: id(),
		workId: w.id,
		sortOrder,
		name: `章${sortOrder}`,
	}));
	await addWork(w);
	const s = await openWork(w.id, () => {});
	const blocks = texts.flatMap((text, i) =>
		[...text].map((c, sortOrder) => ({
			...blank(w.id, w.chapters[i].id, c),
			sortOrder,
		})),
	);
	await s.write(s.work, [], blocks);
	return s;
}
test.each(["up", "down"] as const)(
	"AT-M04 中間章を%s方向に結合し、位置とID、容量、履歴とZIPを確認",
	async (direction) => {
		const s = await setup(),
			w = s.work,
			[a, b, c] = w.chapters;
		const original = s.all;
		await s.select(b.id, original[4].id);
		const pos = s.work.position;
		await s.manage(b.id, direction);
		const joined = s.all;
		expect(s.work.chapters).toEqual([a, { ...c, sortOrder: 1 }]);
		expect(joined.map((x) => x.id)).toEqual(original.map((x) => x.id));
		expect(joined.map((x) => x.rawText).join("")).toBe("ABCDEFGHI");
		expect(s.chapter).toBe(direction === "up" ? a.id : c.id);
		expect(s.blocks.map((x) => x.rawText).join("")).toBe(
			direction === "up" ? "ABCDEF" : "DEFGHI",
		);
		expect(s.current.id).toBe(original[4].id);
		expect(s.current.sortOrder).toBe(direction === "up" ? 4 : 1);
		expect((await openWork(w.id, () => {})).current.id).toBe(original[4].id);
		expect(await sizes.get(w.id)).toEqual(await recalculate(w.id));
		const [copy] = await restore(await backup(w.id));
		const restored = await openWork(copy.id, () => {});
		expect(restored.current.rawText).toBe("E");
		expect(restored.all.map((b) => b.rawText).join("")).toBe("ABCDEFGHI");
		await s.history(false);
		expect(s.work.chapters).toEqual(w.chapters);
		expect(s.work.position).toEqual(pos);
		expect(s.all).toEqual(original);
		await s.history(true);
		expect(s.all).toEqual(joined);
	},
);
test("AT-M04 下の章の既存位置、章削除時の復帰、元に戻したときの新しい章と改名を維持", async () => {
	const s = await setup(),
		[a, b, c] = s.work.chapters;
	await s.select(c.id, s.all[8].id);
	await s.manage(b.id, "down");
	expect(s.work.position).toEqual({
		chapter: c.id,
		block: s.current.id,
		index: 5,
	});
	await s.manage(c.id, "remove");
	expect(s.current.rawText).toBe("C");
	const added = { ...a, id: id(), name: "後から追加", sortOrder: 1 };
	await s.write({ ...s.work, chapters: [{ ...a, name: "改名" }, added] });
	await s.history(false);
	await s.history(false);
	expect(s.work.chapters.map((x) => x.name)).toEqual([
		"改名",
		b.name,
		c.name,
		added.name,
	]);
	expect(s.current.rawText).toBe("I");
	await s.select(b.id);
	await s.manage(b.id, "remove");
	expect(s.current.rawText).toBe("G");
});
test("AT-M05 境界条件、空章同士、空章へ移動、最後の章の一括削除と取り込み", async () => {
	const s = await setup(["", "", "C"]),
		[a, b, c] = s.work.chapters;
	await expect(s.manage(a.id, "up")).rejects.toThrow();
	await expect(s.manage(c.id, "down")).rejects.toThrow();
	await expect(s.manage(b.id, "clear")).rejects.toThrow();
	await expect(s.manage("unknown", "remove")).rejects.toThrow();
	await s.manage(a.id, "down");
	expect(s.chapter).toBe(b.id);
	await s.manage(c.id, "up");
	expect(s.current.rawText).toBe("C");
	for (const action of ["up", "down", "remove"] as const)
		await expect(s.manage(b.id, action)).rejects.toThrow();
	await s.manage(b.id, "clear");
	expect(s.work.position).toMatchObject({ chapter: b.id, index: 0 });
	expect(s.all).toEqual([]);
	await expect(s.manage(b.id, "clear")).rejects.toThrow();
	s.setManuscript("新規\n新章");
	await s.importManuscript(0);
	expect(s.blocks).toHaveLength(2);
});
test("AT-M06 未保存の入力・一括削除・履歴保存失敗・別タブ競合", async () => {
	const s = await setup(),
		[a, b] = s.work.chapters;
	const original = s.all;
	s.input({ ...s.current, rawText: "｜原稿《げんこう》" });
	vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("保存失敗"));
	await expect(s.manage(a.id, "clear")).rejects.toThrow("保存失敗");
	expect(s.draft?.rawText).toBe("｜原稿《げんこう》");
	expect(s.past).toHaveLength(0);
	expect(s.all).toEqual(original);
	await s.manage(a.id, "clear");
	expect(s.past).toHaveLength(2);
	expect(s.blocks).toEqual([]);
	const saved = s.work,
		cache = await sizes.get(saved.id);
	vi.spyOn(sizes, "put").mockRejectedValueOnce(Error("失敗"));
	await expect(s.history(false)).rejects.toThrow();
	expect(await works.get(saved.id)).toEqual(saved);
	expect(await sizes.get(saved.id)).toEqual(cache);
	expect(s.future).toHaveLength(0);
	expect((await openWork(saved.id, () => {})).blocks).toHaveLength(0);
	await s.history(false);
	expect(s.current.rawText).toBe("｜原稿《げんこう》");
	await s.history(false);
	expect(s.all).toEqual(original);
	await s.history(true);
	await s.history(true);
	const other = await openWork(saved.id, () => {});
	await other.manage(b.id, "down");
	await expect(s.manage(b.id, "remove")).rejects.toThrow("別画面");
	expect((await openWork(saved.id, () => {})).all).toEqual(other.all);
});
