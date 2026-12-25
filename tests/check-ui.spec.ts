import { test, expect } from "@playwright/test";

test("AT-CK08 状況を表示したままドラッグ、空章の実行、章ごとの状態と再起動", async ({
	page: p,
}) => {
	const tap = (name: string) =>
		p.getByRole("button", { name, exact: true }).click();
	await p.goto("http://127.0.0.1:4174/");
	await p.getByPlaceholder("作品タイトル").fill("レオンの旅");
	await tap("＋ 作品を作成");
	await tap("‹ 章一覧");
	await p.getByLabel("章タイトル").fill("次章");
	await tap("章を作成");
	const toggle = p.getByLabel("チェック状況を表示");
	await toggle.check();
	const cards = p.locator(".chapter-card"),
		links = p.locator(".chapter-checks button");
	await expect(links).toHaveCount(2);
	await links.first().tap({ position: { x: 3, y: 4 } });
	await tap("チェック実行");
	await expect(p.getByText("完了", { exact: true })).toBeVisible();
	await tap("‹ 章一覧");
	await expect(links.first()).toContainText("完了");
	await expect(links.last()).toContainText("未実行");
	await p.evaluate(() => window.scrollTo(0, 0));
	await cards.first().locator(".chapter-grip").hover();
	await p.mouse.down();
	const box = await cards.last().boundingBox();
	if (!box) throw Error();
	await p.mouse.move(40, box.y + box.height - 6, { steps: 5 });
	await expect(p.locator(".chapter-drop")).toContainText("2 / 2");
	await p.mouse.up();
	await expect(cards.last().locator("b")).toHaveText("無題の章");
	await expect(links.last()).toContainText("完了");
	await tap("元に戻す");
	await expect(links.first()).toContainText("完了");
	await toggle.uncheck();
	await expect(links).toHaveCount(0);
	await p.reload();
	await p.locator(".book .link").click();
	await expect(toggle).not.toBeChecked();
	await toggle.check();
	await links.first().tap();
	await tap("実行履歴");
	await expect(p.locator(".review .card")).toHaveCount(1);
});
