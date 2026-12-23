import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { addWork, openWork, list } from "../src/store";
import { blank, create, split, merge, assign } from "../src/domain";
async function setup() {
	const w = create("テスト");
	await addWork(w);
	const s = await openWork(w.id, () => {});
	await s.select(s.chapter);
	return s;
}
test("AT-S08 作品と初期章は一つの書き込み", async () => {
	const w = create("失敗");
	const add = vi
		.spyOn(IDBObjectStore.prototype, "add")
		.mockImplementationOnce(() => {
			throw Error("失敗");
		});
	try {
		await expect(addWork(w)).rejects.toThrow();
	} finally {
		add.mockRestore();
	}
	expect((await list()).some((x) => x.id === w.id)).toBe(false);
});
test("AT-S09/S11/U01〜03 トランザクション失敗後の本文・順序・顔グラ", async () => {
	const s = await setup(),
		w = s.work;
	const base = { workId: w.id, name: "テスト", category: "" };
	const f = {
		...base,
		id: "f",
		image: "i",
		person: "p",
		rect: { x: 0, y: 0, w: 1, h: 1 },
	};
	await s.write(
		{
			...w,
			people: [{ ...base, id: "p", aliases: [], standard: "A" }],
			faces: [f],
			images: [{ ...base, id: "i", width: 1, height: 1, cols: 1, rows: 1 }],
		},
		[],
		[],
		new Blob(["test"]),
	);
	const a = { ...blank(w.id, s.chapter, "「A」\nB"), kind: "会話" as const },
		b = blank(w.id, s.chapter, "B");
	await s.edit([a, b], 0);
	const original = s.all;
	for (const next of [
		[...split(a), b],
		[merge(a, b)],
		[b, a],
		[assign(s.work, s.all, a, f), b],
	]) {
		const failure = vi
			.spyOn(IDBObjectStore.prototype, "put")
			.mockImplementationOnce(() => {
				throw Error("書込失敗");
			});
		try {
			await expect(s.edit(next, 0)).rejects.toThrow();
		} finally {
			failure.mockRestore();
		}
		expect(s.all).toEqual(original);
		expect((await openWork(w.id, () => {})).all).toEqual(original);
		await s.edit(next, 0);
		const saved = s.all;
		expect(saved.map((x) => x.sortOrder)).toEqual(saved.map((_, i) => i));
		await s.history(false);
		expect(s.all).toEqual(original);
		await s.history(true);
		expect(s.all).toEqual(saved);
		await s.history(false);
	}
});
test("AT-U05/U09/S15 履歴上限、再開、複数タブ", async () => {
	const s = await setup(),
		key = s.work.id;
	await s.edit([blank(key, s.chapter)], 0);
	const other = await openWork(key, () => {});
	for (let i = 0; i < 51; i++)
		await s.replace({ ...s.current, rawText: String(i) });
	expect(s.past).toHaveLength(50);
	await expect(
		other.replace({ ...other.current, rawText: "古い" }),
	).rejects.toThrow("別画面");
	expect((await openWork(key, () => {})).current.rawText).toBe("50");
	for (let i = 0; i < 50; i++) await s.history(false);
	expect(s.current.rawText).toBe("0");
	await s.replace({ ...s.current, rawText: "新" });
	expect(s.future).toHaveLength(0);
});
test("AT-W10/U08/S17 編集位置、閲覧とRedo失敗", async () => {
	const s = await setup(),
		key = s.work.id;
	const blocks = ["A", "B", "C"].map((t) => blank(key, s.chapter, t));
	await s.edit(blocks, 1);
	const timestamp = s.work.updated;
	await s.select(s.chapter, blocks[1].id);
	expect(s.work.updated).toBe(timestamp);
	await s.edit([blocks[0], blocks[2]], 1);
	expect((await openWork(key, () => {})).current.rawText).toBe("C");
	await s.history(false);
	const fail = vi
		.spyOn(IDBObjectStore.prototype, "put")
		.mockImplementationOnce(() => {
			throw Error("テスト");
		});
	try {
		await expect(s.history(true)).rejects.toThrow();
	} finally {
		fail.mockRestore();
	}
	expect(s.future).toHaveLength(1);
	expect(s.all).toHaveLength(3);
	await s.history(true);
	expect(s.all).toHaveLength(2);
});
test("数千ブロックの保存と再開", async () => {
	const s = await setup();
	await s.edit(
		Array.from({ length: 2000 }, (_, i) =>
			blank(s.work.id, s.chapter, String(i)),
		),
		1999,
	);
	const reopened = await openWork(s.work.id, () => {});
	expect(reopened.current.rawText).toBe("1999");
});
