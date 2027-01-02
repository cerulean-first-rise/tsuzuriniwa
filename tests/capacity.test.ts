import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, it, expect, vi } from "vitest";
import { create, blank, id } from "../src/domain";
import {
	addWork,
	works,
	rows,
	assets,
	sizes,
	openWork,
	capacities,
	recalculate,
	db,
} from "../src/store";
import { estimate, measure, level, limits, MiB } from "../src/capacity";
import { backup, restore } from "../src/backup";

afterEach(async () => {
	await Promise.all([
		works.clear(),
		rows.clear(),
		assets.clear(),
		sizes.clear(),
	]);
});

function bytes(work: unknown, blocks: unknown[]) {
	return new Blob([JSON.stringify({ work, blocks })]).size;
}
it("AT-SIZE01 v2の正本を維持し、初回だけ本文と画像を読み、欠損と版違いを修復", async () => {
	const old = new Dexie("tsuzuriniwa");
	old
		.version(2)
		.stores({ works: "id", blocks: "id,workId", assets: "id,workId" });
	const w = create("作品🌸");
	const meta = {
		id: id(),
		workId: w.id,
		name: "画像",
		cols: 1,
		rows: 1,
		width: 800,
		height: 600,
	};
	w.images.push(meta);
	const block = blank(w.id, w.chapters[0].id, '「朝」\n"夜"');
	const a = {
		id: meta.id,
		workId: w.id,
		mime: "image/png",
		bytes: new ArrayBuffer(123),
	};
	delete w.axes;
	await old.table("works").add(w);
	await old.table("blocks").add(block);
	await old.table("assets").add(a);
	old.close();
	await db.open();
	expect(db.verno).toBe(5);
	const migrated = await works.get(w.id);
	expect(migrated?.axes?.map((a) => a.name)).toEqual([
		"大項目",
		"中項目",
		"小項目",
	]);
	Object.assign(w, { axes: migrated?.axes });
	const start = (await capacities([w])).get(w.id);
	expect(start).toMatchObject({
		imageBytes: 123,
		json: bytes(w, [block]),
		pixels: 480000,
	});
	expect(await works.get(w.id)).toEqual(w);
	expect(await rows.get(block.id)).toEqual(block);
	expect(await assets.get(a.id)).toEqual(a);
	const images = vi.spyOn(assets, "get"),
		blocks = vi.spyOn(rows, "where");
	try {
		expect((await capacities([w])).get(w.id)).toEqual(start);
		expect(images).not.toHaveBeenCalled();
		expect(blocks).not.toHaveBeenCalled();
		await sizes.update(w.id, { revision: 10, json: 0 });
		expect((await capacities([w])).get(w.id)).toEqual(start);
		expect(images).toHaveBeenCalledTimes(1);
		expect(blocks).toHaveBeenCalledTimes(1);
		await sizes.delete(w.id);
		expect(await recalculate(w.id)).toEqual(start);
	} finally {
		images.mockRestore();
		blocks.mockRestore();
	}
});
it("AT-SIZE02 未保存入力は数えず保存、差分、元に戻す、設定、画像登録で更新", async () => {
	const w = create("本文");
	await addWork(w);
	const s = await openWork(w.id, () => {});
	const verify = async () => {
		const c = await sizes.get(w.id);
		expect(c?.json).toBe(bytes(s.work, s.all));
		expect(c?.revision).toBe(s.work.revision);
	};
	await verify();
	await s.edit([blank(w.id, s.chapter, "朝"), blank(w.id, s.chapter, "夕")], 1);
	await verify();
	const original = await sizes.get(w.id);
	s.input({ ...s.all[1], rawText: "日本語🌅\n\\\t" });
	expect(await sizes.get(w.id)).toEqual(original);
	await s.flush();
	await verify();
	await s.history(false);
	await verify();
	await s.history(true);
	await verify();
	await s.edit([], 0);
	await verify();
	const image = {
		id: id(),
		name: "大画像",
		workId: w.id,
		cols: 1,
		rows: 1,
		width: 5000,
		height: 5000,
	};
	await s.write(
		{ ...s.work, show: false, images: [image] },
		[],
		[],
		new Blob(["原画像"], { type: "image/png" }),
	);
	await verify();
	const cache = await sizes.get(w.id);
	expect(cache?.imageBytes).toBe(9);
	expect(cache).toEqual(await recalculate(w.id));
	await s.edit([blank(w.id, s.chapter, "上限を超えても編集可能")], 0);
	await verify();
});
it("AT-SIZE03 ZIP実測と比較、容量キャッシュを復元に流用しない", async () => {
	const w = create("復元");
	await addWork(w);
	const s = await openWork(w.id, () => {});
	await s.edit([blank(w.id, s.chapter, "あ🌷")], 0);
	const zip = await backup(w.id);
	const cache = await sizes.get(w.id);
	if (!cache) throw Error();
	expect(estimate([cache], false).zip).toBe(zip.size);
	await sizes.update(w.id, { json: 1 });
	const [copy] = await restore(zip);
	const next = await sizes.get(copy.id);
	expect(next?.json).toBe(
		bytes(copy, await rows.where("workId").equals(copy.id).toArray()),
	);
	expect(next).toEqual(await recalculate(copy.id));
});
it("AT-SIZE04 境界値と合算、単体上限を個別に判定", () => {
	expect([79, 80, 94, 95, 99, 100, 101].map((n) => level(n, 100))).toEqual([
		0, 1, 1, 2, 2, 3, 3,
	]);
	const base = measure(create("基準"), 0, 0, []);
	const data = { ...base, json: 6 * MiB };
	expect(estimate([data], false).warnings).toEqual([]);
	expect(estimate([data, data, data], true).warnings).toMatchObject([
		{ name: "全作品のJSON（16 MiB）", severity: 3 },
	]);
	for (const item of [
		{ json: limits.json },
		{ largest: limits.image },
		{ pixels: limits.pixels },
		{ imageBytes: limits.zip },
		{ manifest: limits.index },
		{ originals: Array(1998).fill({}) },
	]) {
		const result = estimate([{ ...base, ...item }], false);
		expect(result.warnings[0]?.severity).toBe(3);
	}
});

it("AT-SIZE02 保存トランザクションの中断で容量と正本の両方を戻す", async () => {
	const w = create("中断");
	await addWork(w);
	const before = await sizes.get(w.id);
	const s = await openWork(w.id, () => {});
	const failure = vi.spyOn(sizes, "put").mockImplementationOnce(() => {
		throw Error("中断");
	});
	try {
		await expect(
			s.edit([blank(w.id, s.chapter, "確定していない本文")], 0),
		).rejects.toThrow("中断");
	} finally {
		failure.mockRestore();
	}
	expect(await works.get(w.id)).toEqual(w);
	expect(await rows.where("workId").equals(w.id).count()).toBe(0);
	expect(await sizes.get(w.id)).toEqual(before);
});

it("AT-SIZE03 画像・表情・分類・設定とプリセットがある複数作品のZIPと復元容量", async () => {
	vi.stubGlobal(
		"Image",
		class {
			naturalWidth = 4;
			naturalHeight = 2;
			async decode() {}
		},
	);
	try {
		const w = create("一冊目"),
			other = create("二冊目");
		await addWork(w);
		await addWork(other);
		const s = await openWork(w.id, () => {});
		const entry = (name: string) => ({ name, id: id(), workId: w.id });
		const category = {
			...entry("喜"),
			type: "表情" as const,
			axis: w.axes?.[0].id,
		};
		const person = {
			...entry("春"),
			category: "",
			standard: "春",
			aliases: ["はる"],
		};
		const image = {
			...entry("画像.png"),
			width: 4,
			height: 2,
			cols: 4,
			rows: 2,
		};
		const face = {
			...entry("笑顔"),
			image: image.id,
			person: person.id,
			category: category.id,
			rect: { x: 0, y: 0, w: 1, h: 1 },
		};
		const preset = {
			...entry("配置"),
			cols: 4,
			rows: 2,
			createdAt: 1,
			updatedAt: 2,
			slots: [{ column: 0, row: 0, name: face.name, category: category.id }],
		};
		await s.write(
			{
				...s.work,
				show: false,
				people: [person],
				images: [image],
				faces: [face],
				presets: [preset],
				categories: [category],
			},
			[],
			[],
			new Blob([new ArrayBuffer(6789)], { type: "image/png" }),
		);
		const selected = await backup(w.id);
		const c = await sizes.get(w.id);
		if (!c) throw Error();
		expect(c.json).toBe(bytes(s.work, []));
		expect(estimate([c], false).zip).toBe(selected.size);
		const [copy] = await restore(selected);
		const after = await sizes.get(copy.id);
		expect(after?.originals).toEqual([
			{ id: copy.images[0].id, mime: "image/png", size: 6789 },
		]);
		expect(after).toEqual(await recalculate(copy.id));
		const all = await works.toArray();
		const cached = await capacities(all);
		const zip = await backup();
		expect(estimate([...cached.values()], true).zip).toBe(zip.size);
	} finally {
		vi.unstubAllGlobals();
	}
});
