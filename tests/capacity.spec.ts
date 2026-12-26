import { test, expect } from "@playwright/test";

test("AT-SIZE05 作品棚の使用率と上限別の警告、超過時も編集可能", async ({
	page,
}) => {
	test.setTimeout(90000);
	await page.goto("http://127.0.0.1:4174/");
	const tap = (name: string) =>
		page.getByRole("button", { name, exact: true }).click();
	await page.getByPlaceholder("作品タイトル").fill("春");
	await tap("＋ 作品を作成");
	await page.getByLabel("原稿", { exact: true }).fill("「はじめまして」");
	await tap("ブロック化");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	const one = page.locator("article .capacity"),
		total = page.locator("fieldset > .capacity");
	await expect(one).toHaveAttribute("data-level", "0");
	await expect(one).toContainText("画像 0 B");
	await expect(one).toContainText("本文・設定等のJSON");
	await expect(one.getByRole("progressbar")).toHaveAttribute(
		"max",
		String(64 * 1024 * 1024),
	);
	await expect(total).toContainText("IndexedDB");
	// Only adjust derived values in this isolated context. Avoid creating huge mobile fixtures.
	async function simulated(values: Record<string, number>) {
		await page.evaluate(async (values) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const r = indexedDB.open("tsuzuriniwa");
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			try {
				await new Promise<void>((resolve, reject) => {
					const tx = db.transaction("capacity", "readwrite"),
						store = tx.objectStore("capacity"),
						req = store.getAll();
					req.onsuccess = () => store.put({ ...req.result[0], ...values });
					tx.oncomplete = () => resolve();
					tx.onabort = () => reject(tx.error);
				});
			} finally {
				db.close();
			}
		}, values);
		await page.reload();
	}
	const mb = 1024 * 1024;
	await simulated({ imageBytes: 52 * mb });
	await expect(one).toContainText("△ 注意");
	await expect(one).toContainText("ZIP全体");
	await simulated({ imageBytes: 61 * mb });
	await expect(one).toContainText("⚠ 警告");
	await simulated({
		imageBytes: 16 * mb,
		largest: 16 * mb,
		json: 8 * mb,
		pixels: 24000000,
	});
	await expect(one).toContainText("画像1枚（16 MiB）");
	await expect(one).toContainText("2400万画素");
	await expect(one).toContainText("1作品のJSON");
	await expect(one).toContainText("バックアップできない可能性");
	await expect(total).toContainText("全作品を一括でバックアップできない可能性");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	await tap("続きから編集");
	await page.getByLabel("本文", { exact: true }).fill("続けて編集");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await tap("続きから編集");
	await expect(page.getByLabel("本文", { exact: true })).toHaveValue(
		"続けて編集",
	);
});
