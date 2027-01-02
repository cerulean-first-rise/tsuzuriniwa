import "fake-indexeddb/auto";
import Dexie from "dexie";
import { test, expect } from "vitest";
import {
	create,
	blank,
	registerLayout,
	registeredSlots,
	validate,
	type Preset,
} from "../src/domain";
import { db, openWork, assets } from "../src/store";

test("AT-FP05 v1から既存作品・ブロック・割当・元画像を維持して移行", async () => {
	const old = new Dexie("tsuzuriniwa");
	old
		.version(1)
		.stores({ works: "id", blocks: "id,workId", assets: "id,workId" });
	const { presets, ...w } = create("旧作");
	delete w.axes;
	const base = { workId: w.id, name: "元", category: "" };
	w.people.push({ ...base, id: "p", standard: "人物", aliases: [] });
	w.images.push({ ...base, id: "i", width: 10, height: 10, rows: 1, cols: 1 });
	w.faces.push({
		...base,
		id: "f",
		person: "p",
		image: "i",
		rect: { x: 0, y: 0, w: 10, h: 10 },
	});
	const b = blank(w.id, w.chapters[0].id, "「本文」");
	b.kind = "会話";
	b.dialogue = { person: "p", face: "f", name: "別名" };
	const file = {
		id: "i",
		workId: w.id,
		mime: "image/png",
		bytes: new Uint8Array([1, 2, 3]).buffer,
	};
	delete w.axes;
	await old.table("works").add(w);
	await old.table("blocks").add(b);
	await old.table("assets").add(file);
	old.close();
	const s = await openWork(w.id, () => {});
	expect(s.work.axes?.map((a) => a.name)).toEqual([
		"大項目",
		"中項目",
		"小項目",
	]);
	expect(s.work).toEqual({ ...w, presets, axes: s.work.axes });
	expect(s.all).toEqual([b]);
	expect(await assets.get("i")).toEqual(file);
	expect(db.verno).toBe(5);
});
test("AT-FP06 端数のある3列2行、未使用マス、範囲・重複・所属の検証", () => {
	const w = create("試験"),
		workId = w.id;
	w.people.push({
		workId,
		id: "p",
		name: "花",
		standard: "花",
		aliases: [],
		category: "",
	});
	w.images.push({
		workId,
		id: "i",
		name: "画像",
		width: 101,
		height: 53,
		cols: 3,
		rows: 2,
	});
	const slot = { name: "笑顔", column: 2, row: 1, category: "" };
	const preset: Preset = {
		workId,
		id: "k",
		name: "基本",
		cols: 3,
		rows: 2,
		createdAt: 1,
		updatedAt: 1,
		slots: [slot],
	};
	w.presets.push(preset);
	const next = registerLayout(w, preset, "i", "p");
	expect(next.faces).toHaveLength(1);
	expect(registeredSlots(next, w.images[0], "p").get(5)).toEqual(slot);
	expect(next.faces[0].rect).toEqual({ x: 67, y: 26, w: 34, h: 27 });
	expect(w.faces).toHaveLength(0);
	expect(() => registerLayout(next, preset, "i", "p")).toThrow("同名");
	expect(() => registerLayout(w, preset, "i", "他人")).toThrow();
	expect(() => registerLayout(w, { ...preset, cols: 4 }, "i", "p")).toThrow(
		"一致",
	);
	for (const slots of [
		[],
		[slot, { ...slot, name: "別" }],
		[slot, { ...slot, row: 0 }],
		[{ ...slot, category: "不明" }],
		[{ ...slot, column: 3 }],
	]) {
		expect(() =>
			validate({ ...w, presets: [{ ...preset, slots }] }, []),
		).toThrow();
	}
});
