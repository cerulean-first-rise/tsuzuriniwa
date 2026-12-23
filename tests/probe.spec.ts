import { expect, test } from "@playwright/test";
test("保存、復帰、オリジンの分離", async ({ page }) => {
	const url = "http://127.0.0.1:4174/probe.html";
	await page.goto(url);
	await expect(page.getByText("まだ保存していません")).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	await page.getByText("ダミーデータを保存").tap();
	await expect(page.getByText("保存しました")).toBeVisible();
	const value = await page.locator("strong").innerText();
	await page.getByRole("button", { name: "再読み込み" }).tap();
	await expect(page.getByText("保存データを復元しました")).toBeVisible();
	await expect(page.locator("strong")).toHaveText(value);
	await page.goto("http://localhost:4174/probe.html");
	await expect(page.getByText("まだ保存していません")).toBeVisible();
	await page.goto(url);
	await expect(page.locator("strong")).toHaveText(value);
});
