import "fake-indexeddb/auto";
import Dexie from "dexie";
import { it, expect } from "vitest";
import {
	create,
	id,
	blank,
	categoryLabel,
	choicesFor,
	itemIndex,
} from "../src/domain";
import { db, openWork, assets, outputFiles, sizes } from "../src/store";
it("AT-AX02 DB v4の同名項目を階層ごとに統合し、旧経路と既存画像・本文・HTMLを維持", async () => {
	const old = new Dexie("tsuzuriniwa");
	old.version(4).stores({
		works: "id",
		blocks: "id,workId",
		assets: "id,workId",
		capacity: "id",
		outputs: "id,&token",
		outputFiles: "id",
	});
	const w = create("旧形式");
	delete w.axes;
	const entry = (name: string) => ({ id: id(), name, workId: w.id });
	const category = (name: string, parent?: string) => ({
		...entry(name),
		type: "表情" as const,
		parent,
	});
	const a = category("旅装"),
		b = category("私服"),
		c = category("通常", a.id),
		d = category("通常", b.id),
		e = category("朝", c.id),
		f = category("朝", d.id);
	const personCat = { ...entry("通常"), type: "人物" as const };
	w.categories = [personCat, e, a, b, c, d, f];
	const person = {
		...entry("レオン"),
		standard: "レオン",
		aliases: [],
		category: personCat.id,
	};
	w.people = [person];
	const image = { ...entry("顔.png"), width: 4, height: 1, cols: 4, rows: 1 };
	w.images = [image];
	w.faces = [e.id, f.id, a.id, ""].map((category, x) => ({
		...entry("笑顔"),
		person: person.id,
		image: image.id,
		category,
		rect: { x, y: 0, w: 1, h: 1 },
	}));
	w.presets = [
		{
			...entry("配置"),
			cols: 4,
			rows: 1,
			createdAt: 1,
			updatedAt: 1,
			slots: w.faces.map(({ name, category }, column) => ({
				name,
				category,
				column,
				row: 0,
			})),
		},
	];
	const block = blank(w.id, w.chapters[0].id, "  「朝」\n");
	block.kind = "会話";
	block.dialogue = { person: person.id, face: w.faces[1].id, name: "レオン" };
	const asset = {
		id: image.id,
		workId: w.id,
		bytes: new Uint8Array([1, 2]).buffer,
		mime: "image/png",
	};
	const file = { id: w.id, bytes: new Uint8Array([3, 4]).buffer };
	for (const [name, value] of Object.entries({
		works: w,
		blocks: block,
		assets: asset,
		outputFiles: file,
		capacity: { id: w.id, revision: w.revision },
	}))
		await old.table(name).add(value);
	// A second, invalid legacy work must not leave the first one partly migrated.
	const invalid = create("不正な旧参照");
	delete invalid.axes;
	invalid.categories = [
		{ id: id(), workId: invalid.id, name: "孤立", type: "表情", parent: id() },
	];
	await old.table("works").add(invalid);
	old.close();
	await expect(db.open()).rejects.toThrow();
	db.close();
	await old.open();
	expect(await old.table("works").get(w.id)).toEqual(w);
	expect(await old.table("capacity").get(w.id)).toBeDefined();
	await old.table("works").delete(invalid.id);
	old.close();
	await db.open();
	expect(db.verno).toBe(5);
	const s = await openWork(w.id, () => {}),
		x = s.work;
	expect(x.people).toEqual(w.people);
	expect(x.categories.filter((c) => c.type === "人物")).toEqual([personCat]);
	expect(x.axes?.map((a) => a.name)).toEqual(["大項目", "中項目", "小項目"]);
	expect(x.categories.filter((c) => c.axis).map((c) => c.name)).toEqual([
		"旅装",
		"通常",
		"朝",
		"私服",
	]);
	expect(x.faces.map((face) => face.id)).toEqual(
		w.faces.map((face) => face.id),
	);
	expect(x.faces.map((face) => categoryLabel(x, face.category))).toEqual([
		"旅装 / 通常 / 朝",
		"私服 / 通常 / 朝",
		"旅装",
		"未分類",
	]);
	expect(x.presets[0].slots.map((slot) => slot.category)).toEqual(
		x.faces.map((face) => face.category),
	);
	expect(
		Object.keys(choicesFor(itemIndex(x), x.faces[2].category)),
	).toHaveLength(1);
	expect(s.all).toEqual([block]);
	expect(await assets.get(image.id)).toEqual(asset);
	expect(await outputFiles.get(w.id)).toEqual(file);
	expect(await sizes.get(w.id)).toBeUndefined();
	db.close();
	await db.open();
	expect((await openWork(w.id, () => {})).work).toEqual(x);
});
