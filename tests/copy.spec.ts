import { test, expect } from "@playwright/test";
test("AT-WC01/02 作品棚で取消、二重送信、同名コピー、続巻と再読込", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 700 });
	await p.goto("http://127.0.0.1:4174/");
	const tap = (name: string) =>
		p.getByRole("button", { name, exact: true }).first().click();
	const cards = p.locator(".book"),
		dialog = p.getByRole("dialog"),
		title = p.getByLabel("コピー先の作品名");
	const total = p
		.getByLabel("全作品一括のバックアップ概算")
		.locator("progress");
	await p.getByPlaceholder("作品タイトル").fill("花");
	await tap("＋ 作品を作成");
	await p.getByLabel("原稿", { exact: true }).fill("一行目\n二行目");
	await tap("ブロック化");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await expect(cards.locator(".capacity")).toBeVisible();
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await tap("ZIPを作成");
	const save = p.getByRole("button", { name: "ZIPを保存" });
	await expect(save).toBeVisible();
	const old = await total.evaluate((el: HTMLProgressElement) => el.value);
	await tap("作品をコピー");
	await expect(title).toHaveValue("花（コピー）");
	await expect(dialog.getByText("花", { exact: true })).toBeVisible();
	await title.fill("  ");
	await expect(
		dialog.getByRole("button", { name: "コピーを作成" }),
	).toBeDisabled();
	await tap("キャンセル");
	await expect(cards).toHaveCount(1);
	await expect(save).toBeVisible();
	await tap("作品をコピー");
	await title.fill("花");
	await dialog.locator("form").evaluate((form: HTMLFormElement) => {
		form.requestSubmit();
		form.requestSubmit();
	});
	await expect(cards).toHaveCount(2);
	await expect(p.locator("details").getByText("ZIPを保存")).toHaveCount(0);
	await expect(cards.first().getByRole("status")).toBeVisible();
	await expect(cards.first().locator(".capacity")).toBeVisible();
	await expect
		.poll(() => total.evaluate((el: HTMLProgressElement) => el.value))
		.toBeGreaterThan(old);
	await cards.first().getByText("続きから編集").click();
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue("一行目");
	await expect(p.getByRole("button", { name: "元に戻す" })).toBeDisabled();
	await p.getByLabel("本文", { exact: true }).fill("コピー側");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.reload();
	await expect(cards).toHaveCount(2);
	await cards.last().getByText("続きから編集").click();
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue("一行目");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await tap("作品をコピー");
	await p.getByLabel("素材・設定のみコピー").check();
	await title.fill("続巻");
	expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
		true,
	);
	await tap("コピーを作成");
	await expect(cards).toHaveCount(3);
	await p.reload();
	await cards.filter({ hasText: "続巻" }).getByText("続きから編集").click();
	await expect(p.getByLabel("原稿", { exact: true })).toHaveValue("");
	await expect(p.locator("article")).toHaveCount(0);
});
