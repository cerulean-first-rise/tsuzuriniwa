import { test, expect } from "@playwright/test";

test("AT-BK02/03 全作品のZIPを空の棚で復元、破損を拒否して再選択", async ({
	page,
	browser,
}) => {
	const url = "http://127.0.0.1:4174/";
	await page.goto(url);
	for (const title of ["春", "夏"]) {
		await page.getByPlaceholder("作品タイトル").fill(title);
		await page.getByRole("button", { name: "＋ 作品を作成" }).click();
		await page.getByRole("button", { name: "‹ 章一覧" }).click();
		await page.getByRole("button", { name: "‹ 作品棚" }).click();
	}
	await page.getByText("バックアップ・復元", { exact: true }).click();
	await page.getByRole("button", { name: "ZIPを作成" }).click();
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		page.getByRole("button", { name: "ZIPを保存" }).click(),
	]);
	const path = await download.path();
	// Separate storage, as on a fresh device. Never clear the source.
	const dest = await browser.newPage({
		viewport: { width: 375, height: 812 },
		hasTouch: true,
	});
	try {
		await dest.goto(url);
		await dest.getByText("バックアップ・復元", { exact: true }).click();
		const input = dest.getByLabel("復元するZIP");
		const restore = dest.getByRole("button", { name: "新しい作品として復元" });
		await expect(restore).toBeDisabled();
		await input.evaluate((el) => {
			const dt = new DataTransfer();
			dt.items.add(
				new File(["dummy"], "broken.zip", { type: "application/zip" }),
			);
			(el as HTMLInputElement).files = dt.files;
			el.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await restore.click();
		await expect(dest.getByRole("alert")).toContainText("追加なし");
		await expect(dest.locator("article")).toHaveCount(0);
		await input.setInputFiles(path);
		await expect(dest.getByRole("alert")).toHaveCount(0);
		await expect(dest.locator("article")).toHaveCount(0);
		await restore.click();
		await expect(dest.getByRole("status")).toContainText("2作品を新しく追加");
		await expect(restore).toBeDisabled();
		await expect(dest.locator("article")).toHaveCount(2);
		for (const title of ["春", "夏"])
			await expect(dest.getByText(title, { exact: true })).toBeVisible();
		expect(
			await dest.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
	} finally {
		await dest.close();
	}
});
