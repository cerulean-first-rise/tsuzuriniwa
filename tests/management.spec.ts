import { test, expect, type Page } from "@playwright/test";
function controls(p: Page) {
	const btn = (name: string) => p.getByRole("button", { name, exact: true });
	const tap = (name: string) => btn(name).click();
	const chapters = p.locator(".chapter-card");
	const menu = async (index: number) => {
		const panel = chapters.nth(index).locator("details");
		if (!(await panel.evaluate((el) => el.hasAttribute("open"))))
			await panel.locator("summary").click();
		return panel;
	};
	async function action(i: number, name: string, accept = true) {
		let message = "";
		const panel = await menu(i);
		p.once("dialog", async (d) => {
			message = d.message();
			if (accept) await d.accept();
			else await d.dismiss();
		});
		await panel.getByRole("button", { name, exact: true }).click();
		await expect(p.getByRole("status")).toHaveText("保存済み");
		expect(message).toContain(name);
		return message;
	}
	return { btn, tap, chapters, menu, action };
}
test.beforeEach(async ({ page: p }) => {
	await p.goto("http://127.0.0.1:4174/");
	await p.getByPlaceholder("作品タイトル").fill("試験作");
	await controls(p).tap("＋ 作品を作成");
	await p.getByLabel("原稿", { exact: true }).fill("A\nB");
	await controls(p).tap("ブロック化");
	await controls(p).tap("‹ 章一覧");
});
test("AT-M01 作品削除の影響表示、取消、全削除と再起動", async ({ page: p }) => {
	const { tap } = controls(p);
	await tap("‹ 作品棚");
	await tap("作品を削除");
	const dialog = p.getByRole("dialog");
	for (const t of [
		"試験作",
		"1章",
		"2ブロック",
		"元画像 0枚",
		"人物 0人",
		"表情 0件",
		"バックアップ概算",
		"元に戻せません",
	])
		await expect(dialog).toContainText(t);
	await tap("キャンセル");
	await expect(p.locator(".book")).toHaveCount(1);
	await tap("作品を削除");
	await tap("この作品を削除");
	await expect(p.getByText("まだ作品がありません。")).toBeVisible();
	await p.reload();
	await expect(p.getByText("まだ作品がありません。")).toBeVisible();
	await expect(p.locator(".book")).toHaveCount(0);
});
test("AT-M02 上下結合、取消、一括削除と章一覧の履歴", async ({ page: p }) => {
	test.setTimeout(120000);
	const { tap, chapters, action, menu } = controls(p);
	for (const title of ["中章", "終章"]) {
		await p.getByLabel("章タイトル").fill(title);
		await tap("章を作成");
		await chapters.filter({ hasText: title }).locator(".link").click();
		await p
			.getByLabel("原稿", { exact: true })
			.fill(title === "中章" ? "C\nD" : "E");
		await tap("ブロック化");
		await tap("‹ 章一覧");
	}
	await expect(
		(await menu(0)).getByRole("button", { name: "上の章と結合" }),
	).toBeDisabled();
	await expect(
		(await menu(2)).getByRole("button", { name: "下の章と結合" }),
	).toBeDisabled();
	const msg = await action(1, "下の章と結合", false);
	for (const t of ["中章", "終章", "2ブロック", "削除されません"])
		expect(msg).toContain(t);
	await expect(chapters).toHaveCount(3);
	await action(1, "上の章と結合");
	await expect(chapters.first()).toContainText("4 ブロック");
	await tap("元に戻す");
	await expect(chapters).toHaveCount(3);
	await action(1, "下の章と結合");
	await expect(chapters.last()).toContainText("3 ブロック");
	await chapters.last().locator(".link").click();
	await expect(p.locator("article .text")).toHaveText(["C", "D", "E"]);
	await tap("‹ 章一覧");
	await action(0, "章とブロックを削除");
	await expect(chapters).toHaveCount(1);
	const one = await menu(0);
	for (const name of ["上の章と結合", "下の章と結合", "章とブロックを削除"])
		await expect(one.getByRole("button", { name })).toBeDisabled();
	await action(0, "全ブロックを削除");
	await expect(chapters).toContainText("0 ブロック");
	await expect(
		(await menu(0)).getByRole("button", { name: "全ブロックを削除" }),
	).toBeDisabled();
	await tap("元に戻す");
	await expect(chapters).toContainText("3 ブロック");
	await tap("やり直す");
	await expect(chapters).toContainText("0 ブロック");
	await tap("‹ 作品棚");
	await p.reload();
	await tap("続きから編集");
	await p.getByLabel("原稿", { exact: true }).fill("次の原稿");
	await tap("ブロック化");
	await expect(p.locator("article .text")).toHaveText("次の原稿");
});
test("AT-M03 章一覧から取り込みを取り消して原稿を確認し再適用", async ({
	page: p,
}) => {
	const { tap } = controls(p);
	await tap("元に戻す");
	await expect(p.getByLabel("原稿", { exact: true })).toHaveValue("A\nB");
	await tap("やり直す");
	await expect(p.locator("article")).toHaveCount(2);
});
