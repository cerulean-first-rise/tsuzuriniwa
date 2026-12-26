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

test("AT-M09 タッチ幅のグリップ、途中取消、両端、管理メニュー", async ({
	page: p,
	browserName,
}) => {
	const { chapters, tap } = controls(p);
	const grip = chapters.first().locator(".chapter-grip");
	await expect(grip).toBeDisabled();
	for (const name of ["中章", "終章"]) {
		await p.getByLabel("章タイトル").fill(name);
		await tap("章を作成");
	}
	const titles = chapters.locator("b");
	const original = ["無題の章", "中章", "終章"];
	await expect(titles).toHaveText(original);
	await p.evaluate(() => window.scrollTo(0, 0));
	const client =
		browserName === "chromium" ? await p.context().newCDPSession(p) : null;
	for (const cancel of [true, false]) {
		// The first drag can auto-scroll near the bottom before touchCancel.
		const box = await grip.boundingBox(),
			last = await chapters.last().boundingBox();
		if (!box || !last) throw Error();
		const x = box.x + 20,
			y = box.y + 20,
			end = last.y + last.height - 10;
		if (client) {
			await client.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x, y }],
			});
			await client.send("Input.dispatchTouchEvent", {
				type: "touchMove",
				touchPoints: [{ x, y: end }],
			});
		} else {
			await p.mouse.move(x, y);
			await p.mouse.down();
			await p.mouse.move(x, end, { steps: 6 });
		}
		await expect(p.locator(".chapter-drop")).toContainText("3 / 3");
		await expect(titles).toHaveText(original);
		if (client)
			await client.send("Input.dispatchTouchEvent", {
				type: cancel ? "touchCancel" : "touchEnd",
				touchPoints: [],
			});
		else {
			if (cancel) await p.keyboard.press("Escape");
			await p.mouse.up();
		}
		await expect(p.locator(".chapter-drop")).toHaveCount(0);
		await expect(titles).toHaveText(
			cancel ? original : ["中章", "終章", "無題の章"],
		);
	}
	await tap("元に戻す");
	await expect(titles).toHaveText(original);
	await tap("やり直す");
	await expect(titles).toHaveText(["中章", "終章", "無題の章"]);
});
test("AT-M09 長い章一覧の上下端スクロールとメニュー移動", async ({
	page: p,
}) => {
	const { chapters, tap, menu } = controls(p);
	for (let i = 1; i < 9; i++) {
		await p.getByLabel("章タイトル").fill(`章${i}`);
		await tap("章を作成");
	}
	const titles = chapters.locator("b");
	await expect(titles).toHaveCount(9);
	await p.evaluate(() => window.scrollTo(0, 0));
	const first = chapters.first().locator(".chapter-grip");
	await first.hover();
	await p.mouse.down();
	await p.mouse.move(280, 800);
	await expect(p.locator(".chapter-drop")).toContainText("9 / 9");
	await expect
		.poll(() => p.evaluate(() => window.scrollY))
		.toBeGreaterThan(100);
	await p.mouse.move(280, 15);
	await expect(p.locator(".chapter-drop")).toContainText("1 / 9");
	await p.mouse.up();
	await expect(titles.first()).toHaveText("無題の章");
	await (await menu(1)).getByRole("button", { name: "上へ移動" }).tap();
	await expect(titles.first()).toHaveText("章1");
	await (await menu(0)).getByRole("button", { name: "下へ移動" }).tap();
	await expect(titles.first()).toHaveText("無題の章");
});
test("AT-M10 章分割の確認、取消、タイトルと再開", async ({ page: p }) => {
	const { chapters, tap, btn } = controls(p);
	await chapters.first().locator(".link").tap();
	await p.locator("article .link").last().tap();
	await p.locator("article.selected summary").tap();
	await tap("ここから新しい章にする");
	const dialog = p.getByRole("dialog");
	for (const t of ["無題の章", "残る：1ブロック", "移動：1ブロック"])
		await expect(dialog).toContainText(t);
	await expect(dialog.getByRole("textbox")).toHaveValue("無題の章");
	await tap("キャンセル");
	await expect(p.locator("article")).toHaveCount(2);
	await tap("ここから新しい章にする");
	await dialog.getByRole("textbox").fill(" ");
	await expect(btn("章を分割")).toBeDisabled();
	await dialog.getByRole("textbox").fill("続き");
	await tap("章を分割");
	await expect(p.locator("article")).toHaveCount(1);
	await expect(p.locator("article.selected textarea")).toHaveValue("B");
	await tap("元に戻す");
	await expect(p.locator("article")).toHaveCount(2);
	await tap("やり直す");
	await expect(p.locator("article")).toHaveCount(1);
	await tap("‹ 章一覧");
	await expect(chapters.locator("b")).toHaveText(["無題の章", "続き"]);
	await p.reload();
	await tap("続きから編集");
	await expect(p.locator("article")).toHaveCount(1);
	await expect(p.locator("article .text")).toHaveText("B");
});

test("AT-W05 320pxの長い章名、改名、グリップと編集領域の分離", async ({
	page: p,
	browserName,
}) => {
	await p.setViewportSize({ width: 320, height: 640 });
	const { chapters, tap, btn } = controls(p);
	const title = `夜明けの駅で待ち合わせる二人の物語${"Chapter".repeat(12)}`;
	const card = chapters.first(),
		link = card.locator(".link"),
		grip = card.locator(".chapter-grip"),
		summary = card.locator("summary");
	await expect(btn("改名")).toHaveCount(0);
	await summary.tap();
	await expect(btn("改名")).toBeVisible();
	await summary.tap();
	await expect(btn("改名")).toHaveCount(0);
	await summary.tap();
	await btn("改名").tap();
	await p.getByLabel("章タイトル").fill(title);
	await tap("名前を保存");
	await expect(link.locator("b")).toHaveText(title);
	await p.getByLabel("章タイトル").fill("続章");
	await tap("章を作成");
	await expect(grip).toBeEnabled();
	await p.evaluate(() => window.scrollTo(0, 0));
	for (const el of [link, grip]) {
		await expect(el).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
		await expect(el).toHaveCSS("border-left-width", "0px");
	}
	const [handle, name, count, arrow] = await Promise.all(
		[
			grip,
			link.locator("b"),
			link.locator("small"),
			link.locator(".book-arrow"),
		].map((l) => l.evaluate((el) => el.getBoundingClientRect().toJSON())),
	);
	expect(handle.width).toBeGreaterThanOrEqual(44);
	expect(handle.height).toBeGreaterThanOrEqual(44);
	expect(handle.right).toBeLessThanOrEqual(name.left);
	expect(name.height).toBeGreaterThan(45);
	expect(name.bottom).toBeLessThanOrEqual(count.top);
	expect(name.right).toBeLessThan(arrow.left);
	expect(arrow.right).toBeLessThan(320);
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	await grip.tap();
	await expect(chapters).toHaveCount(2);
	if (browserName === "chromium") {
		const client = await p.context().newCDPSession(p);
		const y = Math.round(name.top + 80);
		for (let i = 0; i < 6; i++)
			await client.send("Input.dispatchTouchEvent", {
				type: i ? "touchMove" : "touchStart",
				touchPoints: [{ x: 145, y: y - i * 32 }],
			});
		await client.send("Input.dispatchTouchEvent", {
			type: "touchEnd",
			touchPoints: [],
		});
		await expect
			.poll(() => p.evaluate(() => window.scrollY))
			.toBeGreaterThan(30);
		await expect(chapters.locator("b")).toHaveText([title, "続章"]);
		await expect(p.locator(".chapter-drop")).toHaveCount(0);
		await client.detach();
	}
	await link.locator(".book-arrow").click();
	await expect(p.locator("article")).toHaveCount(2);
});
