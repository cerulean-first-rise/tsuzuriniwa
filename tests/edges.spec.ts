import { expect, test } from "@playwright/test";

test("AT-B03/B05/B09/B18/B19/T03/T12/T13 入力パネル再利用、端点、複数行、記法", async ({
	page: p,
}) => {
	await p.goto("http://127.0.0.1:4174/");
	const tap = (name: string) =>
		p.getByRole("button", { name, exact: true }).click();
	const area = p.getByLabel("本文"),
		cards = p.locator("article");
	await expect(p.getByText(/まだ作品がありません/)).toBeVisible();
	await p.getByPlaceholder("作品タイトル").fill("原稿");
	await tap("＋ 作品を作成");
	await expect(p.getByLabel("原稿", { exact: true })).toBeVisible();
	const long = "長い文章\n".repeat(400);
	await tap("空ブロック追加");
	await area.fill(long);
	await tap("編集を閉じる");
	{
		const text = " 　 \n\t";
		await tap("＋ 原稿を貼り付け");
		await expect(p.getByLabel("原稿", { exact: true })).toHaveValue("");
		await p.getByLabel("原稿", { exact: true }).fill(text);
		await tap("ブロック化");
		await expect(p.getByLabel("原稿", { exact: true })).toHaveCount(0);
	}
	await expect(cards).toHaveCount(2);
	await expect(cards.first().locator(".text")).toHaveJSProperty(
		"textContent",
		long,
	);
	await cards.first().locator(".link").click();
	await expect(area).toHaveValue(long);
	for (const i of [0, long.length]) {
		await area.evaluate(
			(el: HTMLTextAreaElement, n) => el.setSelectionRange(n, n),
			i,
		);
		await tap("位置分割");
		await expect(area).toHaveValue(long);
		await expect(cards).toHaveCount(2);
	}
	await cards.last().locator(".link").click();
	await tap("改行分割");
	await expect(cards).toHaveCount(2);
	await cards.last().locator(".link").click();
	await expect(area).toHaveValue(" 　 \n\t");
	await area.fill("｜月\n影《つきかげ》");
	await tap("改行分割");
	await expect(p.getByRole("alert")).toContainText("装飾");
	await tap("閉じる");
	await area.fill("あ月《つき》い《《声》》う");
	await tap("装飾");
	await tap("あ");
	await tap("い");
	await expect(p.getByRole("alert")).toContainText("またげません");
	await tap("月");
	await tap("装飾削除");
	await expect(area).toHaveValue("あ月い《《声》》う");
	await tap("装飾");
	await tap("声");
	await tap("装飾削除");
	await expect(area).toHaveValue("あ月い声う");
	await area.fill("｜月影《");
	await tap("読者画面");
	await expect(p.locator(".paper")).toHaveText("｜月影《");
	await p.reload();
	await tap("続きから編集");
	await expect(area).toHaveValue("｜月影《");
});

test("AT-F06/F10/A02/N06/N09/R04 人物の変更・移動と確定名", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.goto("http://127.0.0.1:4174/");
	const tap = (name: string) =>
		p.getByRole("button", { name, exact: true }).first().click();
	const fill = (name: string, v: string) =>
		p.getByLabel(name, { exact: true }).fill(v);
	await p.getByPlaceholder("作品タイトル").fill("星降る庭");
	await tap("＋ 作品を作成");
	await tap("‹ 章一覧");
	await fill("章タイトル", "後章");
	await tap("章を作成");
	await tap("人物・顔グラ管理");
	await tap("人物");
	await p.getByText("人物カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("人物カテゴリ名").fill("主人公");
	await tap("カテゴリ追加");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "美咲");
	await expect(p.getByLabel("標準表示名")).toHaveValue("美咲");
	await fill("標準表示名", "謎の少女");
	await fill("別名（任意・1行に1つ）", "少女");
	await p
		.getByLabel("人物カテゴリ（任意）", { exact: true })
		.selectOption({ label: "主人公" });
	await tap("人物を登録");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "拓也");
	await fill("別名（任意・1行に1つ）", "旅人");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.locator("input[type=file]").evaluate(async (el) => {
		const c = document.createElement("canvas");
		c.width = 80;
		c.height = 40;
		const data = new DataTransfer();
		const blob = await new Promise<Blob>((resolve, reject) =>
			c.toBlob((b) => (b ? resolve(b) : reject())),
		);
		data.items.add(new File([blob], "画像.png", { type: "image/png" }));
		(el as HTMLInputElement).files = data.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await tap("画像を登録");
	await tap("元画像一覧へ");
	await expect(
		p.getByRole("heading", { name: "元画像", exact: true }),
	).toBeVisible();
	await expect(p.locator(".grid")).toHaveCount(0);
	await p.locator(".image-row").last().click();
	await p.getByLabel("人物を選択").selectOption({ label: "美咲" });
	for (const name of ["通常", "笑顔", "喜び", "驚き", "悲しみ"]) {
		if (name !== "通常") await tap("別表情を追加");
		await p.getByPlaceholder("表情名").fill(name);
		await tap("表情を登録");
		await expect(
			p.locator(".grid").getByText(name, { exact: true }),
		).toBeVisible();
		await expect(p.getByPlaceholder("表情名")).toHaveValue(name);
	}
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	for (const chapter of [/無題の章/, /後章/]) {
		await p.getByRole("button", { name: chapter }).click();
		await tap("空ブロック追加");
		await tap("会話");
		await fill("本文", "「月《つき》《《夜》》」");
		await tap("＋ 顔グラ未設定");
		await p.getByLabel("人物絞り込み").selectOption({ label: "未分類" });
		await expect(p.getByText("拓也", { exact: true })).toBeVisible();
		await p.getByLabel("人物絞り込み").selectOption({ label: "主人公" });
		await tap("美咲");
		expect(
			await p
				.locator(".sheet .strip")
				.last()
				.evaluate((e) => e.scrollWidth > e.clientWidth),
		).toBe(true);
		await tap("通常");
		await tap("完了");
		await expect(p.getByLabel("表示名")).toHaveValue("謎の少女");
		await tap("‹ 章一覧");
	}
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("空ブロック追加");
	await p.locator("article .link").first().click();
	await fill("表示名", "その後");
	await p.locator("summary").click();
	await tap("下へ移動");
	await expect(p.getByLabel("表示名")).toHaveValue("その後");
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("美咲");
	await fill("人物名（管理用）", "内部名変更");
	await fill("標準表示名", "変更");
	await p
		.getByRole("textbox", { name: "別名（任意・1行に1つ）" })
		.fill("新しい別名");
	await tap("人物を更新");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	for (const visible of [false, true]) {
		await tap("作品設定");
		const check = p.getByLabel("読者に名前を表示");
		await check.click();
		await expect(check).toBeChecked({ checked: visible });
		await tap("‹ 章一覧");
		await p.getByRole("button", { name: /後章/ }).click();
		await expect(p.locator("article .name")).toHaveCount(visible ? 1 : 0);
		if (visible)
			await expect(p.locator("article .name")).toHaveText("謎の少女");
		await tap("読者画面");
		await expect(p.locator(".portrait")).toHaveCount(1);
		await expect(p.locator("rt")).toHaveText("つき");
		await expect(p.locator(".dots")).toHaveText("夜");
		await expect(p.locator(".name")).toHaveCount(visible ? 1 : 0);
		await tap("‹ 編集に戻る");
		await tap("‹ 章一覧");
	}
});
