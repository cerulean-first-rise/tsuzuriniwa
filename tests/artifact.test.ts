import "fake-indexeddb/auto";
import Dexie from "dexie";
import { test, expect, vi } from "vitest";
import {
	db,
	works,
	addWork,
	outputs,
	outputFiles,
	sizes,
	rows,
} from "../src/store";
import { discardHtml, replaceHtml, loadHtml } from "../src/artifact";
import { removeWork } from "../src/remove-work";
import { create, blank } from "../src/domain";
import { copyWork } from "../src/copy-work";
import { backup, restore } from "../src/backup";

test("AT-OUT05 DB v3から移行し、HTMLの置換失敗・競合と作品の独立性を確認", async () => {
	const old = new Dexie("tsuzuriniwa");
	old.version(3).stores({
		works: "id",
		blocks: "id,workId",
		assets: "id,workId",
		capacity: "id",
	});
	const w = create("ミリアの朝");
	const b = blank(w.id, w.chapters[0].id, "  朝\n");
	delete w.axes;
	await old.table("works").add(w);
	await old.table("blocks").add(b);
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
	expect(await works.get(w.id)).toEqual(w);
	expect(await rows.get(b.id)).toEqual(b);
	expect(await outputs.count()).toBe(0);
	const other = create("レオン");
	await addWork(other);
	const size = await sizes.get(other.id);
	const first = await replaceHtml(w, new Blob(["旧版"]));
	const second = await replaceHtml(other, new Blob(["別作品"]));
	expect(await sizes.get(other.id)).toEqual(size);
	const file = new Blob(["新版"]);
	await expect(replaceHtml(w, file, second.token)).rejects.toThrow("別の画面");
	await expect(
		replaceHtml({ ...w, revision: w.revision + 1 }, file, first.token),
	).rejects.toThrow("変更");
	const put = outputFiles.put.bind(outputFiles);
	const mock = vi.spyOn(outputFiles, "put").mockImplementationOnce((item) =>
		put(item).then(() => {
			throw new DOMException("容量不足", "QuotaExceededError");
		}),
	);
	await expect(replaceHtml(w, file, first.token)).rejects.toThrow("容量不足");
	mock.mockRestore();
	expect(await (await loadHtml(first.token)).file.text()).toBe("旧版");
	const next = await replaceHtml(w, file, first.token);
	await expect(discardHtml(w.id, first.token)).rejects.toThrow("変更");
	expect(await outputs.count()).toBe(2);
	for (const key of [w.id, ""]) {
		const zip = await backup(key);
		for (const restored of await restore(zip))
			expect(await outputs.get(restored.id)).toBeUndefined();
	}
	for (const materials of [true, false]) {
		const copy = await copyWork(w.id, "朝の続き", materials);
		expect(await outputs.get(copy.id)).toBeUndefined();
	}
	await discardHtml(w.id, next.token);
	expect(await works.get(w.id)).toEqual(w);
	expect(await rows.get(b.id)).toEqual(b);
	await replaceHtml(w, file);
	await removeWork(w, 1);
	expect(await outputs.get(w.id)).toBeUndefined();
	expect(await outputFiles.get(w.id)).toBeUndefined();
	expect(await (await loadHtml(second.token)).file.text()).toBe("別作品");
});
