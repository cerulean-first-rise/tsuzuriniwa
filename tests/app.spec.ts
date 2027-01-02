import { Buffer } from "node:buffer";
import { test, expect, type Page } from "@playwright/test";
const url = process.env.TSUZURI_PAGES_TEST
	? "http://127.0.0.1:4174/novel-game-engine/"
	: "http://127.0.0.1:4174/";
const F1 =
	"扉が開いた。\n\n  「おはよう」\n彼女はこちらを見た。\n「今日は出かけよう」";
const F2 =
	"｜月影《つきかげ》が揺れた。\n漢字《かんじ》を書く。\n\n《《大事な言葉》》";
function ui(p: Page) {
	const btn = (name: string) => p.getByRole("button", { name, exact: true });
	const tap = (name: string) => btn(name).first().click();
	const fill = (name: string, v: string) =>
		p.getByLabel(name, { exact: true }).fill(v);
	async function create(name = "星降る庭") {
		await p.getByPlaceholder("作品タイトル").fill(name);
		await tap("＋ 作品を作成");
		await expect(p.getByLabel("原稿", { exact: true })).toBeVisible();
		await tap("‹ 章一覧");
		await expect(p.getByText("章一覧", { exact: true })).toBeVisible();
	}
	async function paste(v: string) {
		await fill("原稿", v);
		await tap("ブロック化");
	}
	async function selectImage(width = 576, height = 288) {
		const data = await p.evaluate(
			([width, height]) => {
				const c = document.createElement("canvas");
				c.width = width;
				c.height = height;
				const ctx = c.getContext("2d");
				if (ctx)
					for (let i = 0; i < 8; i++) {
						ctx.fillStyle = `hsl(${i * 43} 70% 50%)`;
						ctx.fillRect((i % 4) * 144, Math.floor(i / 4) * 144, 144, 144);
					}
				return c.toDataURL();
			},
			[width, height],
		);
		await p.locator("input[type=file]").evaluate((input, url) => {
			const data = new DataTransfer();
			data.items.add(
				new File(
					[Uint8Array.from(atob(url.split(",")[1]), (s) => s.charCodeAt(0))],
					"IMG-A.png",
					{ type: "image/png" },
				),
			);
			(input as HTMLInputElement).files = data.files;
			input.dispatchEvent(new Event("change", { bubbles: true }));
		}, data);
	}
	async function image(width = 576, height = 288) {
		await selectImage(width, height);
		await tap("画像を登録");
		await expect(p.getByRole("status")).toHaveText("保存済み");
		await tap("元画像一覧へ");
		await expect(
			p.getByRole("heading", { name: "元画像", exact: true }),
		).toBeVisible();
		await expect(p.locator(".grid")).toHaveCount(0);
		await p.locator(".image-row").last().click();
		await expect(p.locator(".grid")).toBeVisible();
	}
	async function people() {
		await tap("人物・顔グラ管理");
		await tap("人物");
		await p.getByText("人物カテゴリの管理", { exact: true }).click();
		await p.getByPlaceholder("人物カテゴリ名").fill("主人公");
		await tap("カテゴリ追加");
		await tap("＋ 人物を追加");
		await fill("人物名（管理用）", "美咲");
		await fill("別名（任意・1行に1つ）", "？？？\n謎の少女");
		await p
			.getByLabel("人物カテゴリ（任意）", { exact: true })
			.selectOption({ label: "主人公" });
		await tap("人物を登録");
		await expect(
			p.getByRole("heading", { name: "人物", exact: true }),
		).toBeVisible();
		await tap("‹ 管理メニュー");
		await tap("元画像");
		await tap("＋ 画像を追加");
		await image();
		for (const [n, name] of ["通常", "笑顔"].entries()) {
			await p.locator(".grid button").nth(n).click();
			await p.getByPlaceholder("表情名").fill(name);
			await tap("表情を登録");
			await expect(
				p.locator(".grid").getByText(name, { exact: true }),
			).toBeVisible();
		}
		await tap("‹ 元画像");
		await tap("‹ 管理メニュー");
		await tap("‹ 章一覧");
	}
	async function face(name: string) {
		await tap("＋ 顔グラ未設定");
		await tap(name);
		await tap("完了");
		await expect(btn("顔グラ変更")).toBeVisible();
	}
	return { tap, fill, btn, paste, create, people, face, image, selectImage };
}
test.beforeEach(async ({ page }) => {
	await page.goto(url);
});
test("AT-E01 制作、前章の名前、読者、復帰、別作品", async ({ page: p }) => {
	test.setTimeout(90000);
	const { tap, fill, create, paste, people, face } = ui(p);
	await create();
	await p.locator(".chapter-menu summary").click();
	await tap("改名");
	await fill("章タイトル", "出会い");
	await tap("名前を保存");
	await expect(p.getByText("出会い")).toBeVisible();
	await fill("章タイトル", "旅立ち");
	await tap("章を作成");
	await p.getByText("出会い").click();
	await paste(F1);
	const cards = p.locator("article");
	await expect(cards).toHaveCount(4);
	await expect(cards.locator("small")).toHaveText([
		"1 地の文",
		"2 会話",
		"3 地の文",
		"4 会話",
	]);
	await tap("‹ 章一覧");
	await people();
	await p.getByText("出会い").click();
	await cards.nth(1).locator(".link").click();
	await face("通常");
	await fill("表示名", "？？？");
	await cards.nth(3).locator(".link").click();
	await face("笑顔");
	await expect(p.getByLabel("表示名")).toHaveValue("？？？");
	await tap("‹ 章一覧");
	await p.getByText("旅立ち").click();
	await paste("「出発」\n旅路");
	await cards.first().locator(".link").click();
	await face("通常");
	await expect(p.getByLabel("表示名")).toHaveValue("？？？");
	await cards.last().locator(".link").click();
	await fill("本文", `旅路${F2}`);
	await tap("装飾");
	await tap("路");
	await tap("旅");
	await tap("傍点");
	await expect(p.getByLabel("本文")).toHaveValue(`《《旅路》》${F2}`);
	await cards.first().locator(".link").click();
	await p.locator("summary").click();
	await tap("下へ移動");
	await tap("削除");
	await tap("元に戻す");
	await expect(p.getByLabel("表示名")).toHaveValue("？？？");
	await tap("元に戻す");
	await tap("‹ 章一覧");
	await p.getByText("出会い").click();
	await cards.nth(1).locator(".link").click();
	await tap("読者画面");
	await expect(p.locator(".paper .name")).toHaveText("？？？");
	await expect
		.poll(() =>
			p
				.locator(".paper canvas")
				.evaluate((e) => (e as HTMLCanvasElement).width),
		)
		.toBe(144);
	for (let i = 0; i < 4; i++) await tap("次へ");
	await expect(p.locator("rt")).toHaveText(["つきかげ", "かんじ"]);
	await expect(p.locator(".dots")).toHaveText(["旅路", "大事な言葉"]);
	await tap("スクロール表示");
	await p.locator(".paper button").first().click();
	await expect(p.locator(".paper")).toHaveText("扉が開いた。");
	await tap("‹ 編集に戻る");
	await expect(p.getByLabel("本文")).toHaveValue("  「おはよう」");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("表示名")).toHaveValue("？？？");
	await expect(cards).toHaveCount(4);
	await expect
		.poll(() =>
			p
				.locator(".selected canvas")
				.evaluate((e) => (e as HTMLCanvasElement).width),
		)
		.toBe(144);
	await tap("‹ 章一覧");
	await p.getByText("旅立ち").click();
	await cards.last().locator(".link").click();
	await expect(p.getByLabel("本文")).toHaveValue(`《《旅路》》${F2}`);
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await create("雨の駅");
	await tap("人物・顔グラ管理");
	await tap("人物");
	await expect(p.getByText("人物がありません")).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await expect(p.getByText("画像がありません")).toBeVisible();
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
	).toBe(true);
});
async function fault(p: Page, on: boolean) {
	await p.evaluate((active) => {
		const proto = IDBObjectStore.prototype;
		if (active) {
			const put = proto.put;
			proto.put = function (...args) {
				if (this.name === "works") {
					this.transaction.abort();
					throw new DOMException("テスト容量不足", "QuotaExceededError");
				}
				return put.apply(this, args);
			};
			Object.assign(window, {
				restore: () => {
					proto.put = put;
				},
			});
		} else (window as unknown as Window & { restore: () => void }).restore();
	}, on);
}
test("AT-E02 保存障害、再試行、取消、履歴", async ({ page: p }) => {
	const { tap, fill, create, paste, people, face } = ui(p);
	await create();
	await people();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「朝」");
	await p.locator("article .link").click();
	await tap("会話");
	await face("通常");
	await fault(p, true);
	await fill("本文", "「夜」");
	await tap("‹ 章一覧");
	await expect(p.getByRole("alert")).toContainText("保存失敗");
	await expect(p.getByLabel("本文")).toHaveValue("「夜」");
	await fault(p, false);
	await tap("再試行");
	await tap("顔グラ変更");
	await tap("笑顔");
	await tap("キャンセル");
	await expect(p.locator(".selected .portrait")).toHaveAttribute(
		"title",
		"通常",
	);
	await p.locator("summary").click();
	await tap("削除");
	await expect(p.locator("article")).toHaveCount(0);
	await expect(p.getByLabel("原稿", { exact: true })).toBeVisible();
	await fault(p, true);
	await tap("元に戻す");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(p.locator("article")).toHaveCount(0);
	await fault(p, false);
	await tap("再試行");
	await tap("読者画面");
	await expect(p.locator(".text")).toHaveText("「夜」");
	await expect(p.locator(".portrait")).toHaveAttribute("title", "通常");
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文")).toHaveValue("「夜」");
	await expect(p.locator(".portrait")).toHaveAttribute("title", "通常");
});
test("AT-B/U/S 分割、挿入、失敗の巻き戻し、連続履歴", async ({ page: p }) => {
	const { tap, btn, fill, create } = ui(p);
	for (const title of ["", "　 "]) {
		await p.getByPlaceholder("作品タイトル").fill(title);
		await tap("＋ 作品を作成");
		await expect(p.getByRole("alert")).toContainText("作品タイトル");
		await tap("再試行");
	}
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("読者画面");
	await expect(p.getByText("まだ本文がありません")).toBeVisible();
	await tap("‹ 編集に戻る");
	await tap("空ブロック追加");
	await fill("本文", F1);
	await expect(p.getByRole("status")).toHaveText("保存済み");
	const cards = p.locator("article"),
		area = p.getByLabel("本文");
	await fault(p, true);
	await tap("改行分割");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(cards).toHaveCount(1);
	await expect(area).toHaveValue(F1);
	await fault(p, false);
	await tap("再試行");
	await expect(cards).toHaveCount(4);
	await tap("元に戻す");
	await expect(area).toHaveValue(F1);
	await tap("やり直す");
	await expect(cards).toHaveCount(4);
	await fill("本文", "前半後半");
	await area.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(2, 2));
	await tap("位置分割");
	await expect(area).toHaveValue("前半");
	await expect(cards.nth(1)).toContainText("後半");
	await cards.nth(1).locator(".link").click();
	await p.locator("summary").click();
	await tap("上のブロックと結合");
	await expect(area).toHaveValue("前半\n後半");
	if (!(await btn("下に原稿を挿入").isVisible()))
		await p.locator("summary").click();
	await tap("下に原稿を挿入");
	const raw = "ひとつめ\n\n ふたつめ  \n";
	await fill("原稿", raw);
	await tap("ブロック化");
	await expect(cards).toHaveCount(5);
	await expect(cards.nth(1)).toContainText("ひとつめ");
	await cards.nth(1).locator(".link").click();
	await expect(area).toHaveValue(raw);
	await tap("会話");
	await tap("元に戻す");
	await tap("地の文");
	await expect(btn("やり直す")).toBeDisabled();
	await fill("本文", "最新");
	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await expect(cards.nth(1)).toContainText("最新");
});
test("AT-T/R/S 長文、装飾変更、入力保全と通信", async ({ page: p }) => {
	const { tap, btn, create, fill } = ui(p);
	const requests: string[] = [];
	p.on("request", (r) => {
		if (r.url().startsWith("http")) requests.push(r.url());
	});
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("空ブロック追加");
	await fill("本文", "月影が揺れる");
	await tap("装飾");
	await tap("月");
	await tap("影");
	await fill("読み", "つきかげ");
	await tap("ルビ");
	await tap("装飾");
	await tap("月影");
	await fill("読み", "げつえい");
	await tap("読み変更");
	await expect(p.getByLabel("本文")).toHaveValue("｜月影《げつえい》が揺れる");
	await tap("装飾");
	await tap("月影");
	await tap("装飾削除");
	await expect(p.getByLabel("本文")).toHaveValue("月影が揺れる");
	await tap("元に戻す");
	await tap("やり直す");
	const text = `<img src="/never"><script>0</script>\n${"🌸 か\u3099 \n".repeat(350)}`;
	await fill("本文", text);
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await tap("編集を閉じる");
	await tap("空ブロック追加");
	await fill("本文", "終");
	await tap("読者画面");
	await tap("前へ");
	await expect(p.locator(".paper .text")).toHaveJSProperty("textContent", text);
	await expect(p.getByText("↓ 下に続きます")).toBeVisible();
	await expect(btn("前へ")).toBeDisabled();
	await p.locator(".paper").click();
	await p.locator(".paper").evaluate((e) => {
		e.scrollTop = e.scrollHeight / 2;
	});
	await tap("次へ");
	await expect(btn("次へ")).toBeDisabled();
	await expect(p.locator(".paper")).toHaveText("終");
	expect(requests).toEqual([]);
});
test("AT-C01〜04/B29 コピー、連続貼付、解除、章移動", async ({ page: p }) => {
	test.setTimeout(60000);
	const { tap, btn, fill, create, paste, people, face } = ui(p);
	await create();
	await people();
	await fill("章タイトル", "次章");
	await tap("章を作成");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste(`「朝」\n「昼」\n「夕」\n${"地の文\n".repeat(15)}`);
	const cards = p.locator("article");
	await cards.first().locator(".link").click();
	await face("通常");
	await expect(
		p.locator(".face-settings").getByText("顔グラをコピー"),
	).toBeVisible();
	const selected = btn("会話");
	await expect(cards.first()).toHaveCSS(
		"background-color",
		"rgb(237, 249, 240)",
	);
	await expect(selected).toHaveAttribute("aria-pressed", "true");
	const selectedColor = await selected.evaluate(
		(e) => getComputedStyle(e).backgroundColor,
	);
	for (const name of [
		"元に戻す",
		"やり直す",
		"読者画面",
		"編集を閉じる",
		"末尾へ",
	]) {
		await expect(btn(name)).not.toHaveCSS("background-color", selectedColor);
	}
	await fill("表示名", "夜空");
	await expect(btn("貼り付け")).toHaveCount(0);
	await tap("顔グラをコピー");
	await expect(p.locator(".clipboard")).toContainText("美咲 · 通常");
	await expect(btn("貼り付け")).toHaveCount(3);
	await expect(p.locator(".face-settings").getByText("貼り付け")).toBeVisible();
	for (const i of [1, 2]) {
		await cards.nth(i).getByText("貼り付け").click();
		await expect(cards.nth(i).locator(".name")).toHaveText("夜空");
	}
	await cards.nth(1).locator(".link").click();
	await fill("表示名", "独自");
	await cards.nth(1).getByText("貼り付け").click();
	await expect(p.getByLabel("表示名")).toHaveValue("独自");
	await tap("末尾へ");
	await expect.poll(() => p.evaluate(() => scrollY)).toBeGreaterThan(300);
	await tap("先頭へ");
	await expect.poll(() => p.evaluate(() => scrollY)).toBe(0);
	await expect(p.getByLabel("表示名")).toHaveValue("独自");
	await tap("‹ 章一覧");
	await p.getByText("次章").click();
	await tap("空ブロック追加");
	await tap("会話");
	await tap("貼り付け");
	await expect(p.getByLabel("表示名")).toHaveValue("夜空");
	await tap("コピー解除");
	await expect(btn("貼り付け")).toHaveCount(0);
	await tap("顔グラをコピー");
	await p.reload();
	await tap("続きから編集");
	await expect(btn("貼り付け")).toHaveCount(0);
	await tap("顔グラをコピー");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await create("雨の駅");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("空ブロック追加");
	await tap("会話");
	await expect(btn("貼り付け")).toHaveCount(0);
});
test("AT-F/A/N/S 画像とカテゴリ、検索、解除、名前の独立", async ({
	page: p,
}) => {
	test.setTimeout(60000);
	const { tap, btn, fill, create, paste, image, face } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "  ");
	await tap("人物を登録");
	await expect(p.getByRole("alert")).toContainText("人物名（管理用）");
	await tap("閉じる");
	p.once("dialog", (d) => d.accept());
	await tap("キャンセル");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.locator("input[type=file]").evaluate((el) => {
		const x = new DataTransfer();
		x.items.add(new File(["broken"], "IMG-D.png", { type: "image/png" }));
		(el as HTMLInputElement).files = x.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await tap("画像を登録");
	await expect(p.getByRole("alert")).toContainText("登録成功 0件・失敗 1件");
	await expect(p.getByRole("alert")).toContainText("IMG-D.png");
	await expect(p.getByRole("alert")).toContainText("画像を読み込めません");
	await tap("閉じる");
	await image();
	await expect(p.getByLabel("人物を選択")).toBeDisabled();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("表情カテゴリ名").fill("感情");
	await tap("カテゴリ追加");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "美咲");
	await fill("別名（任意・1行に1つ）", "謎の少女");
	await tap("人物を登録");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p
		.getByLabel("表情カテゴリ", { exact: true })
		.selectOption({ label: "感情" });
	await p.getByPlaceholder("表情名").fill(" 通常 ");
	await fault(p, true);
	await tap("表情を登録");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(p.getByPlaceholder("表情名")).toHaveValue(" 通常 ");
	await fault(p, false);
	await tap("再試行");
	await expect(p.locator(".grid").getByText("通常")).toBeVisible();
	await tap("別表情を追加");
	await p.getByPlaceholder("表情名").fill("通常 ");
	await tap("表情を登録");
	await expect(p.getByRole("alert")).toContainText("同名");
	await tap("閉じる");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "拓也");
	await tap("人物を登録");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await expect(p.getByPlaceholder("表情名")).toHaveValue("");
	await p.getByPlaceholder("表情名").fill("通常");
	await tap("表情を登録");
	await expect(p.locator(".grid").getByText("通常")).toBeVisible();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await fill("人物検索", "不在");
	await expect(p.getByText("該当なし")).toBeVisible();
	p.once("dialog", (d) => d.accept());
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「一」\n「二」\n地の文");
	const cards = p.locator("article");
	await cards.first().locator(".link").click();
	await tap("＋ 顔グラ未設定");
	await fill("人物検索", "美");
	await tap("美咲");
	await p.getByLabel("表情絞り込み").selectOption({ label: "未分類" });
	await expect(p.getByText("該当なし")).toBeVisible();
	await p.getByLabel("表情絞り込み").selectOption({ label: "感情" });
	await fill("表情検索", "通");
	await tap("通常");
	await expect(p.locator(".sheet .name")).toHaveText("美咲");
	await tap("閉じる");
	await expect(btn("顔グラ変更")).toHaveCount(0);
	await face("通常");
	await tap("謎の少女");
	await expect(p.getByLabel("表示名")).toHaveValue("謎の少女");
	await tap("地の文");
	await expect(btn("顔グラ変更")).toHaveCount(0);
	await tap("元に戻す");
	await tap("顔グラ変更");
	await tap("設定解除");
	await expect(btn("＋ 顔グラ未設定")).toBeVisible();
	await tap("元に戻す");
	await cards.nth(1).locator(".link").click();
	await face("通常");
	await cards.first().locator(".link").click();
	await fill("表示名", "新しい名前");
	await tap("‹ 章一覧");
	await tap("作品設定");
	await p.getByLabel("読者に名前を表示").click();
	await expect(p.getByLabel("読者に名前を表示")).not.toBeChecked();
	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await expect(cards.locator(".name")).toHaveCount(0);
	await cards.nth(1).locator(".link").click();
	await expect(p.getByLabel("表示名")).toHaveValue("謎の少女");
	await tap("顔グラ変更");
	await expect(p.locator(".sheet .name")).toHaveCount(0);
	await tap("キャンセル");
	await tap("読者画面");
	await expect(p.locator(".name")).toHaveCount(0);
	await tap("スクロール表示");
	await expect(p.locator(".name")).toHaveCount(0);
	await expect(p.locator(".portrait")).toHaveCount(2);
});
test("AT-S12 初期化失敗を空一覧にしない", async ({ page: p }) => {
	await p.addInitScript(() => {
		IDBFactory.prototype.open = () => {
			throw Error("テスト用の初期化エラー");
		};
	});
	await p.reload();
	await expect(p.getByRole("alert")).toContainText("失敗");
	await expect(
		p.getByText("まだ作品がありません。", { exact: false }),
	).toHaveCount(0);
});
test("AT-W08/S01/U04/U07/U10 同名・複数章・保存復帰", async ({ page: p }) => {
	const { tap, btn, create, fill } = ui(p);
	await create();
	await fill("章タイトル", "二章");
	await tap("章を作成");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("空ブロック追加");
	await fill("本文", "会話");
	await tap("元に戻す");
	await expect(p.getByLabel("本文")).toHaveValue("");
	await tap("やり直す");
	await tap("‹ 章一覧");
	await p.getByText("二章").click();
	await tap("元に戻す");
	await expect(p.getByLabel("本文")).toHaveValue("");
	await fill("本文", "  最新\n\n  ");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文")).toHaveValue("  最新\n\n  ");
	await expect(btn("元に戻す")).toBeDisabled();
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await create();
	await expect(p.getByText("二章")).toHaveCount(0);
	await tap("‹ 作品棚");
	await expect(p.locator("article")).toHaveCount(2);
});
test("AT-B/T 文字境界、重複、選択、種別、結合の確認", async ({ page: p }) => {
	const { tap, fill, create, btn } = ui(p);
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await tap("空ブロック追加");
	await fill("本文", "雨が降る\n🌙か\u3099");
	const cards = p.locator("article"),
		area = p.getByLabel("本文");
	await tap("装飾");
	await tap("雨");
	await tap("雨");
	await tap("ルビ");
	await expect(p.getByRole("alert")).toContainText("読み");
	await tap("キャンセル");
	await expect(area).toHaveValue("雨が降る\n🌙か\u3099");
	await tap("装飾");
	await tap("雨");
	await tap("雨");
	await fill("読み", "あめ");
	await tap("ルビ");
	await tap("装飾");
	await tap("が");
	await tap("🌙");
	await expect(p.getByRole("alert")).toContainText("またげません");
	await tap("キャンセル");
	await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 1));
	await tap("位置分割");
	await expect(p.getByRole("alert")).toContainText("装飾");
	await tap("閉じる");
	await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 8));
	await tap("位置分割");
	await expect(p.getByRole("alert")).toContainText("範囲選択");
	await tap("閉じる");
	await tap("会話");
	await tap("未設定");
	await tap("改行分割");
	await expect(cards.locator("small")).toHaveText(["1 未設定", "2 未設定"]);
	await cards.first().locator(".link").click();
	await p.locator("summary").click();
	await expect(btn("上のブロックと結合")).toHaveCount(0);
	await expect(btn("上へ移動")).toBeDisabled();
	await cards.last().locator(".link").click();
	await tap("地の文");
	await p.locator("summary").click();
	await expect(btn("下へ移動")).toBeDisabled();
	await expect(p.locator(".block-actions button")).toHaveText([
		"ここから新しい章にする",
		"下に原稿を挿入",
		"下に空ブロックを追加",
		"上へ移動",
		"下へ移動",
		"上のブロックと結合",
		"削除",
	]);
	const [up, down] = await p
		.locator(".block-moves button")
		.evaluateAll((nodes) =>
			nodes.map((n) => n.getBoundingClientRect().toJSON()),
		);
	expect(up.y).toBe(down.y);
	expect(up.right).toBeLessThan(down.left);
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
	).toBe(true);
	const dialog = p.waitForEvent("dialog");
	p.once("dialog", (d) => d.dismiss());
	await tap("上のブロックと結合");
	expect((await dialog).message()).toBe(
		"上のブロックの種別・顔グラ・表示名を残して結合しますか？",
	);
	await expect(cards).toHaveCount(2);
	p.once("dialog", (d) => d.accept());
	await tap("上のブロックと結合");
	await expect(cards).toHaveCount(1);
	await expect(area).toHaveValue("｜雨《あめ》が降る\n🌙か\u3099");
	await tap("元に戻す");
	await expect(cards).toHaveCount(2);
	await tap("やり直す");
	await expect(cards).toHaveCount(1);
	await p.locator("summary").click();
	await tap("削除");
	await expect(cards).toHaveCount(0);
	await tap("元に戻す");
	await expect(area).toHaveValue("｜雨《あめ》が降る\n🌙か\u3099");
});
test("AT-R03/R07/S14 空章を越える、再読み込み、表示の独立", async ({
	page: p,
}) => {
	const { tap, fill, create, paste, btn } = ui(p);
	await create();
	for (const title of ["空章", "終章"]) {
		await fill("章タイトル", title);
		await tap("章を作成");
		await expect(p.getByText(title)).toBeVisible();
	}
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「会話」\n地の文");
	await tap("‹ 章一覧");
	await p.getByText("終章").click();
	await tap("空ブロック追加");
	await fill("本文", "未分類");
	await tap("読者画面");
	await expect(p.locator(".paper")).toHaveText("未分類");
	await expect(btn("次へ")).toBeDisabled();
	await tap("前へ");
	await expect(p.locator(".paper")).toHaveText("地の文");
	await tap("前へ");
	await expect(p.locator(".paper")).toHaveText("「会話」");
	await expect(p.locator("canvas")).toHaveCount(0);
	await tap("次へ");
	await tap("次へ");
	await expect(p.locator(".paper")).toHaveText("未分類");
	await tap("‹ 編集に戻る");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await create("雨の駅");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("雨の本文");
	await expect(p.locator("article .text")).toHaveText("雨の本文");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await p.reload();
	await p
		.locator("article")
		.filter({ hasText: "雨の駅" })
		.getByText("続きから編集")
		.click();
	await expect(p.getByLabel("本文")).toHaveValue("雨の本文");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p
		.locator("article")
		.filter({ hasText: "星降る庭" })
		.getByText("続きから編集")
		.click();
	await expect(p.getByLabel("本文")).toHaveValue("未分類");
});
test("AT-F02〜05/F12/F14/R12/S16 画像寸法・分割・遅延読込・通信", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { tap, create, fill, image, face, paste, selectImage } = ui(p);
	const requests: string[] = [];
	p.on("request", (r) => {
		if (r.url().startsWith("http") && !r.url().startsWith(url))
			requests.push(r.url());
	});
	await create();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.locator("input[type=file]").dispatchEvent("cancel");
	await tap("‹ 元画像");
	await expect(p.getByText("画像がありません")).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "美咲");
	await tap("人物を登録");
	async function expression(name: string) {
		await p.getByPlaceholder("表情名").fill(name);
		await tap("表情を登録");
		await expect(
			p.locator(".grid").getByText(name, { exact: true }),
		).toBeVisible();
	}
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	const grid = p.locator(".grid");
	for (let i = 0; i < 8; i++) {
		await grid.locator("button").nth(i).tap();
		await expect(
			p.getByText(`${(i % 4) + 1}列目・${Math.floor(i / 4) + 1}行目`, {
				exact: true,
			}),
		).toBeVisible();
		await expect(grid.locator("button").nth(i)).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	}
	await expression("右下");
	await tap("‹ 元画像");
	await tap("＋ 画像を追加");
	await tap("1 × 1");
	await image(151, 149);
	await expression("単独");
	await tap("‹ 元画像");
	await tap("＋ 画像を追加");
	await tap("その他");
	await fill("列", "3");
	await fill("行", "2");
	await image(101, 53);
	await p.locator(".grid button").nth(5).tap();

	await expression("端数");
	await tap("‹ 元画像");
	await tap("＋ 画像を追加");
	for (const invalid of ["0", "-1", "1.5", "102"]) {
		await selectImage(101, 53);
		await fill("列", invalid);
		await tap("画像を登録");
		await expect(p.getByRole("alert")).toContainText("正の整数");
		await tap("閉じる");
	}
	await tap("‹ 元画像");
	await expect(p.locator(".image-row")).toHaveCount(3);
	await tap("‹ 管理メニュー");

	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste(
		["「朝」", "「昼」", "「夕」", ...Array(100).fill("本文")].join("\n"),
	);
	const cards = p.locator("article");
	await expect(cards).toHaveCount(103);
	for (const [i, name] of ["右下", "単独", "端数"].entries()) {
		await cards.nth(i).locator(".link").click();
		await face(name);
	}
	await tap("読者画面");
	await expect
		.poll(() =>
			p
				.locator(".paper canvas")
				.evaluate((e: HTMLCanvasElement) => [e.width, e.height]),
		)
		.toEqual([34, 27]);
	await tap("前へ");
	await expect
		.poll(() =>
			p
				.locator(".paper canvas")
				.evaluate((e: HTMLCanvasElement) => [e.width, e.height]),
		)
		.toEqual([151, 149]);
	await tap("前へ");
	await expect
		.poll(() =>
			p.locator(".paper canvas").evaluate((e: HTMLCanvasElement) => e.width),
		)
		.toBe(144);
	const now = Date.now();
	await tap("スクロール表示");
	await expect(p.locator(".paper button")).toHaveCount(103);
	console.log("103ブロックのスクロール表示まで（ms）", Date.now() - now);
	expect(requests).toEqual([]);
});
test("AT-A06/B07/B28/S05/T14/T15 未登録・空追加とスクロール、絵文字", async ({
	page: p,
}) => {
	const { tap, btn, paste, fill, create } = ui(p);
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste(`${"地の文\n".repeat(16)}「声」`);
	const cards = p.locator("article");
	await expect(cards).toHaveCount(17);
	await cards.last().locator(".link").click();
	await tap("＋ 顔グラ未設定");
	await expect(btn("完了")).toBeDisabled();
	await expect(p.getByText("人物がありません")).toBeVisible();
	await tap("キャンセル");
	await p.locator("summary").click();
	await p.locator("details").getByText("下に空ブロックを追加").click();
	const area = p.getByLabel("本文");
	await expect(area).toBeFocused();
	await expect(area).toHaveValue("");
	const raw = "🌙か\u3099夜";
	await fill("本文", raw);
	await p.evaluate(() => window.scrollTo(0, 0));
	await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(area).toHaveValue(raw);
	await tap("装飾");
	await tap("🌙");
	await tap("か\u3099");
	await tap("傍点");
	await expect(area).toHaveValue("《《🌙か\u3099》》夜");
	await tap("元に戻す");
	await expect(area).toHaveValue(raw);
	await tap("やり直す");
	await expect(area).toHaveValue("《《🌙か\u3099》》夜");
	await p.reload();
	await tap("続きから編集");
	await expect(area).toHaveValue("《《🌙か\u3099》》夜");
	await tap("読者画面");
	await expect(p.locator(".dots")).toHaveText("🌙か\u3099");
});
test("AT-S14/S17/W11 二作品の本文・画像・設定、閲覧時の更新日時", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { tap, create, image, paste, fill } = ui(p);
	async function snapshot() {
		return p.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const r = indexedDB.open("tsuzuriniwa");
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			try {
				const tx = db.transaction(["works", "assets", "blocks"]);
				const read = (name: string) =>
					new Promise<Record<string, unknown>[]>((resolve, reject) => {
						const r = tx.objectStore(name).getAll();
						r.onsuccess = () => resolve(r.result);
						r.onerror = () => reject(r.error);
					});
				const [works, assets, blocks] = await Promise.all(
					["works", "assets", "blocks"].map(read),
				);
				return works
					.map((w) => ({
						title: w.title,
						updated: w.updated,
						show: w.show,
						images: assets
							.filter((a) => a.workId === w.id)
							.map((a) => (a.bytes as ArrayBuffer).byteLength),
						text: blocks.filter((b) => b.workId === w.id).map((b) => b.rawText),
					}))
					.sort((a, b) => String(a.title).localeCompare(String(b.title)));
			} finally {
				db.close();
			}
		});
	}
	for (const [i, title] of ["A", "B"].entries()) {
		await create(title);
		if (i) {
			await tap("作品設定");
			await p.getByLabel("読者に名前を表示").click();
			await expect(p.getByLabel("読者に名前を表示")).not.toBeChecked();
			await tap("‹ 章一覧");
		}
		await tap("人物・顔グラ管理");
		await tap("元画像");
		await tap("＋ 画像を追加");
		await image(i ? 101 : 576, i ? 53 : 288);
		await tap("‹ 元画像");
		await tap("‹ 管理メニュー");
		await tap("‹ 章一覧");
		await p.getByRole("button", { name: /無題の章/ }).click();
		const before = (await snapshot())[i].updated;
		await paste(title);
		await p.locator("article .link").click();
		await tap("会話");
		await fill("本文", `${title}本文`);
		await expect(p.getByRole("status")).toHaveText("保存済み");
		const saved = await snapshot();
		expect(saved[i].updated).toBeGreaterThan(Number(before));
		await tap("＋ 顔グラ未設定");
		await tap("キャンセル");
		await tap("読者画面");
		await tap("スクロール表示");
		await tap("‹ 編集に戻る");
		expect(await snapshot()).toEqual(saved);
		await tap("‹ 章一覧");
		await tap("‹ 作品棚");
	}
	const saved = await snapshot();
	expect(saved[0].images[0]).not.toBe(saved[1].images[0]);
	await p.reload();
	await expect(p.locator("article")).toHaveCount(2);
	expect(await snapshot()).toEqual(saved);
	for (const [i, title] of ["A", "B"].entries()) {
		await p
			.locator("article")
			.filter({ has: p.getByRole("button", { name: title, exact: true }) })
			.getByText("続きから編集")
			.click();
		await expect(p.getByLabel("本文")).toHaveValue(`${title}本文`);
		await tap("‹ 章一覧");
		await tap("作品設定");
		await expect(p.getByLabel("読者に名前を表示")).toBeChecked({
			checked: i === 0,
		});
		await tap("‹ 章一覧");
		await tap("‹ 作品棚");
	}
});
test("AT-A03/N04/N07/C03 別の人物へ貼付、空の表示名、表情だけの変更", async ({
	page: p,
}) => {
	const { tap, create, fill, paste, people, face } = ui(p);
	await create();
	await people();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "拓也");
	await tap("人物を登録");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByPlaceholder("表情名").fill("旅人");
	await tap("表情を登録");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「一」\n「二」\n「三」");
	const cards = p.locator("article");
	await cards.nth(2).locator(".link").click();
	await face("通常");
	await fill("表示名", "コピー元");
	await tap("顔グラをコピー");
	await cards.first().locator(".link").click();
	await face("笑顔");
	await expect(p.getByLabel("表示名")).toHaveValue("美咲");
	await fill("表示名", "");
	await cards.nth(1).locator(".link").click();
	await tap("＋ 顔グラ未設定");
	await tap("拓也");
	await tap("旅人");
	await tap("完了");
	await expect(p.getByLabel("表示名")).toHaveValue("拓也");
	await cards.nth(1).getByText("貼り付け").click();
	await expect(p.getByLabel("表示名")).toHaveValue("");
	await fill("表示名", "少女");
	await tap("顔グラ変更");
	await tap("笑顔");
	await expect(p.locator(".sheet .story .portrait")).toHaveAttribute(
		"title",
		"笑顔",
	);
	await expect(p.locator(".selected .portrait")).toHaveAttribute(
		"title",
		"通常",
	);
	await tap("完了");
	await expect(p.getByLabel("表示名")).toHaveValue("少女");
	await expect(cards.nth(2).locator(".name")).toHaveText("コピー元");
});

test("AT-W02/W05/W06/B01 空章の自動分割・原稿保持・一括履歴・既存章の追記", async ({
	page: p,
}) => {
	const { tap, fill, btn } = ui(p);
	await p.getByPlaceholder("作品タイトル").fill("初稿");
	await tap("＋ 作品を作成");
	const raw = p.getByLabel("原稿", { exact: true }),
		cards = p.locator("article");
	await expect(p.locator("nav b")).toHaveText("無題の章");
	await expect(raw).toBeVisible();
	await expect(btn("＋ 原稿を貼り付け")).toHaveCount(0);
	await raw.fill("  \n　");
	await expect(btn("ブロック化")).toBeDisabled();
	await raw.fill("｜空\n色《そらいろ》");
	await tap("ブロック化");
	await expect(p.getByRole("alert")).toContainText("装飾");
	await expect(raw).toHaveValue("｜空\n色《そらいろ》");
	await tap("閉じる");
	const manuscript = `${F1}\n　 \n 終  \n`;
	await raw.fill(manuscript);
	await fault(p, true);
	await tap("ブロック化");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(cards).toHaveCount(0);
	await expect(raw).toHaveValue(manuscript);
	await fault(p, false);
	await tap("再試行");
	await expect(cards).toHaveCount(5);
	await expect(cards.nth(1).locator(".text")).toHaveJSProperty(
		"textContent",
		"  「おはよう」",
	);
	await expect(cards.last().locator(".text")).toHaveJSProperty(
		"textContent",
		" 終  ",
	);
	await tap("元に戻す");
	await expect(cards).toHaveCount(0);
	await expect(raw).toHaveValue(manuscript);
	await tap("やり直す");
	await expect(cards).toHaveCount(5);
	await tap("＋ 原稿を貼り付け");
	await raw.fill(F1);
	await tap("ブロック化");
	await expect(cards).toHaveCount(6);
	await expect(cards.last().locator("small")).toContainText("未設定");
	await cards.last().locator(".link").click();
	await expect(p.getByLabel("本文")).toHaveValue(F1);
	await tap("改行分割");
	await expect(cards).toHaveCount(9);
	await tap("‹ 章一覧");
	await fill("章タイトル", "空の章");
	await tap("章を作成");
	const chapter = p.locator(".chapter-card").last();
	await expect(chapter).toContainText("空の章");
	await chapter.locator("summary").tap();
	await chapter.getByText("改名").click();
	await expect(p.getByLabel("章タイトル")).toHaveValue("空の章");
	await tap("取消");
	await chapter.locator(".link").tap({ position: { x: 6, y: 7 } });
	await expect(raw).toBeVisible();
	await tap("空ブロック追加");
	await tap("編集を閉じる");
	await tap("＋ 原稿を貼り付け");
	await raw.fill(F1);
	await tap("ブロック化");
	await expect(cards).toHaveCount(2);
	await expect(cards.last().locator(".text")).toHaveJSProperty(
		"textContent",
		F1,
	);
});

test("AT-R09 長い章の末尾から読者画面を開いても戻るボタンが画面内に残る", async ({
	page: p,
}) => {
	const { tap, paste, btn } = ui(p);
	await p.getByPlaceholder("作品タイトル").fill("長い章");
	await tap("＋ 作品を作成");
	await paste(Array.from({ length: 40 }, (_, i) => `行${i}`).join("\n"));
	await expect(p.locator("article")).toHaveCount(40);
	const back = btn("‹ 編集に戻る");
	for (const scroll of [false, true]) {
		await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await btn("読者画面").tap();
		await expect(back).toBeInViewport({ ratio: 1 });
		if (scroll) {
			await btn("スクロール表示").tap();
			await p.locator(".paper").evaluate((el) => {
				el.scrollTop = el.scrollHeight;
			});
			await expect(back).toBeInViewport({ ratio: 1 });
		}
		await back.tap();
		await expect(btn("読者画面")).toBeVisible();
		await expect(p.locator("article")).toHaveCount(40);
	}
});

test("AT-FP01〜04 画像2枚で16表情、再利用、配置変更、衝突と失敗", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { create, tap, fill, image, btn } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("表情カテゴリ名").fill("感情");
	await tap("カテゴリ追加");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "葵");
	await tap("人物を登録");
	const list = p.locator(".face-list .portrait");

	const names = ["通常", "笑顔", "怒り", "涙", "照れ", "驚き", "困る", "眠い"];
	async function setCell(i: number, value: string) {
		await p.locator(".grid button").nth(i).tap();

		await p.getByPlaceholder("表情名").fill(value);
	}
	for (const suffix of ["朝", "夜"]) {
		await tap("‹ 管理メニュー");
		await tap("元画像");
		await tap("＋ 画像を追加");
		await image();
		await p.getByText("表情配置プリセット", { exact: true }).click();
		await fill("プリセット名", suffix);
		await p
			.getByLabel("表情カテゴリ", { exact: true })
			.selectOption({ label: "感情" });
		for (const [i, n] of names.entries()) {
			await setCell(i, suffix + n);
			if (i === 1)
				await p.getByLabel("表情カテゴリ", { exact: true }).selectOption("");
		}
		await tap("プリセットを保存");
		await expect(btn(`「${suffix}」を更新`)).toBeVisible();
		await expect(btn("8件を一括登録")).toBeEnabled();
		if (suffix === "朝") {
			await fault(p, true);
			await tap("8件を一括登録");
			await expect(p.getByRole("alert")).toBeVisible();
			await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(0);
			await fault(p, false);
			await tap("再試行");
		} else await tap("8件を一括登録");
		await tap("‹ 元画像");
		await tap("‹ 管理メニュー");
		await tap("表情");
		await expect(list).toHaveCount(suffix === "朝" ? 8 : 16);
	}
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").nth(1).click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await tap("8件を一括登録");
	await expect(p.getByRole("alert")).toContainText("夜通常");
	await tap("閉じる");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(list).toHaveCount(16);
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await expect(list).toHaveCount(16);
	await p.getByLabel("表情絞り込み").selectOption({ label: "感情" });
	await expect(list).toHaveCount(2);
	await p.getByLabel("表情絞り込み").selectOption("*");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(p.getByLabel("プリセットを選択").locator("option")).toHaveCount(
		2,
	);
	await tap("プリセットを読み込む");
	await setCell(0, "新しい朝");
	for (const i of [1, 3, 4, 5, 6, 7]) await setCell(i, "");
	await tap("「朝」を更新");
	await expect(p.locator(".presets")).toContainText("2件を保存しました");
	await tap("2件を一括登録");
	await expect(p.getByRole("alert")).toContainText("朝怒り");
	await tap("閉じる");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(list).toHaveCount(16);
	await expect(
		p.locator(".face-list").getByText("朝通常", { exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "空");
	await tap("人物を登録");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").nth(1).click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await tap("2件を一括登録");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(list).toHaveCount(2);
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await tap("1 × 1");
	await image();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(btn("プリセットを読み込む")).toBeDisabled();
	await expect(p.locator(".presets")).toContainText("一致しません");
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
	).toBe(true);
});

test("AT-FP07 画像で入力・個別登録した配置を再入力せず保存し別画像で修正して確定", async ({
	page: p,
}) => {
	const { create, tap, fill, image, btn } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("表情カテゴリ名").fill("日常");
	await tap("カテゴリ追加");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "葵");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	const category = p.getByLabel("表情カテゴリ", { exact: true }),
		name = p.getByPlaceholder("表情名"),
		list = p.locator(".face-list .portrait");
	const grid = p.locator(".grid");
	async function cell(col: number, row: number) {
		await grid
			.locator("button")
			.nth(row * 4 + col)
			.tap();
	}
	await name.fill("通常");
	await category.selectOption({ label: "日常" });
	await tap("表情を登録");
	await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(1);
	await cell(3, 1);
	await expect(category.locator("option:checked")).toHaveText("日常");
	await category.selectOption("");
	await name.fill("驚き");
	await cell(1, 0);
	await name.fill("笑顔");
	await cell(3, 1);
	await expect(name).toHaveValue("驚き");
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(p.locator(".presets")).toContainText("3件 ／ 8マス");
	await expect(p.locator(".presets input")).toHaveCount(1);
	await fill("プリセット名", "共通");
	await tap("プリセットを保存");
	await expect(btn("プリセットを読み込む")).toBeEnabled();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(list).toHaveCount(1);
	await tap("‹ 管理メニュー");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "青");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(0);
	await expect(name).toHaveValue("通常");
	await expect(category.locator("option:checked")).toHaveText("日常");
	await cell(1, 0);
	await name.fill("微笑み");
	await category.selectOption({ label: "日常" });
	await cell(3, 1);
	await expect(name).toHaveValue("驚き");
	await cell(1, 0);
	await expect(name).toHaveValue("微笑み");
	p.once("dialog", (d) => d.dismiss());
	await tap("プリセットを読み込む");
	await expect(name).toHaveValue("微笑み");
	await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(0);
	await tap("3件を一括登録");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(list).toHaveCount(3);
	await p.getByLabel("表情絞り込み").selectOption({ label: "日常" });
	await expect(list).toHaveCount(2);
	await expect(p.locator(".face-list").getByText("微笑み")).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").nth(1).click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await cell(1, 0);
	await expect(name).toHaveValue("笑顔");
	await expect(category.locator("option:checked")).toHaveText("未分類");
	await expect(p.locator(".cell-label")).toHaveText(["通常", "笑顔", "驚き"]);
});

test("AT-FP08 真顔とニヤリの件数を画像と同期し、更新は明示保存のみ", async ({
	page: p,
}) => {
	const { create, tap, fill, image, btn } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "甲");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	const panel = p.locator(".presets"),
		name = p.getByPlaceholder("表情名");
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await fill("プリセット名", "基本");
	await expect(panel).toContainText("0件 ／ 8マス");
	await expect(btn("プリセットを保存")).toBeDisabled();
	await name.fill("真顔");
	await tap("表情を登録");
	await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(1);
	await p.locator(".grid button").nth(1).tap();
	await name.fill("ニヤリ");
	await expect(p.locator(".cell-label")).toHaveText(["真顔", "ニヤリ"]);
	await expect(panel).toContainText("2件 ／ 8マス");
	await expect(panel.locator("textarea,input[type=number]")).toHaveCount(0);
	await tap("プリセットを保存");
	await expect(btn("「基本」を更新")).toBeEnabled();
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await expect(name).toHaveValue("真顔");
	await p.locator(".grid button").nth(1).tap();
	await expect(name).toHaveValue("ニヤリ");
	await name.fill("笑顔");
	await tap("「基本」を更新");
	await expect(panel).toContainText("2件を保存しました");
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await expect(p.locator(".face-list .portrait")).toHaveCount(1);
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(name).toHaveValue("真顔");
	await tap("プリセットを読み込む");
	await expect(p.locator(".cell-label")).toHaveText(["真顔", "笑顔"]);
	await expect(panel.locator("textarea,input[type=number]")).toHaveCount(0);
});

test("AT-F16/F17 表情編集とカテゴリの分離、参照と配置を維持", async ({
	page: p,
}) => {
	test.setTimeout(120000);
	const { tap, fill, btn, create, people, paste, face } = ui(p);
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	await paste("「一」");
	await p.locator("article .link").click();
	await face("通常");
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await expect(p.locator(".library-menu button")).toHaveText([
		"人物",
		"元画像",
		"表情",
	]);
	await expect(p.locator("input:visible")).toHaveCount(0);
	await tap("人物");
	await expect(p.locator("summary:visible")).toHaveText("人物カテゴリの管理");

	await p.getByLabel("人物絞り込み").selectOption({ label: "主人公" });
	await expect(btn("美咲")).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(p.getByLabel("表情絞り込み").locator("option")).toHaveCount(2);
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("表情カテゴリ名").fill("主人公");
	await tap("カテゴリ追加");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await fill("プリセット名", "共通");
	await tap("プリセットを保存");
	await expect(btn("「共通」を更新")).toBeVisible();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	async function read() {
		return p.evaluate(async () => {
			const r = indexedDB.open("tsuzuriniwa");
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			try {
				const tx = db.transaction(["works", "blocks"]);
				function readAll<T>(table: string) {
					const req = tx.objectStore(table).getAll();
					return new Promise<T[]>((resolve, reject) => {
						req.onsuccess = () => resolve(req.result);
						req.onerror = () => reject(req.error);
					});
				}
				const [[work], blocks] = await Promise.all([
					readAll<import("../src/domain").Work>("works"),
					readAll<import("../src/domain").Block>("blocks"),
				]);
				return {
					faces: work.faces,
					presets: work.presets,
					categories: work.categories,
					blocks,
				};
			} finally {
				db.close();
			}
		});
	}
	const before = await read();
	expect(before.blocks[0].dialogue?.face).toBe(before.faces[0].id);
	expect(before.categories).toHaveLength(2);
	const panel = p.getByRole("region", { name: "登録済み表情の編集" }),
		name = panel.getByRole("textbox"),
		cat = panel.getByRole("combobox");
	await btn("通常を編集").locator("canvas").tap();
	await expect(name).toHaveValue("通常");
	await name.fill("一時");
	await cat.selectOption({ label: "主人公" });
	await tap("キャンセル");
	expect(await read()).toEqual(before);
	await tap("通常を編集");
	await expect(cat).toHaveValue("");
	await name.fill("  ");
	await expect(btn("保存")).toBeDisabled();
	await name.fill(" 笑顔 ");
	await expect(panel.getByRole("alert")).toContainText("同名");
	await expect(btn("保存")).toBeDisabled();
	await name.fill(" 真顔 ");
	await cat.selectOption({ label: "主人公" });
	await fault(p, true);
	await tap("保存");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(name).toHaveValue(" 真顔 ");
	expect(await read()).toEqual(before);
	await fault(p, false);
	await tap("再試行");
	await expect(panel).toHaveCount(0);
	await p.getByLabel("表情絞り込み").selectOption({ label: "主人公" });
	await expect(btn("真顔を編集")).toBeVisible();
	await expect(btn("笑顔を編集")).toHaveCount(0);
	const category = before.categories.find((c) => c.type === "表情")?.id;
	expect(await read()).toEqual({
		...before,
		faces: [{ ...before.faces[0], name: "真顔", category }, before.faces[1]],
	});
	await p.reload();
	await tap("続きから編集");
	await tap("顔グラ変更");
	await expect(btn("真顔")).toHaveAttribute("aria-pressed", "true");
	await expect(btn("笑顔")).toBeVisible();
});

test("AT-UI01 操作・選択・開閉・無効・危険の視覚的な区別", async ({
	page: p,
}) => {
	const { btn, tap, create, fill, paste } = ui(p);
	const action = "rgb(21, 83, 78)",
		white = "rgb(255, 255, 255)",
		neutral = "rgb(241, 243, 245)",
		chosen = "rgb(220, 240, 255)",
		gray = "rgb(226, 229, 232)",
		red = "rgb(163, 33, 50)";
	await expect(btn("＋ 作品を作成")).toHaveCSS("background-color", action);
	await create();
	const chapter = p.locator(".chapter-card .link");
	await expect(chapter).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await p.locator(".chapter-menu summary").click();
	await tap("改名");
	await expect(p.locator(".chapter-card")).toHaveCSS(
		"background-color",
		chosen,
	);
	await tap("取消");
	await tap("人物・顔グラ管理");
	for (const group of ["表情", "人物"]) {
		await tap(group);
		const summary = p.locator(".category-manager:visible summary");

		await expect(summary).toHaveCSS("background-color", "rgb(242, 244, 245)");
		const arrow = () =>
			summary.evaluate((el) => getComputedStyle(el, "::after").transform);
		const closed = await arrow();
		expect(closed).not.toBe("none");
		await summary.tap();
		expect(await arrow()).not.toBe(closed);
		const add = btn("カテゴリ追加");
		await expect(add).toBeDisabled();
		await expect(add).toHaveCSS("background-color", gray);
		await expect(add).toHaveCSS("border-top-style", "dashed");
		await p.locator(".category-manager[open] input").fill("テスト");
		await expect(add).toBeEnabled();
		await expect(add).toHaveCSS("background-color", action);
		await expect(add).toHaveCSS("color", white);
		await expect(add).toHaveCSS("border-top-style", "solid");
		await add.tap();
		await expect(add).toBeDisabled();
		await summary.tap();
		if (group === "表情") await tap("‹ 管理メニュー");
	}
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "楓");
	await tap("人物を登録");
	await expect(btn("楓")).toHaveCSS("background-color", neutral);
	await expect(btn("楓").locator(".book-arrow")).toBeVisible();
	await tap("楓");
	await expect(btn("人物を更新")).toHaveCSS("background-color", action);
	await expect(btn("キャンセル")).toHaveCSS("background-color", white);
	await tap("キャンセル");
	await tap("‹ 管理メニュー");
	await expect(btn("‹ 章一覧")).toHaveCSS("background-color", white);
	await tap("‹ 章一覧");
	await chapter.tap();
	await paste("「朝」");
	await p.locator("article .link").tap();
	await expect(btn("会話")).toHaveCSS("background-color", "rgb(215, 240, 222)");
	await tap("＋ 顔グラ未設定");
	await expect(btn("楓")).toHaveCSS("background-color", chosen);
	await expect(btn("楓")).toHaveCSS("box-shadow", /inset/);
	expect(
		await btn("楓").evaluate((e) => getComputedStyle(e, "::after").content),
	).not.toBe("none");
	await tap("キャンセル");
	await expect(btn("改行分割")).toHaveCSS("background-color", action);
	await p.locator("summary").tap();
	await expect(btn("削除")).toHaveCSS("border-top-color", red);
	await expect(btn("上へ移動")).toHaveCSS("background-color", gray);
	await tap("読者画面");
	await expect(btn("‹ 編集に戻る")).toHaveCSS("background-color", white);
	await expect(btn("次へ")).toHaveCSS("background-color", gray);
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
	).toBe(true);
});
test("AT-BK01 画像と原稿をZIPに保存して同名で復元", async ({ page: p }) => {
	test.setTimeout(100000);
	const { tap, fill, create, people, paste, face } = ui(p);
	await create();
	await people();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await fill("プリセット名", "基本");
	await tap("プリセットを保存");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「朝」");
	await p.locator("article .link").click();
	await face("通常");
	await fill("本文", "「夜」\n　星");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	const requests: string[] = [];
	p.on("request", (r) => {
		if (/^https?:/.test(r.url())) requests.push(r.url());
	});
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await p.getByLabel("バックアップ対象").selectOption({ index: 1 });
	await tap("ZIPを作成");
	await expect(p.getByRole("status")).toContainText("作成しました");
	const [download] = await Promise.all([
		p.waitForEvent("download"),
		tap("ZIPを保存"),
	]);
	await p.getByLabel("復元するZIP").setInputFiles(await download.path());
	await tap("新しい作品として復元");
	await expect(p.getByRole("status")).toContainText("1作品を新しく追加");
	await expect(p.locator("article")).toHaveCount(2);
	expect(requests).toEqual([]);
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
		"「夜」\n　星",
	);
	await expect(p.locator(".portrait").first()).toBeVisible();
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(p.locator(".presets")).toContainText("基本");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(p.getByRole("button", { name: "笑顔を編集" })).toBeVisible();
});

test("AT-UI02 作品カードの縦配置・長い作品名と編集再開のタップ範囲", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { tap, create, paste } = ui(p);
	const title = `夏のある日のこと、私たちが駅で見つけたもの${"LongTitle".repeat(8)}`;
	await create(title);
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("春\n夏");
	await p.locator("article .link").last().click();
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	const card = p.locator(".book"),
		link = card.getByRole("button", { name: title, exact: true }),
		resume = card.getByRole("button", { name: "続きから編集" });
	await expect(card.locator(".capacity")).toBeVisible();
	await expect(link).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await expect(link).toHaveCSS("border-top-width", "0px");
	await expect(card.locator(".capacity")).toHaveCSS(
		"background-color",
		"rgba(0, 0, 0, 0)",
	);
	await expect(resume).toHaveCSS("background-color", "rgb(21, 83, 78)");
	for (const width of [320, 375, 390]) {
		await p.setViewportSize({ width, height: 812 });
		await expect(card.locator(".book-arrow")).toBeVisible();
		const layout = await card.evaluate((el) => {
			const box = (sel: string) =>
				el.querySelector(sel)?.getBoundingClientRect();
			const name = box(".link"),
				meta = box(".book-meta"),
				meter = box(".capacity"),
				button = box(".primary"),
				arrow = box(".book-arrow"),
				text = box("b");
			if (!name || !meta || !meter || !button || !arrow || !text) return false;
			return (
				document.documentElement.scrollWidth <= innerWidth &&
				el.scrollWidth <= el.clientWidth &&
				text.height > 44 &&
				text.right <= arrow.left &&
				arrow.right <= name.right &&
				name.bottom <= meta.top &&
				meta.bottom <= meter.top &&
				meter.bottom <= button.top &&
				button.width === meter.width &&
				name.width === button.width
			);
		});
		expect(layout).toBe(true);
	}
	await card.locator(".book-meta").tap();
	await card.locator(".capacity").tap();
	await link.tap();
	await expect(p.getByText("章一覧", { exact: true })).toBeVisible();
	await tap("‹ 作品棚");
	await resume.tap();
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue("夏");
});

test("AT-UI03 種別色、編集中の枠、選択チェックと読者画面の分離", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { create, tap, btn, paste } = ui(p);
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("夜が明けた。\n「おはよう」");
	await tap("＋ 原稿を貼り付け");
	await paste("追記");
	const cards = p.locator("article[data-kind]");
	const palette = [
		["地の文", "rgb(255, 255, 255)", "rgb(239, 241, 242)"],
		["会話", "rgb(237, 249, 240)", "rgb(215, 240, 222)"],
		["未設定", "rgb(255, 249, 223)", "rgb(255, 239, 179)"],
	];
	await expect(cards).toHaveCount(3);
	for (const [i, [kind, bg, badge]] of palette.entries()) {
		const c = cards.nth(i);
		await expect(c).toHaveAttribute("data-kind", kind);
		await expect(c).toHaveCSS("background-color", bg);
		await expect(c.locator(".kind-heading small")).toHaveCSS(
			"background-color",
			badge,
		);
		await expect(c.getByText("顔グラ未設定", { exact: true })).toHaveCount(
			kind === "会話" ? 1 : 0,
		);
	}
	const c = cards.first();
	await c.locator(".link").tap();
	for (const [kind, bg, badge] of palette) {
		await tap(kind);
		await expect(c).toHaveCSS("background-color", bg);
		await expect(c).toHaveCSS("border-top-color", "rgb(25, 101, 154)");
		await expect(c).toHaveCSS("box-shadow", /inset/);
		await expect(c.locator(".kind-heading small")).toHaveCSS(
			"background-color",
			badge,
		);
		await expect(btn(kind)).toHaveAttribute("aria-pressed", "true");
		await expect(btn(kind)).toHaveCSS("background-color", badge);
		await expect(btn(kind)).toHaveCSS("box-shadow", /inset/);
		expect(
			await c
				.locator(".kind-options button")
				.evaluateAll((nodes) =>
					nodes.map(
						(el) => getComputedStyle(el, "::before").content !== "none",
					),
				),
		).toEqual(["未設定", "地の文", "会話"].map((x) => x === kind));
		await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
			"夜が明けた。",
		);
	}
	await tap("編集を閉じる");
	await expect(c).toHaveCSS("background-color", palette[2][1]);
	await cards.nth(1).locator(".link").tap();
	await tap("読者画面");
	await expect(p.locator(".paper")).toHaveText("「おはよう」");
	await expect(p.locator("[data-kind],.kind-heading")).toHaveCount(0);
});

// Range measures actual rendered lines, including ruby bases but excluding readings.
// A detached copy of the input value is hard-wrapped by the browser for a local
// FormData snapshot only. Never submit the form or change the real control.
async function readingLayout(p: Page, selector: string) {
	const target = p.locator(selector);
	await expect(target).toBeVisible();
	return target.evaluate((root) => {
		const body = root.querySelector<HTMLElement>(".text");
		if (!body) throw Error("本文なし");
		const style = getComputedStyle(body);
		const container = getComputedStyle(root);
		const box = body.getBoundingClientRect();
		const inset =
			parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
		const rect = {
			left: box.left + inset,
			right: box.right - inset,
			width: box.width - 2 * inset,
		};
		const portrait = root.querySelector(".portrait")?.getBoundingClientRect();
		const name = root.querySelector(".name");
		const lines: string[] = [];
		if (body instanceof HTMLTextAreaElement) {
			const card = root.closest("article")?.getBoundingClientRect();
			if (!card) throw Error("編集カードなし");
			const bounds = root.getBoundingClientRect();
			if (name && box.top - name.getBoundingClientRect().bottom < 8)
				throw Error("表示名と入力枠の間隔不足");
			if (
				box.right > bounds.right ||
				box.left < bounds.left ||
				(portrait && box.left - portrait.right < 12) ||
				(portrait?.left ?? box.left) - card.left !== card.right - box.right ||
				root.scrollWidth > root.clientWidth ||
				style.paddingLeft !== style.paddingRight
			)
				throw Error("編集欄の余白または幅が不正");
			const form = document.createElement("form");
			const copy = body.cloneNode() as HTMLTextAreaElement;
			copy.name = "sample";
			copy.value = body.value;
			copy.wrap = "hard";
			form.append(copy);
			body.after(form);
			try {
				if (copy.clientWidth !== body.clientWidth)
					throw Error("入力欄の計測幅が不一致");
				lines.push(...String(new FormData(form).get("sample")).split(/\r?\n/));
			} finally {
				form.remove();
			}
		} else {
			const nodes = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
			const range = new Range();
			let y: number | undefined;
			lines.push("");
			for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
				if (node.parentElement?.closest("rt")) continue;
				const text = node.textContent ?? "";
				for (let i = 0; i < text.length; i++) {
					if (text[i] === "\n") {
						lines.push("");
						y = undefined;
						continue;
					}
					range.setStart(node, i);
					range.setEnd(node, i + 1);
					const top = range.getBoundingClientRect().top;
					if (y !== undefined && top - y > parseFloat(style.lineHeight) / 2)
						lines.push("");
					y = top;
					lines[lines.length - 1] += text[i];
				}
			}
		}
		return {
			lines,
			left: rect.left,
			width: rect.width,
			verticalSpace: [container.paddingTop, container.paddingBottom],
			right:
				(root.closest("main")?.getBoundingClientRect().right ?? 0) - rect.right,
			portrait: portrait?.width,
			gap: portrait && box.left - portrait.right,
			name: name?.textContent,
			nameLeft: name && name.getBoundingClientRect().left + inset,
			font: style.fontFamily,
			size: style.fontSize,
			leading: style.lineHeight,
			spacing: style.letterSpacing,
			lineBreak: style.lineBreak,
			wrap: style.overflowWrap,
			whiteSpace: style.whiteSpace,
		};
	});
}

test("AT-UI04 本文の行頭・実効幅・顔グラ・表示名を顔グラ選択を含む5画面で比較", async ({
	page: p,
}) => {
	test.setTimeout(180000);
	const { create, people, tap, fill, face } = ui(p);
	await create();
	await people();
	const chapter = p.getByRole("button", { name: /無題の章/ });
	await chapter.click();
	const text =
		"明日の空は、きっと晴れるだろう。（彼女はそう言った。）\n\n　" +
		"ABC123456789".repeat(6);
	const cases = [
		{ kind: "未設定", raw: text, hasFace: false, show: true },
		{ kind: "地の文", raw: text, hasFace: false, show: true },
		{ kind: "会話", raw: `「${text}」`, hasFace: false, show: true },
		{ kind: "会話", raw: `「${text}」`, hasFace: true, show: true },
		{ kind: "会話", raw: `「${text}」`, hasFace: true, show: false },
		{
			kind: "会話",
			raw: `「｜月影《つきかげ》と《《満月》》を見ながら、${text}」`,
			hasFace: true,
			show: false,
		},
	];
	await tap("空ブロック追加");
	for (const [i, c] of cases.entries()) {
		if (i === 4) {
			await tap("‹ 章一覧");
			await tap("作品設定");
			await p.getByLabel("読者に名前を表示").click();
			await tap("‹ 章一覧");
			await chapter.click();
			await p.locator("article .link").click();
		}
		if (i < 3) await tap(c.kind);
		if (i === 3) await face("通常");
		await fill("本文", c.raw);
		await expect(p.getByRole("status")).toHaveText("保存済み");
		const widths = [320, 375, 390, 430, 768, 1280];
		const measure = async (selector: string) => {
			const results = [];
			for (const width of widths) {
				await p.setViewportSize({ width, height: 812 });
				const result = await readingLayout(p, selector);
				expect(result.verticalSpace).toEqual(["16px", "16px"]);
				expect(result.right).toBe(20);
				expect(result.size).toBe("19px");
				expect(result.leading).toBe("38px");
				const offset = Math.max(0, (width - 375) / 2);
				expect(result.left).toBe(offset + (c.hasFace ? 100 : 20));
				expect(result.width).toBe(
					Math.min(width, 375) - (c.hasFace ? 120 : 40),
				);
				expect(result.font).toContain("綴り庭明朝");
				if (width > 375) expect(result.lines).toEqual(results[1].lines);
				expect(result.portrait).toBe(c.hasFace ? 68 : undefined);
				expect(result.gap).toBe(c.hasFace ? 12 : undefined);
				expect(result.name).toBe(c.hasFace && c.show ? "美咲" : undefined);
				expect(result.lines.length).toBeGreaterThan(2);
				results.push(result);
			}
			return results;
		};
		const edit = await measure("article.selected .reading");
		let preview: typeof edit | undefined;
		if (c.kind === "会話") {
			await tap(c.hasFace ? "顔グラ変更" : "＋ 顔グラ未設定");
			preview = await measure(".sheet > .reading");
			if (c.hasFace) {
				await tap("笑顔");
				await expect(p.locator(".sheet .reading .portrait")).toHaveAttribute(
					"title",
					"笑顔",
				);
				expect(await measure(".sheet > .reading")).toEqual(preview);
			}
			if (i === 5) {
				await expect(p.locator(".sheet rt")).toHaveText("つきかげ");
				await expect(p.locator(".sheet .dots")).toHaveText("満月");
			}
			await tap("キャンセル");
			if (c.hasFace)
				await expect(
					p.locator("article.selected .reading .portrait"),
				).toHaveAttribute("title", "通常");
		}
		await tap("編集を閉じる");
		const list = await measure("article .link .reading");
		await tap("読者画面");
		const page = await measure(".paper > .reading");
		await tap("スクロール表示");
		const scroll = await measure(".paper button .reading");
		expect(list).toEqual(page);
		expect(scroll).toEqual(page);
		if (preview) expect(preview).toEqual(page);
		if (i === 5) {
			await expect(p.locator(".paper rt")).toHaveText("つきかげ");
			await expect(p.locator(".paper .dots")).toHaveText("満月");
			expect(edit.map((x) => ({ ...x, lines: [] }))).toEqual(
				page.map((x) => ({ ...x, lines: [] })),
			);
		} else expect(edit).toEqual(page);
		await tap("‹ 編集に戻る");
		await p.locator("article .link").click();
		await expect(p.getByLabel("本文", { exact: true })).toHaveValue(c.raw);
	}
});

test("AT-IMG01〜03 複数画像、検索、下書き、登録マス、確認と削除", async ({
	page: p,
}) => {
	test.setTimeout(120000);
	const { create, tap, fill, btn } = ui(p);
	await p.setViewportSize({ width: 375, height: 812 });
	await create();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "美咲");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.getByLabel("画像ファイル").evaluate((el) => {
		const data = new DataTransfer();
		const c = document.createElement("canvas");
		c.width = 16;
		c.height = 8;
		const bytes = Uint8Array.from(atob(c.toDataURL().split(",")[1]), (ch) =>
			ch.charCodeAt(0),
		);
		for (let i = 0; i < 100; i++)
			data.items.add(new File([bytes], `Kei_${i}.PNG`, { type: "image/png" }));
		(el as HTMLInputElement).files = data.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await tap("画像を登録");
	const options = p.locator(".image-row"),
		draft = p.getByPlaceholder("表情名");
	await expect(p.getByText(/100件の画像を登録しました/)).toBeVisible({
		timeout: 45000,
	});
	await tap("元画像一覧へ");
	await expect(
		p.getByRole("heading", { name: "元画像", exact: true }),
	).toBeVisible();
	await expect(p.locator(".grid")).toHaveCount(0);
	await expect(options).toHaveCount(100);
	await expect(p.locator('.image-row[aria-current="true"]')).toHaveCount(0);
	await options.first().click();
	await draft.fill("笑顔");
	await expect(p.locator(".grid canvas").first()).toHaveJSProperty("width", 4);
	const query = p.getByLabel("ファイル名検索");

	const reads = await p.evaluateHandle(() => {
		const stats = { assets: 0, decode: 0 };
		const get = IDBObjectStore.prototype.get;
		IDBObjectStore.prototype.get = function (key) {
			if (this.name === "assets") stats.assets++;
			return get.call(this, key);
		};
		const decode = HTMLImageElement.prototype.decode;
		HTMLImageElement.prototype.decode = function () {
			stats.decode++;
			return decode.call(this);
		};
		return stats;
	});
	await tap("‹ 元画像");
	await expect(options).toHaveCount(100);
	await expect(options.first()).toContainText("Kei_0.PNG4列 × 2行　0/8");
	await expect(options.first().locator("canvas")).toHaveJSProperty("width", 16);
	const initial = await reads.jsonValue();
	expect(initial.assets).toBeLessThan(25);
	expect(initial.decode).toBeLessThan(25);
	await query.fill("EI_99.p");
	await expect(p.getByText("1件 / 全100件", { exact: true })).toBeVisible();
	await expect(options).toHaveCount(1);
	await expect(options.first()).toContainText("Kei_99.PNG");
	await expect(options.first()).not.toHaveAttribute("aria-current", "true");
	await query.fill("存在しない");
	await expect(p.getByText(/該当する画像がありません/)).toBeVisible();
	await expect(options).toHaveCount(0);

	await query.fill("");
	await expect(options).toHaveCount(100);
	const filtered = await reads.jsonValue();
	expect(filtered.assets).toBeLessThan(40);
	expect(filtered.decode).toBeLessThan(40);
	await p.locator(".image-row").first().click();
	await expect(draft).toHaveValue("笑顔");
	await tap("表情を登録");
	await tap("‹ 元画像");
	await expect(options.first()).toContainText("1/8");
	await p.locator(".image-row").first().click();
	await p.locator(".grid button").nth(1).tap();
	await draft.fill("下書き");
	await tap("‹ 元画像");
	await query.fill("_99");
	await p.locator(".image-row").first().click();
	await expect(draft).toHaveValue("");
	await tap("‹ 元画像");
	await expect(query).toHaveValue("_99");
	await query.fill("");
	await p.locator(".image-row").first().click();
	await expect(p.locator(".grid button").nth(1)).toHaveAttribute(
		"aria-pressed",
		"true",
	);

	await expect(draft).toHaveValue("下書き");
	await p.getByText("画像の管理", { exact: true }).click();
	const remove = btn("この画像を削除");
	async function confirmImage(accept: boolean) {
		const event = p.waitForEvent("dialog");
		const click = remove.click();
		const d = await event;
		const msg = d.message();
		if (accept) await d.accept();
		else await d.dismiss();
		await click;
		return msg;
	}
	const msg = await confirmImage(false);
	expect(msg).toContain("Kei_0.PNG");
	expect(msg).toContain("表情：1件");
	expect(msg).toContain("全章で0件");
	await expect(draft).toHaveValue("下書き");
	await confirmImage(true);
	await expect(options).toHaveCount(99);
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(btn("笑顔を編集")).toHaveCount(0);
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("画像の管理", { exact: true }).click();
	expect(await confirmImage(true)).toContain("表情：0件");
	await expect(options).toHaveCount(98);
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
	).toBe(true);
});

test("AT-IMG04 2章の顔グラを解除し、他の元画像を含むZIPを復元", async ({
	page: p,
}) => {
	test.setTimeout(120000);
	const { create, people, tap, fill, paste, face, image } = ui(p);
	await create();
	await people();
	await fill("章タイトル", "二章");
	await tap("章を作成");
	for (const title of ["無題の章", "二章"]) {
		await p.getByRole("button", { name: new RegExp(title) }).click();
		await paste("「朝」\n地の文");
		await p.locator("article .link").first().click();
		await face("通常");
		await tap("顔グラをコピー");
		await tap("‹ 章一覧");
	}
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image(64, 32);
	await tap("‹ 元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("画像の管理", { exact: true }).click();

	let msg = "";
	p.once("dialog", async (d) => {
		msg = d.message();
		await d.accept();
	});
	await tap("この画像を削除");
	await expect(p.locator(".image-row")).toHaveCount(1);
	expect(msg).toContain("表情：2件");
	expect(msg).toContain("全章で2件");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await tap("ZIPを作成");
	const [zip] = await Promise.all([
		p.waitForEvent("download"),
		tap("ZIPを保存"),
	]);
	await p.getByLabel("復元するZIP").setInputFiles(await zip.path());
	await tap("新しい作品として復元");
	await expect(p.locator("article")).toHaveCount(2);
	await p.locator("article.book .link").first().click();
	for (const title of ["無題の章", "二章"]) {
		await p.getByRole("button", { name: new RegExp(title) }).click();
		await expect(p.locator("article").first()).toContainText("顔グラ未設定");
		await expect(p.locator("article .text")).toHaveText(["「朝」", "地の文"]);
		await tap("‹ 章一覧");
	}
});

test("AT-IMG06 単一・同名・異寸法・連続選択の保存と再読込", async ({
	page: p,
}) => {
	const { create, tap, btn, selectImage } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	const input = p.getByLabel("画像ファイル");
	const submit = btn("画像を登録");
	const options = p.locator(".image-row");
	await expect(submit).toBeDisabled();
	await selectImage(41, 27);
	await expect(p.getByText("選択中（1件）")).toBeVisible();
	await tap("画像を登録");
	await expect(p.getByText(/1件の画像を登録しました/)).toBeVisible();
	await expect(submit).toBeDisabled();
	await expect(input).toHaveValue("");
	await selectImage(99, 79);
	await selectImage(41, 30);
	await expect(p.getByText("選択中（2件）")).toBeVisible();
	await tap("選択をクリア");
	await expect(submit).toBeDisabled();
	await selectImage(16, 12);
	await selectImage(32, 24);
	await selectImage(48, 36);
	await expect(p.getByText("選択中（3件）")).toBeVisible();
	await tap("画像を登録");
	await expect(p.getByText(/3件の画像を登録しました/)).toBeVisible();
	await expect(input).toHaveValue("");
	await expect(submit).toBeDisabled();
	await tap("‹ 元画像");
	await expect(options).toHaveCount(4);
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await expect(options).toHaveCount(4);
	for (const [i, [width, height]] of [
		[41, 27],
		[16, 12],
		[32, 24],
		[48, 36],
	].entries()) {
		const thumb = options.nth(i).locator("canvas");
		await thumb.scrollIntoViewIfNeeded();
		await expect(thumb).toHaveJSProperty("width", width);
		await expect(thumb).toHaveJSProperty("height", height);
		await options.nth(i).click();
		await expect(p.locator(".grid canvas").first()).toHaveJSProperty(
			"width",
			Math.floor(width / 4),
		);
		await expect(p.locator(".grid canvas").first()).toHaveJSProperty(
			"height",
			Math.floor(height / 2),
		);
		await tap("‹ 元画像");
	}
});

test("AT-IMG07 一括登録の進捗・一部DB失敗・再試行・重複防止", async ({
	page: p,
}) => {
	const { create, tap, btn } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	const input = p.getByLabel("画像ファイル");
	await input.evaluate((el) => {
		const dt = new DataTransfer();
		for (const [i, name] of ["同名.png", "中間.png", "同名.png"].entries()) {
			const c = document.createElement("canvas");
			c.width = 24 + i;
			c.height = 9 + i;
			const bytes = Uint8Array.from(atob(c.toDataURL().split(",")[1]), (ch) =>
				ch.charCodeAt(0),
			);
			dt.items.add(new File([bytes], name, { type: "image/png" }));
		}
		(el as HTMLInputElement).files = dt.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
		const decode = HTMLImageElement.prototype.decode;
		HTMLImageElement.prototype.decode = async function () {
			HTMLImageElement.prototype.decode = decode;
			await new Promise<void>((resolve) =>
				window.addEventListener("continue-test", () => resolve(), {
					once: true,
				}),
			);
			await decode.call(this);
		};
		const put = IDBObjectStore.prototype.put;
		let count = 0;
		IDBObjectStore.prototype.put = function (...args) {
			if (this.name === "works" && ++count === 2) {
				IDBObjectStore.prototype.put = put;
				this.transaction.abort();
				throw new DOMException("テスト容量不足", "QuotaExceededError");
			}
			return put.apply(this, args);
		};
	});
	await expect(p.getByText("選択中（3件）")).toBeVisible();
	await tap("画像を登録");
	await expect(p.getByText("画像を登録中（1/3件）")).toBeVisible();
	await expect(btn("画像を登録")).toBeDisabled();
	await p.evaluate(() => window.dispatchEvent(new Event("continue-test")));
	const alert = p.getByRole("alert");
	await expect(alert).toContainText("登録成功 2件・失敗 1件");
	await expect(alert).toContainText("中間.png");
	await expect(alert).toContainText("容量");
	const options = p.locator(".image-row");
	await tap("‹ 元画像");
	await expect(options).toHaveCount(2);
	await tap("＋ 画像を追加");
	await tap("失敗した画像を再試行");
	await expect(p.getByText(/1件の画像を登録しました/)).toBeVisible();
	await expect(input).toHaveValue("");
	await expect(btn("画像を登録")).toBeDisabled();
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await expect(options).toHaveText([/同名.png/, /同名.png/, /中間.png/]);
	const storage = await p.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open("tsuzuriniwa");
			req.onsuccess = () => resolve(req.result);
		});
		try {
			const tx = db.transaction(["assets", "capacity"]);
			const [assets, cache] = await Promise.all(
				["assets", "capacity"].map(
					(name) =>
						new Promise<unknown[]>((resolve) => {
							const req = tx.objectStore(name).getAll();
							req.onsuccess = () => resolve(req.result);
						}),
				),
			);
			return {
				count: assets.length,
				bytes: (assets as { bytes: ArrayBuffer }[]).reduce(
					(sum, a) => sum + a.bytes.byteLength,
					0,
				),
				cached: (cache[0] as { imageBytes: number }).imageBytes,
			};
		} finally {
			db.close();
		}
	});
	expect(storage.count).toBe(3);
	expect(storage.bytes).toBeGreaterThan(0);
	expect(storage.cached).toBe(storage.bytes);
});

test("AT-QA01 保存失敗後に変更・取消したフォームは古い値を再試行しない", async ({
	page: p,
}) => {
	const { tap, fill, create, btn } = ui(p);
	await create();
	await p.locator(".chapter-menu summary").click();
	await tap("改名");
	await fill("章タイトル", "変更前");
	await fault(p, true);
	await tap("名前を保存");
	await expect(p.getByRole("alert")).toContainText("保存失敗");
	await fault(p, false);
	await fill("章タイトル", "最新");
	await expect(btn("再試行")).toHaveCount(0);
	await tap("名前を保存");
	await expect(p.getByText("最新", { exact: true })).toBeVisible();
	await p.locator(".chapter-menu summary").click();
	await tap("改名");
	await fill("章タイトル", "取り消す変更");
	await fault(p, true);
	await tap("名前を保存");
	await expect(p.getByRole("alert")).toBeVisible();
	await fault(p, false);
	await tap("取消");
	await expect(btn("再試行")).toHaveCount(0);
	await p.reload();
	await p.locator(".book .link").click();
	await expect(p.getByText("最新", { exact: true })).toBeVisible();
});

test("AT-QA02 CRLFの既存本文でカーソル位置を維持して分割・Undo", async ({
	page: p,
}) => {
	const { create, tap, paste } = ui(p);
	await create();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("既存本文");
	await expect(p.locator("article .text")).toHaveText("既存本文");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("tsuzuriniwa");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const tx = db.transaction(["blocks", "capacity"], "readwrite");
		const store = tx.objectStore("blocks"),
			q = store.getAll();
		q.onsuccess = () => {
			const [b] = q.result;
			store.put({ ...b, rawText: "甲\r\n文章🌸末尾" });
			tx.objectStore("capacity").delete(b.workId);
		};
		await new Promise<void>((resolve, reject) => {
			tx.oncomplete = () => resolve();
			tx.onabort = () => reject(tx.error);
		});
		db.close();
	});
	await p.reload();
	await tap("続きから編集");
	const area = p.getByLabel("本文", { exact: true });
	await expect(area).toHaveValue("甲\n文章🌸末尾");
	await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 6));
	await tap("位置分割");
	await expect(area).toHaveValue("甲\n文章🌸");
	await expect(p.locator("article .link .text")).toHaveText("末尾");
	await tap("元に戻す");
	await expect(area).toHaveValue("甲\n文章🌸末尾");
});

test("AT-QA03 画像表示に失敗しても別の画像で再開できる", async ({
	page: p,
}) => {
	const { create, tap, image } = ui(p);
	await create();
	await tap("人物・顔グラ管理");
	await p.evaluate(() => {
		const decode = HTMLImageElement.prototype.decode;
		// The list may decode a thumbnail before the sheet opens.
		HTMLImageElement.prototype.decode = function () {
			if (document.querySelector(".sheet-editor .grid")) {
				HTMLImageElement.prototype.decode = decode;
				return Promise.reject(new Error("一時的な描画失敗"));
			}
			return decode.call(this);
		};
	});
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image(96, 48);
	await p.locator(".grid").scrollIntoViewIfNeeded();
	await expect(p.getByText("画像読込失敗")).toBeVisible();
	await tap("‹ 元画像");
	await tap("＋ 画像を追加");
	await image(64, 32);
	await p.locator(".grid").scrollIntoViewIfNeeded();
	await expect(p.locator(".grid canvas").first()).toHaveJSProperty("width", 16);
	await expect(p.getByText("画像読込失敗")).toHaveCount(0);
});

test("AT-PERF03 同じ元画像の2表情を同時表示し、別のマスを正しく描画する", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { create, people, tap, paste } = ui(p);
	await create();
	await people();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「会話」");
	await p.locator("article .link").click();
	await p.evaluate(() => {
		const decode = HTMLImageElement.prototype.decode;
		let count = 0;
		HTMLImageElement.prototype.decode = async function () {
			document.body.dataset.decodes = String(++count);
			await decode.call(this);
		};
	});
	await tap("＋ 顔グラ未設定");
	const faces = p.locator(".sheet .portrait canvas");
	await expect(faces).toHaveCount(2);
	for (const i of [0, 1])
		await expect(faces.nth(i)).toHaveJSProperty("width", 144);
	const colors = await faces.evaluateAll((els) =>
		els.map(
			(el) =>
				(el as HTMLCanvasElement).getContext("2d")?.getImageData(5, 5, 1, 1)
					.data[1],
		),
	);
	expect(colors[0]).not.toBe(colors[1]);
	await expect(p.locator("body")).toHaveAttribute("data-decodes", "1");
	await tap("キャンセル");
	await tap("＋ 顔グラ未設定");
	await expect(faces.first()).toHaveJSProperty("width", 144);
	await expect(p.locator("body")).toHaveAttribute("data-decodes", "2");
});

test("AT-WC05 コピー先の顔グラ変更と原本の独立性、容量失敗後の再試行", async ({
	page: p,
}) => {
	test.setTimeout(120000);
	const { create, people, tap, face, paste, btn } = ui(p);
	await create();
	await people();
	await p.getByRole("button", { name: /無題の章/ }).click();
	await paste("「｜花《はな》」");
	await p.locator("article .link").click();
	await face("通常");
	await tap("顔グラをコピー");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await tap("作品をコピー");
	await p.evaluate(() => {
		const add = IDBObjectStore.prototype.add;
		IDBObjectStore.prototype.add = function (...args) {
			if (this.name === "capacity") {
				IDBObjectStore.prototype.add = add;
				throw new DOMException("quota", "QuotaExceededError");
			}
			return add.apply(this, args);
		};
	});
	await tap("コピーを作成");
	await expect(p.getByRole("alert")).toContainText("空き容量");
	await expect(p.locator(".book")).toHaveCount(1);
	await tap("コピーを作成");
	await expect(p.locator(".book")).toHaveCount(2);
	await tap("続きから編集");
	await expect(btn("貼り付け")).toHaveCount(0);
	await tap("顔グラ変更");
	await tap("笑顔");
	await tap("完了");
	await expect(p.locator("article .portrait")).toHaveAttribute("title", "笑顔");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.reload();
	await expect(p.locator(".book")).toHaveCount(2);
	for (const [i, expected] of ["笑顔", "通常"].entries()) {
		await p.locator(".book").nth(i).getByText("続きから編集").click();
		await expect(p.locator("article .portrait")).toHaveAttribute(
			"title",
			expected,
		);
		await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
			"「｜花《はな》」",
		);
		await tap("‹ 章一覧");
		await tap("‹ 作品棚");
	}
});

for (const count of [100, 500, 2000])
	test(`AT-B30 横ナビ ${count}件 高さ混在と閲覧位置`, async ({
		page: p,
		browserName,
	}) => {
		test.setTimeout(120000);
		p.setDefaultTimeout(60000);
		await p.setViewportSize({ width: 320, height: 670 });
		const { create, tap, paste } = ui(p);
		await create();
		await p.locator(".chapter-card .link").click();
		const pos = p.locator(".nav-position"),
			slider = p.getByRole("slider");
		await expect(pos).toHaveCount(0);
		const text = Array.from(
			{ length: count },
			(_, i) => `${i}:${"本文".repeat(i % 7 === 0 ? 90 : 1)}`,
		).join("\n");
		await paste(text);
		const cards = p.locator("article");
		await expect(cards).toHaveCount(count, { timeout: 30000 });
		await expect(pos).toBeVisible();
		await expect(slider).toHaveCount(0);
		await tap("先頭へ");
		await expect(pos).toContainText(`1 / ${count}`);
		await pos.tap();
		await expect(slider).toBeVisible();
		await expect(slider).toHaveAttribute("max", String(count));
		await p.evaluate(() => {
			const writes = IDBObjectStore.prototype.put;
			Object.assign(window, { navWrites: 0 });
			IDBObjectStore.prototype.put = function (...args) {
				Object.assign(window, {
					navWrites: Reflect.get(window, "navWrites") + 1,
				});
				return writes.apply(this, args);
			};
		});
		const box = await slider.boundingBox();
		if (!box) throw Error();
		const y = box.y + box.height / 2;
		const touch =
			browserName === "chromium" && count === 100
				? await p.context().newCDPSession(p)
				: null;
		if (touch) {
			await touch.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x: box.x + 16, y }],
			});
			await touch.send("Input.dispatchTouchEvent", {
				type: "touchMove",
				touchPoints: [{ x: box.x + box.width / 2, y }],
			});
		} else {
			await p.mouse.move(box.x + 16, y);
			await p.mouse.down();
			await p.mouse.move(box.x + box.width / 2, y, { steps: 12 });
		}
		const n = Number(await slider.inputValue());
		expect(Math.abs(n - count / 2)).toBeLessThan(count * 0.03);
		await expect(pos).toContainText(`${n} / ${count}`);
		expect(await p.evaluate(() => scrollY)).toBe(0);
		const start = Date.now();
		if (touch)
			await touch.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
		else await p.mouse.up();
		await expect(cards.nth(n - 1)).toBeInViewport();
		console.log("BLOCK-08", browserName, count, Date.now() - start, "ms");
		await cards
			.nth(20)
			.evaluate((el) => el.scrollIntoView({ block: "center" }));
		await expect
			.poll(async () => Number(await slider.inputValue()))
			.toBeLessThan(23);
		await expect
			.poll(async () => Number(await slider.inputValue()))
			.toBeGreaterThan(16);
		await slider.click({ position: { x: box.width - 4, y: 20 } });
		await expect(slider).toHaveValue(String(count));
		await slider.click({ position: { x: 4, y: 20 } });
		await expect(slider).toHaveValue("1");
		await tap("末尾へ");
		await expect(pos).toContainText(`${count} / ${count}`);
		const add = p.getByRole("button", { name: "空ブロック追加", exact: true });
		await expect(add).toBeInViewport();
		expect(
			await add.evaluate((el) => el.getBoundingClientRect().bottom),
		).toBeLessThanOrEqual(
			await p.locator(".ends").evaluate((el) => el.getBoundingClientRect().top),
		);
		await pos.tap();
		await expect(slider).toHaveCount(0);
		await tap("先頭へ");
		expect(await p.evaluate(() => Reflect.get(window, "navWrites"))).toBe(0);
	});
test("AT-B31 横ナビと編集保持・本文規格", async ({ page: p }) => {
	const { create, people, face, tap, paste, fill } = ui(p);
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	const pos = p.locator(".nav-position");
	const text = `「${"春の空を見上げる。（風が吹いた。）".repeat(4)}」`;
	await paste([text, ...Array(15).fill("次")].join("\n"));
	await p.locator("article .link").first().click();
	await face("通常");
	await fill("本文", `${text}追記`);
	const area = p.getByLabel("本文", { exact: true });
	await expect(pos).toBeHidden();
	const edit = () => readingLayout(p, "article.selected .reading");
	const hidden = await edit();
	await area.blur();
	await expect(pos).toBeVisible();
	expect(await edit()).toEqual(hidden);
	await pos.tap();
	await expect(p.getByRole("slider")).toBeVisible();
	expect(await edit()).toEqual(hidden);
	await tap("末尾へ");
	await tap("先頭へ");
	await expect(area).toHaveValue(`${text}追記`);
	await tap("顔グラ変更");
	await expect(pos).toBeHidden();
	expect(await readingLayout(p, ".sheet > .reading")).toEqual(hidden);
	await tap("キャンセル");
	await tap("編集を閉じる");
	const first = () => readingLayout(p, "article .link .reading >> nth=0");
	expect(await first()).toEqual(hidden);
	await pos.tap();
	expect(await first()).toEqual(hidden);
	await tap("読者画面");
	await expect(pos).toHaveCount(0);
	expect(await readingLayout(p, ".paper > .reading")).toEqual(hidden);
	await tap("スクロール表示");
	expect(await readingLayout(p, ".paper button .reading >> nth=0")).toEqual(
		hidden,
	);
});

test("AT-B32 短い章では非表示、移動後も履歴と編集再開先を維持", async ({
	page: p,
}) => {
	const { create, tap, paste, fill } = ui(p);
	await create();
	await p.locator(".chapter-card .link").click();
	await paste("始まり\n続き");
	const pos = p.locator(".nav-position");
	await expect(p.locator("article")).toHaveCount(2);
	await expect(pos).toHaveCount(0);
	await p.locator("article .link").nth(1).click();
	await p.setViewportSize({ width: 320, height: 520 });
	const raw = "続きの本文".repeat(100);
	await fill("本文", raw);
	const area = p.getByLabel("本文", { exact: true });
	await area.blur();
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await pos.tap();
	await tap("先頭へ");
	await tap("元に戻す");
	await expect(area).toHaveValue("続き");
	await tap("やり直す");
	await expect(area).toHaveValue(raw);
	await tap("先頭へ");
	await p.reload();
	await tap("続きから編集");
	await expect(area).toHaveValue(raw);
});

test("AT-CK01 章の表示名チェック・個別承認と編集復帰・作品設定", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 700 });
	const { create, tap, fill, paste, people, face } = ui(p);
	await create();
	await people();
	await expect(p.getByLabel("読者に名前を表示")).toHaveCount(0);
	await tap("作品設定");
	await p.getByLabel("読者に名前を表示").click();
	await expect(p.getByLabel("読者に名前を表示")).not.toBeChecked();
	await tap("‹ 章一覧");
	const toggle = p.getByLabel("チェック状況を表示");
	const link = p.locator(".chapter-checks button");
	async function checkRow(state: string, color: string) {
		const badge = link.locator(".check-status");
		await expect(badge).toHaveAttribute("data-state", state);
		await expect(badge).toHaveCSS("background-color", color);
		await expect(link).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
		for (const width of [390, 320]) {
			await p.setViewportSize({ width, height: 700 });
			const layout = await link.evaluate((el) => {
				const [name, label, arrow] = Array.from(el.children, (node) =>
					node.getBoundingClientRect(),
				);
				const row = el.getBoundingClientRect();
				return {
					height: row.height,
					ordered:
						row.left <= name.left &&
						name.right <= label.left &&
						label.right <= arrow.left &&
						arrow.right <= row.right,
					single:
						[name, label, arrow].every(
							(rect) =>
								Math.abs(
									rect.top + rect.height / 2 - row.top - row.height / 2,
								) < 1,
						) &&
						name.height < 25 &&
						label.height < 26,
					fits:
						el.scrollWidth <= el.clientWidth &&
						document.documentElement.scrollWidth <=
							document.documentElement.clientWidth,
				};
			});
			expect(layout).toEqual({
				height: 44,
				ordered: true,
				single: true,
				fits: true,
			});
		}
	}
	await expect(toggle).not.toBeChecked();
	await expect(link).toHaveCount(0);
	await toggle.check();
	await expect(link).toContainText("未実行");
	await checkRow("未実行", "rgb(237, 240, 242)");
	await p.locator(".chapter-card .link").click();
	const long = `「${"夜の城門で".repeat(70)}${"X".repeat(100)}」`;
	await paste(["「一」", long, "「三」", "「四」"].join("\n"));
	for (const [i, n] of ["レオン", "ミリア", "レオン", "ミリア"].entries()) {
		await p.locator("article").nth(i).locator(".link").click();
		await face(i % 2 ? "通常" : "笑顔");
		await fill("表示名", n);
	}
	await tap("‹ 章一覧");
	await link.tap();
	await tap("チェック実行");
	const hits = p.locator(".finding");
	await expect(hits).toHaveCount(2);
	await hits.first().click();
	await expect(p.locator(".review .text").nth(1)).toHaveText(long);
	expect(
		await p.evaluate(
			() =>
				document.documentElement.scrollWidth <=
				document.documentElement.clientWidth,
		),
	).toBe(true);
	await tap("次の結果");
	await tap("前の結果");
	await tap("問題なし・承認して次へ");
	await expect(p.getByText(/2 \/ 2 件目/)).toBeVisible();
	await tap("‹ 章一覧");
	await expect(link).toContainText("未承認 1件");
	await checkRow("確認中", "rgb(255, 240, 206)");
	await p.reload();
	await p.locator(".book .link").click();
	await expect(toggle).not.toBeChecked();
	await p.locator(".chapter-menu summary").click();
	await tap("表示名チェック");
	await expect(hits.first()).toContainText("承認済み");
	await hits.last().tap();
	await tap("問題なし・承認して次へ");
	await expect(p.getByText("完了", { exact: true })).toBeVisible();
	await hits.first().tap();
	await tap("承認解除");
	await tap("第2ブロックを編集");
	await fill("表示名", "レオン");
	await tap("‹ 表示名チェック");
	await expect(p.getByText("再チェック推奨", { exact: true })).toBeVisible();
	await tap("‹ 章一覧");
	await toggle.check();
	await checkRow("再チェック推奨", "rgb(225, 239, 255)");
	await expect(link).toContainText("未承認 1件");
	await link.locator(".book-arrow").tap();
	await hits.first().click();
	await expect(p.getByText("問題なし・承認して次へ")).toBeDisabled();
	await tap("結果一覧に戻る");
	await tap("再チェック");
	await expect(hits).toHaveCount(0);
	await expect(p.getByText("完了", { exact: true })).toBeVisible();
	await tap("実行履歴");
	await expect(p.locator(".review .card")).toHaveCount(2);
	await tap("‹ 章一覧");
	await checkRow("完了", "rgb(222, 243, 230)");
	await tap("作品設定");
	await expect(p.getByLabel("読者に名前を表示")).not.toBeChecked();
});

test("AT-FINAL01 320pxで制作から章再編・承認・ZIP v2復元・編集再開まで", async ({
	page: p,
}) => {
	test.setTimeout(120000);
	await p.setViewportSize({ width: 320, height: 700 });
	const { create, tap, fill, paste, face, selectImage } = ui(p);
	const fits = async () =>
		expect(
			await p.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(320);
	await create("合成の庭");
	await fill("章タイトル", "星空");
	await tap("章を作成");
	const chapter = p.locator(".chapter-card").filter({ hasText: "星空" });
	await chapter.locator(".link").click();
	await paste("「星」\n「月」\n「空」");
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await tap("人物");
	await tap("＋ 人物を追加");
	await fill("人物名（管理用）", "レオン");
	await tap("人物を登録");
	await expect(
		p.getByRole("heading", { name: "人物", exact: true }),
	).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await selectImage();
	await selectImage(288, 144);
	await tap("画像を登録");
	await tap("‹ 元画像");
	await expect(p.locator(".image-row")).toHaveCount(2);
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();

	await p.getByPlaceholder("表情名").fill("微笑");
	await fill("プリセット名", "日常");
	await tap("プリセットを保存");
	await tap("‹ 元画像");
	await p.locator(".image-row").nth(1).click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await tap("プリセットを読み込む");
	await expect(p.getByPlaceholder("表情名")).toHaveValue("微笑");
	await tap("表情を登録");
	await expect(
		p.locator(".grid").getByText("微笑", { exact: true }),
	).toContainText("微笑");
	await fits();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	p.once("dialog", (d) => d.accept());
	await tap("‹ 章一覧");
	await chapter.locator(".link").click();
	for (const [i, n] of ["レオン", "王子", "レオン"].entries()) {
		await p.locator("article").nth(i).locator(".link").click();
		await face("微笑");
		await fill("表示名", n);
	}
	await fill("本文", "「空」\n　夜 ");
	await tap("装飾");
	await tap("空");
	await tap("空");
	await tap("傍点");
	await fits();
	await p.locator("article.selected summary").click();
	await tap("ここから新しい章にする");
	await p.getByRole("dialog").getByRole("textbox").fill("続き");
	await tap("章を分割");
	await tap("‹ 章一覧");
	const last = p.locator(".chapter-card").last();
	await last.locator("summary").click();
	p.once("dialog", (d) => d.accept());
	await last.getByRole("button", { name: "上の章と結合" }).click();
	await expect(chapter).toContainText("3 ブロック");
	await chapter.locator("summary").click();
	await chapter.getByRole("button", { name: "上へ移動" }).click();
	await expect(p.locator(".chapter-card").first()).toContainText("星空");
	await chapter.locator(".link").click();
	await p.locator("article").last().locator(".link").click();
	await tap("読者画面");
	await expect(p.locator(".paper .dots")).toHaveText("空");
	await fits();
	await tap("‹ 編集に戻る");
	await tap("‹ 章一覧");
	await p.getByLabel("チェック状況を表示").check();
	await chapter.locator(".chapter-checks button").click();
	await tap("チェック実行");
	await p.locator(".finding").click();
	await tap("問題なし・承認して次へ");
	await tap("再チェック");
	await expect(p.locator(".finding")).toContainText("承認済");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await p.getByLabel("バックアップ対象").selectOption({ index: 1 });
	await tap("ZIPを作成");
	const [download] = await Promise.all([
		p.waitForEvent("download"),
		tap("ZIPを保存"),
	]);
	await p.getByLabel("復元するZIP").setInputFiles(await download.path());
	await tap("新しい作品として復元");
	await expect(p.getByRole("status")).toContainText("1作品を新しく追加");
	await fits();
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
		"「《《空》》」\n　夜 ",
	);
	await expect(p.getByLabel("表示名", { exact: true })).toHaveValue("レオン");
	await fill("本文", "復元先の追記");
	await tap("‹ 章一覧");
	await p.getByLabel("チェック状況を表示").check();
	await expect(chapter.locator(".chapter-checks")).toContainText("完了");
	await tap("‹ 作品棚");
	await p
		.locator(".book")
		.last()
		.getByRole("button", { name: "続きから編集" })
		.click();
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
		"「《《空》》」\n　夜 ",
	);
});

test("AT-FINAL02 離脱時の保存と競合時のドラフト保護", async ({ page: p }) => {
	const { create, tap, fill, paste } = ui(p);
	await create();
	await p.locator(".chapter-card .link").click();
	await paste("初稿");
	await p.locator("article .link").click();
	await expect(p.getByRole("status")).toHaveText("保存済み");
	const leave = () =>
		p.evaluate(
			() =>
				!window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
		);
	expect(await leave()).toBe(false);
	await p.clock.install();
	await p.clock.pauseAt(new Date(Date.now() + 2000));
	await fill("本文", "　保存\n済 ");
	expect(await leave()).toBe(true);
	await p.evaluate(() => window.dispatchEvent(new Event("pagehide")));
	await expect(p.getByRole("status")).toHaveText("保存済み");
	expect(await leave()).toBe(false);
	await p.clock.resume();
	const other = await p.context().newPage();
	await other.goto(url);
	await ui(other).tap("続きから編集");
	await expect(other.getByLabel("本文", { exact: true })).toHaveValue(
		"　保存\n済 ",
	);
	await ui(other).fill("本文", "新しい版");
	await ui(other).tap("‹ 章一覧");
	await expect(other.locator(".chapter-card")).toBeVisible();
	await fill("本文", "競合原稿");
	await tap("‹ 章一覧");
	await expect(p.getByRole("alert")).toContainText("別画面");
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue("競合原稿");
	expect(await leave()).toBe(true);
	await other.reload();
	await ui(other).tap("続きから編集");
	await expect(other.getByLabel("本文", { exact: true })).toHaveValue(
		"新しい版",
	);
});

test("AT-TYPE01 本文2書体と全13サイズの実表示、保存・再開と行頭", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(150000);
	const { create, tap, btn, fill, people, face } = ui(p);
	const widths = [320, 375, 390, 768, 1280];
	const sample = ".reading-example .reading:first-of-type";
	const settings = p.getByLabel("文字サイズ");
	const chapter = p.locator(".chapter-card .link");
	const text =
		"「星の庭には、風が吹く。（夜が来る。）\n\n　" +
		"Garden123".repeat(6) +
		"」";
	await create();
	await people();
	await chapter.click();
	await tap("空ブロック追加");
	await tap("会話");
	await face("通常");
	await fill("本文", text);
	await tap("‹ 章一覧");
	await tap("作品設定");
	await expect(btn("明朝体")).toHaveAttribute("aria-pressed", "true");
	await expect(settings).toHaveValue("19");
	await expect(settings.locator("option")).toHaveCount(13);
	for (const font of ["明朝体", "ゴシック体"]) {
		await tap(font);
		await expect(btn(font)).toHaveAttribute("aria-pressed", "true");
		await expect(p.getByRole("alert")).toHaveCount(0);
		const family = font === "明朝体" ? "綴り庭明朝" : "綴り庭ゴシック";
		await expect(p.locator(".reading-example .text").first()).toHaveCSS(
			"font-family",
			new RegExp(family),
		);
		const loaded = await p.evaluate(
			(family) =>
				Array.from(document.fonts)
					.filter((f) => f.family.includes(family))
					.map((f) => f.status),
			family,
		);
		expect(loaded).toEqual(["loaded", "loaded"]);
		for (let size = 14; size <= 26; size++) {
			await settings.selectOption(String(size));
			await expect(settings).toHaveValue(String(size));
			await expect(p.getByRole("status")).toHaveText("保存済み");
			const rows: string[][] = [];
			for (const width of widths) {
				await p.setViewportSize({ width, height: 740 });
				const result = await readingLayout(p, sample);
				const dialogue = await readingLayout(
					p,
					".reading-example .reading:last-of-type",
				);
				expect(dialogue).toMatchObject({
					font: result.font,
					size: result.size,
					leading: result.leading,
					spacing: result.spacing,
					width: result.width - 80,
					portrait: 68,
					gap: 12,
				});
				expect(result.font).toContain(family);
				expect(result.size).toBe(`${size}px`);
				expect(result.leading).toBe(`${size * 2}px`);
				expect(result.width).toBe(Math.min(width, 375) - 40);
				if (width > 375) expect(result.lines).toEqual(rows[1]);
				rows.push(result.lines);
				expect(
					await p.evaluate(() => document.documentElement.scrollWidth),
				).toBeLessThanOrEqual(width);
			}
			if (size === 19)
				console.log("TYPE", browserName, family, JSON.stringify(rows[1]));
		}
	}
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue(text);
	await expect(p.locator("article.selected textarea.text")).toHaveCSS(
		"font-family",
		/綴り庭ゴシック/,
	);
	const measure = async (selector: string) => {
		const results = [];
		for (const width of widths) {
			await p.setViewportSize({ width, height: 740 });
			const result = await readingLayout(p, selector);
			expect(result.font).toContain("綴り庭ゴシック");
			expect(result.size).toBe("26px");
			expect(result.width).toBe(Math.min(width, 375) - 120);
			if (width > 375) expect(result.lines).toEqual(results[1].lines);
			results.push(result);
		}
		return results;
	};
	const edit = await measure("article.selected .reading");
	console.log("TYPE wrap", browserName, JSON.stringify(edit[1].lines));
	await tap("顔グラ変更");
	expect(await measure(".sheet > .reading")).toEqual(edit);
	await tap("キャンセル");
	await tap("編集を閉じる");
	expect(await measure("article .link .reading")).toEqual(edit);
	await tap("読者画面");
	expect(await measure(".paper > .reading")).toEqual(edit);
	await tap("スクロール表示");
	expect(await measure(".paper button .reading")).toEqual(edit);
});

test("AT-TYPE03 フォント取得失敗を通知し、再読込で設定と原文を復帰", async ({
	page: p,
}) => {
	const { tap, create, paste } = ui(p);
	await create();
	await p.locator(".chapter-card .link").click();
	await paste("　風の庭 ");
	await tap("‹ 章一覧");
	await tap("作品設定");
	const pattern = "**/fonts/noto-sans-jp-*.woff2";
	await p.route(pattern, (r) => r.abort());
	await tap("ゴシック体");
	await expect(p.getByRole("alert")).toContainText("代替表示");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await p.unroute(pattern);
	await p.reload();
	await tap("続きから編集");
	await expect(p.getByLabel("本文", { exact: true })).toHaveValue("　風の庭 ");
	await expect(p.getByRole("alert")).toHaveCount(0);
	await expect(p.locator("article.selected textarea.text")).toHaveCSS(
		"font-family",
		/綴り庭ゴシック/,
	);
	expect((await readingLayout(p, "article.selected .reading")).font).toContain(
		"綴り庭ゴシック",
	);
});

test("AT-TYPE05 ゴシック読込が未完了でも保存・移動・再開と再編集が可能", async ({
	page: p,
}) => {
	const { create, tap, btn, fill, paste } = ui(p);
	await p.addInitScript(() => {
		const fonts = document.fonts;
		Object.defineProperty(document, "fonts", {
			value: {
				load: (font: string, text: string) =>
					font.includes("ゴシック")
						? new Promise(() => {})
						: fonts.load(font, text),
			},
		});
	});
	await p.reload();
	await create();
	await p.locator(".chapter-card .link").click();
	await paste("　風の庭 ");
	await tap("‹ 章一覧");
	await tap("作品設定");
	await tap("ゴシック体");
	const pending = p.getByText(/書体を読み込み中/);
	await expect(pending).toBeVisible({ timeout: 2500 });
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await expect(btn("‹ 章一覧")).toBeEnabled();
	const size = p.getByLabel("文字サイズ");
	await size.selectOption("22");
	await expect(size).toHaveValue("22");
	await tap("‹ 章一覧");
	await expect(p.locator(".chapter-card")).toBeVisible({ timeout: 2500 });
	await p.reload();
	await tap("続きから編集");
	const area = p.getByLabel("本文", { exact: true });
	await expect(area).toBeEditable({ timeout: 2500 });
	await expect(area).toHaveValue("　風の庭 ");
	await expect(area).toHaveCSS("font-size", "22px");
	await expect(area).toHaveCSS("font-family", "sans-serif");
	await fill("本文", "　原文\n追記 ");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await expect(p.getByRole("alert")).toContainText("時間切れ", {
		timeout: 8000,
	});
	await expect(area).toHaveCSS("font-family", "sans-serif");
	await tap("‹ 章一覧");
	await tap("作品設定");
	await expect(btn("ゴシック体")).toHaveAttribute("aria-pressed", "true");
	await expect(size).toHaveValue("22");
	await tap("明朝体");
	await expect(p.locator(".reading-example .text").first()).toHaveCSS(
		"font-family",
		/綴り庭明朝/,
	);
	await expect(p.getByRole("alert")).toHaveCount(0);
	await p.reload();
	await tap("続きから編集");
	await expect(area).toHaveValue("　原文\n追記 ");
});

test("AT-TYPE06 遅れたフォント処理が新しい設定や別作品に影響しない", async ({
	page: p,
}) => {
	const { create, tap, btn } = ui(p);
	await create();
	await tap("作品設定");
	const example = p.locator(".reading-example .text").first();
	await expect(example).toHaveCSS("font-family", /綴り庭明朝/);
	const delayed = await p.evaluateHandle(() => {
		const fonts = document.fonts;
		const queue: Array<() => void> = [];
		Object.defineProperty(document, "fonts", {
			value: {
				load: (font: string, text: string) =>
					font.includes("ゴシック")
						? new Promise((resolve) => queue.push(() => resolve([])))
						: fonts.load(font, text),
			},
		});
		return queue;
	});
	for (const switchWork of [false, true]) {
		await tap("ゴシック体");
		await expect(p.getByText(/書体を読み込み中/)).toBeVisible();
		if (switchWork) {
			await tap("‹ 章一覧");
			await tap("‹ 作品棚");
			await create("別作品");
			await tap("作品設定");
		} else await tap("明朝体");
		await p.getByLabel("文字サイズ").selectOption("24");
		await expect(example).toHaveCSS("font-family", /綴り庭明朝/);
		await expect(example).toHaveCSS("font-size", "24px");
		await delayed.evaluate((q) => {
			const finish = q.shift();
			if (!finish) throw Error("読込未開始");
			finish();
			return new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
			);
		});
		await expect(p.getByRole("alert")).toHaveCount(0);
		await expect(btn("明朝体")).toHaveAttribute("aria-pressed", "true");
		await expect(example).toHaveCSS("font-family", /綴り庭明朝/);
		await expect(example).toHaveCSS("font-size", "24px");
	}
});

test("AT-TYPE07 地の文と会話を縦に表示し、名前を切り替えても素材を登録しない", async ({
	page: p,
}) => {
	const { create, tap } = ui(p);
	await p.setViewportSize({ width: 320, height: 740 });
	await create();
	await tap("作品設定");
	const rows = p.locator(".reading-example .story");
	await expect(rows).toHaveCount(2);
	for (const row of [rows.first(), rows.last()]) {
		await expect(row.locator("ruby rt")).toBeVisible();
		await expect(row.locator(".dots")).toBeVisible();
	}
	await expect(rows.first().locator(".portrait,.name")).toHaveCount(0);
	const image = rows.last().locator("img");
	await image.evaluate((el) => (el as HTMLImageElement).decode());
	await expect(image).toHaveCSS("width", "68px");
	await expect(image).toHaveCSS("height", "68px");
	expect(
		await image.evaluate((el) => {
			const img = el as HTMLImageElement;
			const canvas = document.createElement("canvas");
			const ctx = canvas.getContext("2d");
			ctx?.drawImage(img, 0, 0);
			return [
				img.naturalWidth,
				img.naturalHeight,
				ctx?.getImageData(0, 0, 1, 1).data[3],
				ctx?.getImageData(120, 120, 1, 1).data[3],
			];
		}),
	).toEqual([240, 240, 0, 253]);
	await expect
		.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
		.toBeGreaterThan(0);
	expect(
		await rows.evaluateAll(
			([a, b]) =>
				a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top,
		),
	).toBe(true);
	const name = rows.last().locator(".name");
	await expect(name).toHaveText("ミリア");
	const toggle = p.getByLabel("読者に名前を表示");
	await toggle.click();
	await expect(toggle).not.toBeChecked();
	await expect(name).toHaveCount(0);
	await expect(image).toBeVisible();
	await expect(rows.last().locator(".text")).toHaveCSS("width", "200px");
	await toggle.click();
	await expect(toggle).toBeChecked();
	await expect(name).toHaveText("ミリア");
	await expect(p.getByRole("status")).toHaveText("保存済み");
	const contents = await p.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open("tsuzuriniwa");
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		try {
			const tx = db.transaction(["works", "assets", "blocks"]);
			const works = tx.objectStore("works").getAll();
			const images = tx.objectStore("assets").count();
			const blocks = tx.objectStore("blocks").count();
			await new Promise<void>((resolve, reject) => {
				tx.oncomplete = () => resolve();
				tx.onabort = () => reject(tx.error);
			});
			const [w] = works.result;
			return [
				w.people.length,
				w.faces.length,
				w.images.length,
				images.result,
				blocks.result,
			];
		} finally {
			db.close();
		}
	});
	expect(contents).toEqual([0, 0, 0, 0, 0]);
});

import {
	ZipReader,
	Uint8ArrayReader,
	Uint8ArrayWriter,
} from "@zip.js/zip.js/lib/zip-core-native.js";
async function output(p: Page, format: string) {
	const { tap } = ui(p);
	await p.getByLabel("出力形式").selectOption(format);
	if (format === "html")
		await p.getByRole("button", { name: /^HTMLを再?生成する$/ }).click();
	else await tap("作品を出力");
	await expect(
		p.getByText(format === "html" ? /^生成済み$/ : /出力完了/),
	).toBeVisible({ timeout: 15000 });
	const [download] = await Promise.all([
		p.waitForEvent("download"),
		tap(format === "html" ? "HTMLをダウンロード" : "ファイルを保存"),
	]);
	const chunks: Uint8Array[] = [];
	for await (const chunk of await download.createReadStream())
		chunks.push(chunk);
	return Buffer.concat(chunks);
}
test("AT-OUT02 閲覧専用HTML・静的ZIPの共通表示、しおり、分離、文字列の安全性", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(120000);
	const { create, tap, fill, people, paste, face } = ui(p);
	await create("非公開管理名");
	await people();
	for (const name of ["空章", "終章"]) {
		await fill("章タイトル", name);
		await tap("章を作成");
	}
	await p.getByText("終章", { exact: true }).first().click();
	await paste("夜明け。");
	await tap("‹ 章一覧");
	await p.locator(".chapter-card .link").first().click();
	await paste("「森」\n「海」");
	const raw =
		"「　｜光《ひかり》の《《向こう》》に、何があるんだろう。」\n\n" +
		"月のしずく。".repeat(45);
	for (const n of [0, 1]) {
		await p.locator("article .link").nth(n).click();
		await face("通常");
		await fill("表示名", "非公開表示名");
		await fill(
			"本文",
			n === 0 ? raw : '</script><img src=x onerror="window.secret=1">',
		);
		await tap("編集を閉じる");
	}
	await tap("‹ 章一覧");
	await tap("作品設定");
	await tap("ワインナイト");
	await tap("ゴシック体");
	await p.getByLabel("文字サイズ").selectOption("21");
	await p.getByLabel("読者に名前を表示").click();
	await expect(p.getByLabel("読者に名前を表示")).not.toBeChecked();
	await expect(p.getByLabel("公開用タイトル")).toHaveValue("非公開管理名");
	const title = "星</title><script>window.secret=1</script>";
	await fill("公開用タイトル", title);
	await fill("作者名（任意）", "レオン <b>作者</b>");
	await tap("公開情報を保存");
	const cover = p.getByLabel("タイトル画像（任意）");
	await expect(ui(p).btn("公開情報を保存")).toHaveCount(0);
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await expect(cover).toBeEnabled();
	const file = {
		name: "cover.png",
		mimeType: "image/png",
		buffer: Buffer.from(
			await p.evaluate(
				() => document.createElement("canvas").toDataURL().split(",")[1],
			),
			"base64",
		),
	};
	await cover.setInputFiles(file);
	await expect(p.locator(".front img")).toBeVisible();
	p.once("dialog", (d) => d.accept());
	await tap("タイトル画像を解除");
	await expect(p.locator(".front img")).toHaveCount(0);
	await cover.setInputFiles(file);
	await expect(p.locator(".front img")).toBeVisible();
	const originalCover = await p.locator(".front img").getAttribute("src");
	await cover.setInputFiles({ ...file, name: "next.png" });
	await expect(p.locator(".front img")).toBeVisible();
	await expect
		.poll(() => p.locator(".front img").getAttribute("src"))
		.not.toBe(originalCover);
	await expect(p.getByRole("status")).toHaveText("保存済み");
	await p.reload();
	await p.locator(".book .link").filter({ hasText: "非公開管理名" }).click();
	await p.locator(".chapter-card .link").first().click();
	await tap("読者画面");
	const widths = [320, 375, 390, 768, 1280];
	const author = [];
	for (const width of widths) {
		await p.setViewportSize({ width, height: 740 });
		author.push(await readingLayout(p, ".paper > .reading"));
	}
	await tap("‹ 編集に戻る");
	await tap("‹ 章一覧");
	await tap("作品出力");
	await expect(p.locator(".front h1")).toHaveText(title);
	await expect(p.locator(".front img")).toBeVisible();
	const single = await output(p, "html");
	const zip = await output(p, "zip");
	const reader = new ZipReader(new Uint8ArrayReader(zip), {
		useWebWorkers: false,
	});
	const files = new Map<string, Uint8Array>();
	for (const entry of await reader.getEntries())
		if (!entry.directory)
			files.set(entry.filename, await entry.getData(new Uint8ArrayWriter()));
	await reader.close();
	expect([...files.keys()].filter((x) => x.startsWith("images/"))).toEqual([
		"images/face-0.png",
		"images/cover.png",
	]);
	expect([...files.keys()].filter((x) => x.endsWith(".woff2"))).toHaveLength(2);
	expect(
		new DataView(
			Uint8Array.from(files.get("images/face-0.png") ?? []).buffer,
		).getUint32(16),
	).toBe(144);
	for (const html of [single, files.get("index.html")]) {
		const content = new TextDecoder().decode(html);
		for (const hidden of [
			"非公開管理名",
			"非公開表示名",
			"美咲",
			"笑顔",
			"IMG-A.png",
			"主人公",
			"workId",
			"displayName",
			"indexedDB",
		])
			expect(content?.includes(hidden)).toBe(false);
	}
	const q = await p.context().newPage();
	const unexpected: string[] = [];
	await q.route("**/*", (r) => {
		const path = r.request().url().split(`${url}books/test/`)[1];
		const data = path === "story.html" ? single : files.get(path);
		if (!data) {
			unexpected.push(r.request().url());
			return r.abort();
		}
		const mime = path.endsWith(".html")
			? "text/html"
			: path.endsWith(".css")
				? "text/css"
				: path.endsWith(".js")
					? "text/javascript"
					: path.endsWith(".png")
						? "image/png"
						: "font/woff2";
		return r.fulfill({ body: Buffer.from(data), contentType: mime });
	});
	const btn = (name: string) => q.getByRole("button", { name, exact: true });
	await q.goto(`${url}books/test/story.html`);
	await expect(q.locator(".front p")).toHaveText("レオン <b>作者</b>");
	await expect(btn("続きから読む")).toBeHidden();
	await btn("最初から読む").click();
	await expect(q.locator("#one .text")).toHaveCSS(
		"font-family",
		/綴り庭ゴシック/,
	);
	await expect(q.locator("#one .name")).toHaveCount(0);
	await expect(q.locator("#one rt")).toHaveText("ひかり");
	await expect(q.locator("#one .dots")).toHaveText("向こう");
	for (const [i, width] of widths.entries()) {
		await q.setViewportSize({ width, height: 740 });
		const layout = await readingLayout(q, "#one .reading");
		expect(layout.lines).toEqual(author[i].lines);
		expect(layout.width).toBe(author[i].width);
		expect(
			await q.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	}
	await btn("次へ").click();
	await expect(q.locator("#one .text")).toContainText("</script>");
	expect(await q.evaluate(() => "secret" in window)).toBe(false);
	await btn("スクロール表示").click();
	await q.goto(`${url}books/test/index.html`);
	await btn("続きから読む").click();
	await expect(btn("ページ表示")).toBeVisible();
	await expect(q.locator(".nav-position")).toContainText("2 / 2");
	await btn("ページ表示").click();
	await expect(q.locator("#location")).toContainText("2 / 2");
	await expect(q.locator("#next")).toContainText("次の章へ");
	await expect(q.locator("#next small")).toHaveText("終章");
	await q.locator("#next").tap();
	await expect(q.locator("#location")).toContainText("終章");
	await btn("おわり・タイトルへ").click();
	await btn("章一覧").click();
	await expect(q.getByRole("button", { name: /空章/ })).toBeDisabled();
	await btn("終章").click();
	await expect(q.locator("#one .text")).toHaveText("夜明け。");
	// AT-OUT06: use both real exports, including the empty chapter in between.
	await q.setViewportSize({ width: 375, height: 690 });
	for (const path of ["story.html", "index.html"]) {
		await q.goto(`${url}books/test/${path}`);
		await expect(q.locator("html")).toHaveCSS(
			"background-color",
			"rgb(33, 24, 32)",
		);
		await expect(q.locator(".front button.primary")).toHaveCSS(
			"background-color",
			"rgb(120, 56, 73)",
		);
		await btn("最初から読む").tap();
		await expect(q.locator("#one .text")).toHaveCSS(
			"color",
			"rgb(243, 228, 230)",
		);
		await expect(q.locator("#one .text")).toHaveCSS(
			"font-family",
			/綴り庭ゴシック/,
		);
		await btn("スクロール表示").tap();
		await expect(q.locator("#jump")).toHaveCSS(
			"background-color",
			"rgb(53, 36, 46)",
		);
		await expect(q.locator("#book .chapter-link")).toHaveCSS(
			"color",
			"rgb(243, 228, 230)",
		);
		await expect(q.locator("#book .text").first()).toHaveCSS(
			"color",
			"rgb(243, 228, 230)",
		);
		const paper = q.locator("#paper");
		if (browserName === "chromium") {
			const touch = await q.context().newCDPSession(q);
			for (let i = 0; i < 7; i++)
				await touch.send("Input.dispatchTouchEvent", {
					type: i ? "touchMove" : "touchStart",
					touchPoints: [{ x: 170, y: 500 - i * 35 }],
				});
			await touch.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
			await touch.detach();
		} else {
			await q.mouse.move(170, 500);
			await q.mouse.wheel(0, 220);
		}
		await expect
			.poll(() => paper.evaluate((el) => el.scrollTop))
			.toBeGreaterThan(30);
		await expect(q.locator("#book")).toBeVisible();
		// A tap during a native fling stops momentum. Test a separate tap
		// once the gesture has finished, before Playwright scrolls the face into view.
		await expect
			.poll(() =>
				paper.evaluate(async (el) => {
					const top = el.scrollTop;
					await new Promise((resolve) => setTimeout(resolve, 100));
					return top === el.scrollTop;
				}),
			)
			.toBe(true);
		await q.locator("#book .portrait img").first().tap();
		await expect(q.locator("#one rt")).toHaveText("ひかり");
		await btn("スクロール表示").tap();
		await expect(q.locator("#book h2")).toHaveCount(0);
		await expect(q.locator("#book section")).toHaveCount(1);
		await expect(q.locator("#book .story")).toHaveCount(2);
		await expect(q.locator("#location")).not.toContainText("/");
		await q.locator("#location").tap();
		await expect(q.locator("#book .chapter-link")).toHaveText("次の章へ →終章");
		await q.locator("#book .chapter-link").tap();
		await expect(q.locator("#book .story")).toHaveCount(1);
		await expect(q.locator("#jump")).toBeHidden();
		await expect(q.locator("#book .end")).toBeVisible();
		await expect(q.locator("#book .chapter-link")).toContainText("前の章へ");
		await q.locator("#book .chapter-link").tap();
		await expect(q.locator(".nav-position")).toContainText("1 / 2");
		await q.locator("#book .chapter-link").tap();
		await expect(q.locator("#book")).toBeVisible();
		await q.locator("#book .text").last().tap();
		await expect(q.locator("#location")).toContainText("終章　1 / 1");
		await expect(q.locator("#one .text")).toHaveText("夜明け。");
		await q.reload();
		await btn("続きから読む").tap();
		await expect(q.locator("#one .text")).toHaveText("夜明け。");
		await btn("前の章へ").tap();
		await btn("スクロール表示").tap();
		await expect(q.locator("#book .story").nth(1)).toBeInViewport();
		await expect(q.locator(".nav-position")).toContainText("2 / 2");
		await q.locator("#book .story").nth(1).tap();
		await expect(q.locator("#one .text")).toContainText("</script>");
	}

	expect(unexpected).toEqual([]);
	await q.close();
});

test("AT-OUT03 閲覧方式の限定と初回表示、位置保存不可、出力拒否、版の独立", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	const { create, tap, paste, btn } = ui(p);
	await create();
	await tap("作品出力");
	await tap("HTMLを生成する");
	await expect(p.getByRole("alert")).toContainText("本文がありません");
	await expect(btn("HTMLをダウンロード")).toHaveCount(0);
	await tap("‹ 章一覧");
	await p.locator(".chapter-card .link").click();
	await paste(
		Array.from({ length: 25 }, (_, n) => `「朝の庭${n}」`).join("\n"),
	);
	await p.locator("article .link").nth(1).click();
	await tap("未設定");
	await tap("編集を閉じる");
	await tap("‹ 章一覧");
	const q = await p.context().newPage();
	const editions = new Set<string>();
	let data: Buffer;
	await q.route(`${url}book`, (r) =>
		r.fulfill({ body: data, contentType: "text/html" }),
	);
	await q.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			get: () => {
				throw Error("unavailable");
			},
		});
		Object.defineProperty(document, "fonts", {
			value: { load: () => new Promise(() => {}) },
		});
	});
	for (const mode of ["page", "scroll", "both"]) {
		await tap("作品設定");
		await p.getByLabel("閲覧方式").selectOption(mode);
		if (mode === "both")
			await p.getByLabel("初回表示方式").selectOption("scroll");
		await tap("公開情報を保存");
		await tap("‹ 章一覧");
		await tap("作品出力");
		data = await output(p, "html");
		await q.goto(`${url}book`);
		await expect(q.locator("#resume")).toBeHidden();
		await expect(q.locator(".front p,.front img")).toHaveCount(0);
		editions.add(
			await q
				.locator("#config")
				.evaluate((el) => JSON.parse(el.textContent ?? "").edition),
		);
		await q.getByRole("button", { name: "最初から読む" }).click();
		const visible = mode === "page" ? "#one" : "#book";
		await expect(q.locator(visible)).toBeVisible();
		await expect(q.locator(`${visible} .portrait`)).toHaveCount(0);
		await expect(q.locator("#switch")).toBeVisible({
			visible: mode === "both",
		});
		if (mode !== "page") {
			await q.locator("#book .text").nth(1).tap();
			if (mode === "both") {
				await expect(q.locator("#one .text")).toHaveText("「朝の庭1」");
				await q.locator("#switch").tap();
				await expect(q.locator(".nav-position")).toContainText("2 / 25");
			}
			await expect(q.locator("#book")).toBeVisible();
			await expect(q.locator("#jump")).toBeVisible();
			await q.getByRole("button", { name: "先頭へ" }).tap();
			await expect(q.locator(".nav-position")).toContainText("1 / 25");
			await q.locator("#paper").evaluate((el) => {
				el.scrollTop = el.scrollHeight;
			});
			await expect(q.locator(".nav-position")).toContainText("25 / 25");
		}
		if (mode === "both") {
			await expect(q.locator("#notice")).toBeVisible({ timeout: 8000 });
			await q.locator("#switch").click();
			await expect(q.locator("#one")).toContainText("朝の庭24");
		}
		await tap("‹ 章一覧");
	}
	expect(editions.size).toBe(3);
	await q.close();
	await tap("作品出力");
	await p.getByLabel("出力形式").selectOption("zip");
	await p.route("**/fonts/NOTICE.txt", (r) => r.abort());
	await tap("作品を出力");
	await expect(p.getByRole("alert")).toContainText("ライセンス");
	await expect(btn("ファイルを保存")).toHaveCount(0);
	await p.unroute("**/fonts/NOTICE.txt");
	await tap("再試行");
	await expect(btn("ファイルを保存")).toBeVisible({ timeout: 10000 });
	const other = await p.context().newPage();
	await other.goto(url);
	await other.locator(".book .link").click();
	await ui(other).tap("作品設定");
	await ui(other).tap("ゴシック体");
	await expect(other.getByRole("status")).toHaveText("保存済み");
	await tap("ファイルを保存");
	await expect(p.getByRole("alert")).toContainText("変更されました");
	await expect(btn("ファイルを保存")).toHaveCount(0);
	await other.close();
});

test("AT-F18 320pxの人物一覧・追加・編集、破棄確認、保存失敗と顔グラ下書きの保持", async ({
	page: p,
}) => {
	const { tap, btn, create, fill, image } = ui(p);
	await p.setViewportSize({ width: 320, height: 700 });
	await create();
	await tap("人物・顔グラ管理");
	await tap("人物");
	const add = btn("＋ 人物を追加");
	const title = p.getByRole("heading", { name: "人物", exact: true });
	const input = p.getByLabel("人物名（管理用）", { exact: true });
	const standard = p.getByLabel("標準表示名");
	const target = p.getByLabel("人物を選択");
	const rows = p.locator(".person-row");
	await expect(p.getByText("人物がありません")).toBeVisible();
	await expect(input).toHaveCount(0);
	expect((await add.boundingBox())?.x).toBeGreaterThan(
		(await title.boundingBox())?.x ?? 0,
	);
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	const cell = p.getByPlaceholder("表情名");
	await cell.fill("晴れ");
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await fill("プリセット名", "朝");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await p.getByText("人物カテゴリの管理", { exact: true }).click();
	await p.getByPlaceholder("人物カテゴリ名").fill("旅人");
	await tap("カテゴリ追加");
	await add.tap();
	await expect(p.getByRole("heading", { name: "人物を追加" })).toBeVisible();
	await expect(cell).toBeHidden();
	await expect(p.locator(".person-form label")).toHaveText([
		/人物名（管理用）/,
		/標準表示名/,
		/別名/,
		/人物カテゴリ/,
	]);
	await input.fill("ミリア");
	await expect(standard).toHaveValue("ミリア");
	await standard.fill("");
	await input.fill("ミリア・春");
	await expect(standard).toHaveValue("");
	await fill("別名（任意・1行に1つ）", "少女\n旅人");
	await p.getByLabel("人物カテゴリ（任意）").selectOption({ label: "旅人" });
	await fault(p, true);
	await tap("人物を登録");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(input).toHaveValue("ミリア・春");
	await expect(standard).toHaveValue("");
	await expect(p.locator(".person-form textarea")).toHaveValue("少女\n旅人");
	await fault(p, false);
	await tap("再試行");
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toContainText("表示名：なし");
	await expect(rows.first()).toContainText("旅人");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(target.locator("option:checked")).toHaveText("ミリア・春");
	const id = await target.inputValue();
	await expect(cell).toHaveValue("晴れ");
	await expect(p.getByLabel("プリセット名")).toHaveValue("朝");
	await tap("表情を登録");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await tap("晴れを編集");
	const face = p.getByLabel("登録済みの表情名");
	await face.fill("未確定の表情");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.locator(".grid button").nth(1).tap();
	await cell.fill("夕暮れ");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await add.tap();
	await input.fill("レオン");
	await tap("人物を登録");
	await expect(btn("レオン")).not.toContainText("表示名");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(target.locator("option:checked")).toHaveText("レオン");
	await target.selectOption(id);
	await expect(face).toHaveValue("未確定の表情");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await expect(cell).toHaveValue("夕暮れ");
	await expect(p.getByLabel("プリセット名")).toHaveValue("朝");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await fill("人物検索", "ミリ");
	await p.getByLabel("人物絞り込み").selectOption({ label: "未分類" });
	await expect(rows).toHaveCount(0);
	await p.getByLabel("人物絞り込み").selectOption({ label: "旅人" });
	await expect(rows).toHaveCount(1);
	await rows.first().locator("small").tap();
	await expect(p.getByRole("heading", { name: "人物を編集" })).toBeVisible();
	await expect(standard).toHaveValue("");
	await input.fill("一時変更");
	p.once("dialog", (d) => d.dismiss());
	await tap("‹ 人物一覧");
	await expect(input).toHaveValue("一時変更");
	p.once("dialog", (d) => d.accept());
	await tap("キャンセル");
	await expect(rows.first()).toContainText("ミリア・春");
	await rows.first().tap();
	const longName = `ミリア・${"長い人物名".repeat(8)}`;
	await input.fill(longName);
	await standard.fill("少女");
	await fault(p, true);
	await tap("人物を更新");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(input).toHaveValue(longName);
	await fault(p, false);
	await tap("再試行");
	await expect(rows.first()).toBeVisible();
	await expect(rows.first()).toContainText("表示名：少女");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	await expect(target).toHaveValue(id);
	await expect(cell).toHaveValue("夕暮れ");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await expect(face).toHaveValue("未確定の表情");
	await tap("‹ 管理メニュー");
	await tap("人物");
	await expect(p.getByLabel("人物検索")).toHaveValue("ミリ");
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
});

test("AT-IMG08 320px・画像の追加選択、数値移動、人物ごとの入力と離脱確認", async ({
	page: p,
}) => {
	const { tap, btn, create, selectImage, fill } = ui(p);
	await p.setViewportSize({ width: 320, height: 690 });
	await create();
	await tap("人物・顔グラ管理");
	await expect(p.locator(".library-menu button")).toHaveText([
		"人物",
		"元画像",
		"表情",
	]);
	await tap("元画像");
	await expect(p.getByLabel("画像ファイル")).toBeHidden();
	await tap("＋ 画像を追加");
	await expect(p.getByRole("spinbutton")).toHaveCount(0);
	await tap("その他");
	await fill("列", "8");
	await fill("行", "8");
	await selectImage();
	await tap("‹ 元画像");
	await tap("＋ 画像を追加");
	await expect(p.getByText("選択中（1件）")).toBeVisible();
	await selectImage();
	await tap("画像を登録");
	await expect(
		p.getByText("2件の画像を登録しました。", { exact: false }),
	).toBeVisible();
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("人物");
	for (const name of ["ミリア", "レオン"]) {
		await tap("＋ 人物を追加");
		await fill("人物名（管理用）", name);
		await tap("人物を登録");
	}
	await tap("‹ 管理メニュー");
	await tap("元画像");
	const row = p.locator(".image-row").first();
	await row.tap();
	await expect(btn("この画像を削除")).toHaveCount(0);
	await expect(btn("プリセットを保存")).toHaveCount(0);
	await expect(p.locator(".grid button")).toHaveCount(48);
	await p.getByText("1列目・1行目", { exact: true }).tap();
	await fill("選択列", "8");
	await fill("選択行", "8");
	await tap("移動");
	const selected = p.locator(".grid [aria-pressed=true]");
	await expect(selected).toHaveAccessibleName(/8列目・8行目.*未登録/);
	const name = p.getByPlaceholder("表情名");
	await name.fill("笑顔");
	await expect(selected).toHaveAccessibleName(/入力中/);
	await tap("表情を登録");
	await expect(selected).toHaveAccessibleName(/登録済み/);
	const person = p.getByLabel("人物を選択");
	await person.selectOption({ label: "ミリア" });
	await expect(name).toHaveValue("");
	await tap("次のマスへ");
	await p.locator(".grid button").last().tap();
	await expect(selected).toHaveAccessibleName(/未登録/);
	await name.fill("微笑");
	await person.selectOption({ label: "レオン" });
	await expect(name).toHaveValue("笑顔");
	await person.selectOption({ label: "ミリア" });
	await expect(name).toHaveValue("微笑");
	await tap("‹ 元画像");
	await expect(row).toContainText("1/64");
	await tap("‹ 管理メニュー");
	p.once("dialog", (d) => d.dismiss());
	await tap("‹ 章一覧");
	await tap("元画像");
	await row.tap();
	await expect(name).toHaveValue("微笑");
	await tap("表情を登録");
	await tap("‹ 元画像");
	await expect(row).toContainText("1/64");
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
});

test("AT-F19 320px カテゴリ・人物・表情のドラッグ、取消、絞り込みと選択画面への反映", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 760 });
	const { tap, btn, create, fill, image, paste } = ui(p);
	const client =
		browserName === "chromium" ? await p.context().newCDPSession(p) : null;
	async function drag(label: string, cancel = false) {
		const grips = btn(`${label}を並べ替え`);
		await expect(grips).toHaveCount(2);
		await grips
			.first()
			.evaluate((el) => el.scrollIntoView({ block: "center" }));
		const a = await grips.first().boundingBox(),
			b = await grips.last().boundingBox();
		if (!a || !b) throw Error("グリップがありません");
		expect(a.width).toBeGreaterThanOrEqual(44);
		const x = a.x + a.width / 2,
			y = a.y + a.height / 2,
			end = b.y + b.height - 6;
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
			await p.mouse.move(x, end, { steps: 5 });
		}
		await expect(p.locator(".chapter-drop")).toContainText("2 / 2");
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
	}
	async function categories(group: string) {
		const panel = p.getByText(`${group}カテゴリの管理`, { exact: true });
		await panel.click();
		for (const name of ["春", "秋"]) {
			await fill(`${group}カテゴリ名`, name);
			await tap("カテゴリ追加");
		}
		const options = p.getByLabel(`${group}絞り込み`).locator("option");
		await expect(options).toHaveText(["全カテゴリ", "未分類", "春", "秋"]);
		await drag(`${group}カテゴリ`);
		await expect(options).toHaveText(["全カテゴリ", "未分類", "秋", "春"]);
		await panel.click();
	}
	await create();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await categories("人物");
	for (const name of ["ミリア", "ルカ", "レオン"]) {
		await tap("＋ 人物を追加");
		await fill("人物名（管理用）", name);
		if (name !== "ルカ")
			await p.getByLabel("人物カテゴリ（任意）").selectOption({ label: "春" });
		await tap("人物を登録");
	}
	const people = p.locator(".person-row strong");
	const filter = p.getByLabel("人物絞り込み");
	await filter.selectOption({ label: "春" });
	await fill("人物検索", "リ");
	await expect(btn("人物を並べ替え")).toBeDisabled();
	await fill("人物検索", "");
	await drag("人物", true);
	await expect(people).toHaveText(["ミリア", "レオン"]);
	await fault(p, true);
	await drag("人物");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(people).toHaveText(["ミリア", "レオン"]);
	await fault(p, false);
	await tap("再試行");
	await filter.selectOption("*");
	await expect(people).toHaveText(["レオン", "ルカ", "ミリア"]);
	await tap("レオン");
	await expect(
		p.getByLabel("人物カテゴリ（任意）").locator("option"),
	).toHaveText(["未分類", "秋", "春"]);
	await tap("キャンセル");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await categories("表情");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await image();
	const target = p.getByLabel("人物を選択");
	await expect(target.locator("option")).toHaveText([
		"レオン",
		"ルカ",
		"ミリア",
	]);
	await target.selectOption({ label: "レオン" });
	for (const [i, name] of ["笑顔", "驚き", "笑み"].entries()) {
		await p.locator(".grid button").nth(i).tap();
		await p.getByPlaceholder("表情名").fill(name);
		await p
			.getByLabel("表情カテゴリ", { exact: true })
			.selectOption({ label: i === 1 ? "未分類" : "春" });
	}
	await tap("3件を一括登録");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	await fill("表情検索", "笑");
	await expect(btn("表情を並べ替え").first()).toBeDisabled();
	await fill("表情検索", "");
	const faceFilter = p.getByLabel("表情絞り込み");
	await faceFilter.selectOption({ label: "春" });
	await drag("表情");
	await faceFilter.selectOption("*");
	await expect(p.locator(".face-list [aria-pressed]")).toHaveText([
		"笑み春",
		"驚き未分類",
		"笑顔春",
	]);
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
	await tap("笑みを編集");
	await expect(p.getByLabel("登録済みの表情名")).toHaveValue("笑み");
	await tap("キャンセル");
	await p.reload();
	await p.locator(".book .link").click();
	await p.locator(".chapter-card .link").click();
	await paste("「朝だよ」");
	await p.locator("article .link").click();
	await tap("＋ 顔グラ未設定");
	const strips = p.locator(".sheet .strip");
	await expect(strips.first().locator("button")).toHaveText([
		"レオン",
		"ルカ",
		"ミリア",
	]);
	await expect(strips.last().locator("button")).toHaveText([
		"笑み春",
		"驚き未分類",
		"笑顔春",
	]);
	for (const group of ["人物", "表情"])
		await expect(p.getByLabel(`${group}絞り込み`).locator("option")).toHaveText(
			["全カテゴリ", "未分類", "秋", "春"],
		);
	await expect(p.locator(".sheet .chapter-grip")).toHaveCount(0);
});

test("AT-B33 編集欄下部から閉じたブロックの本文・顔グラと横ナビを維持", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 650 });
	const { create, people, paste, face, btn } = ui(p);
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	const lines = Array.from({ length: 195 }, (_, i) =>
		i === 97
			? "長い地の文。".repeat(70)
			: i === 0 || i === 3 || i === 194
				? "「おはよう」"
				: "庭を歩いた。",
	);
	await paste(lines.join("\n"));
	const cards = p.locator("article");
	await expect(cards).toHaveCount(195);
	const nav = p.locator(".nav-position");
	const settle = () =>
		p.evaluate(
			() =>
				new Promise<void>((resolve) =>
					requestAnimationFrame(() =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
					),
				),
		);
	const close = btn("編集を閉じる");
	for (const n of [4, 1, 98, 99, 195, 45]) {
		const still = n === 45;
		if (still) await p.setViewportSize({ width: 375, height: 1200 });
		const card = cards.nth(n - 1);
		const id = await card.evaluate((el) => el.id);
		await card.locator(".link").click();
		await expect(close).toBeVisible();
		if (n === 4 || n === 195) await face("通常");
		await settle();
		if (!still) {
			if (n === 4 || n === 98)
				await p.locator("article.selected summary").tap();
			await close.evaluate((el) => el.scrollIntoView({ block: "center" }));
		} else await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
		await settle();
		const before = await p.evaluate(() => scrollY);
		await close.tap();
		await expect(card.locator(".reading .text")).toHaveText(lines[n - 1]);
		await expect(card).not.toHaveClass(/selected/);
		await settle();
		await expect(card).toHaveAttribute("id", id);
		const pos = await card.evaluate((el) => {
			const tools = document.querySelector(".tools"),
				dock = document.querySelector(".editor-dock"),
				content = el.querySelector(".text");
			if (!tools || !dock || !content) throw Error("表示領域がありません");
			const top = tools.getBoundingClientRect().bottom;
			const bottom = dock.getBoundingClientRect().top;
			const box = el.getBoundingClientRect();
			const text = content.getBoundingClientRect();
			const portrait = el.querySelector(".portrait")?.getBoundingClientRect();
			return {
				top,
				bottom,
				card: box.top,
				text: text.top,
				end: text.bottom,
				portrait: portrait?.top,
				faceEnd: portrait?.bottom,
				nav: document.querySelector(".nav-position")?.textContent,
				y: scrollY,
			};
		});
		console.log("AT-B33", browserName, n, JSON.stringify(pos));
		expect(pos.card).toBeGreaterThanOrEqual(pos.top - 1);
		expect(pos.text).toBeLessThan(pos.bottom - 30);
		if (n !== 98) expect(pos.end).toBeLessThanOrEqual(pos.bottom + 1);
		if (n === 4 || n === 195) {
			expect(pos.portrait).toBeGreaterThanOrEqual(pos.top - 1);
			expect(pos.faceEnd).toBeLessThanOrEqual(pos.bottom + 1);
		}
		if (still) expect(pos.y).toBe(before);
		await expect(nav).toContainText(`${n} / 195`);
	}
	await p.evaluate(() => scrollBy(0, 900));
	await expect(nav).not.toContainText("45 / 195");
});

test("AT-OUT04 保存済みHTMLを隔離して開き、位置を復元。編集・失敗・再生成・削除", async ({
	page: p,
}) => {
	test.setTimeout(100000);
	const { create, tap, people, face, paste, fill, btn } = ui(p);
	await p.setViewportSize({ width: 320, height: 690 });
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	await paste("「｜星《ほし》の《《光》》」\n朝の庭\n最終行");
	await p.locator("article .link").first().click();
	await face("通常");
	await fill("表示名", "レオン");
	await tap("編集を閉じる");
	await tap("‹ 章一覧");
	await tap("作品出力");
	let downloads = 0;
	p.on("download", () => downloads++);
	await tap("HTMLを生成する");
	await expect(btn("HTMLをダウンロード")).toBeEnabled({ timeout: 15000 });
	expect(downloads).toBe(0);
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	async function download() {
		const [file] = await Promise.all([
			p.waitForEvent("download"),
			tap("HTMLをダウンロード"),
		]);
		const parts: Uint8Array[] = [];
		for await (const chunk of await file.createReadStream()) parts.push(chunk);
		return Buffer.concat(parts);
	}
	const original = await download();
	async function open() {
		const [q] = await Promise.all([
			p.context().waitForEvent("page"),
			btn("出力作品を開く ↗").tap(),
		]);
		const frame = q.frameLocator("iframe");
		await expect(frame.locator("#title")).toBeVisible({ timeout: 15000 });
		expect(await q.evaluate(() => window.opener === null)).toBe(true);
		return { q, frame };
	}
	const { q, frame } = await open();
	expect(
		await frame.locator("#title").evaluate(() => {
			const blocked = (fn: () => unknown) => {
				try {
					fn();
					return false;
				} catch {
					return true;
				}
			};
			return [
				window.origin,
				blocked(() => parent.document),
				blocked(() => localStorage.length),
				blocked(() => indexedDB.open("tsuzuriniwa")),
			];
		}),
	).toEqual(["null", true, true, true]);
	await frame.locator("#title [data-list]").click();
	await frame.locator("#index [data-start]").first().click();
	await expect(frame.locator("#one")).toContainText("レオン");
	await expect(frame.locator("#one rt")).toHaveText("ほし");
	await expect(frame.locator("#one img")).toBeVisible();
	await expect(frame.locator("#one .dots")).toHaveText("光");
	await expect(frame.locator("#one .text")).toHaveCSS("font-size", "19px");
	await expect(frame.locator("#one .text")).toHaveCSS(
		"font-family",
		/綴り庭明朝/,
	);

	await frame.locator("#next").click();
	await frame.locator("#switch").click();
	await expect(frame.locator("#book")).toBeVisible();
	await expect
		.poll(() =>
			q.evaluate(() =>
				Object.entries(localStorage).some(
					([k, v]) =>
						k.startsWith("tsuzuri-preview:") &&
						JSON.parse(v).i === 1 &&
						JSON.parse(v).mode === "scroll",
				),
			),
		)
		.toBe(true);
	await q.close();
	await p.reload();
	await p.locator(".book .link").click();
	await tap("作品設定");
	await tap("ロゼ");
	await tap("‹ 章一覧");
	await tap("作品出力");
	await expect(p.getByText(/未反映/)).toBeVisible();
	expect((await download()).equals(original)).toBe(true);
	const again = await open();
	await expect(again.frame.locator("html")).toHaveCSS(
		"background-color",
		"rgb(248, 246, 239)",
	);
	await again.frame.locator("#resume").click();
	await expect(again.frame.locator("#location")).toContainText("2 / 3");
	await expect(again.frame.locator("#book")).toBeVisible();
	await again.frame.locator("#book .name").tap();
	await expect(again.frame.locator("#one .name")).toHaveText("レオン");
	await expect
		.poll(() =>
			again.q.evaluate(() =>
				Object.entries(localStorage).some(
					([k, v]) =>
						k.startsWith("tsuzuri-preview:") &&
						JSON.parse(v).i === 0 &&
						JSON.parse(v).mode === "page",
				),
			),
		)
		.toBe(true);
	await again.q.close();
	await tap("‹ 章一覧");
	await p.locator(".chapter-card .link").click();
	await p.locator("article .link").nth(1).click();
	await fill("本文", "改訂した文章");
	await tap("編集を閉じる");
	await tap("‹ 章一覧");
	await tap("作品出力");
	await expect(p.getByText(/未反映/)).toBeVisible();
	await p.route("**/fonts/NOTICE.txt", (r) => r.abort());
	await tap("HTMLを再生成する");
	await expect(p.getByText(/ライセンス/)).toBeVisible();
	expect((await download()).equals(original)).toBe(true);
	await p.unroute("**/fonts/NOTICE.txt");
	await tap("HTMLを再生成する");
	await expect(p.getByText(/未反映/)).toHaveCount(0, { timeout: 15000 });
	expect((await download()).toString().includes("改訂した文章")).toBe(true);
	const next = await open();
	await expect(next.frame.locator("html")).toHaveCSS(
		"background-color",
		"rgb(243, 229, 231)",
	);
	await next.frame.locator("#title [data-list]").click();
	await expect(next.frame.locator("#index [data-start]").first()).toHaveCSS(
		"color",
		"rgb(80, 50, 61)",
	);
	await next.frame.locator("#index [data-home]").click();
	await expect(next.frame.locator("#resume")).toBeHidden();
	await next.q.close();
	p.once("dialog", (d) => d.accept());
	await tap("生成済みHTMLを削除");
	await expect(btn("HTMLを生成する")).toBeEnabled();
	await expect(btn("HTMLをダウンロード")).toHaveCount(0);
	await tap("‹ 章一覧");
	await p.locator(".chapter-card .link").click();
	await expect(p.locator("article").nth(1)).toContainText("改訂した文章");
});

test("AT-OUT07 章単位の描画、2000件の高速ジャンプと読書位置、1件の中間章", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(180000);
	p.setDefaultTimeout(30000);
	const { create, tap, fill, paste } = ui(p);
	await create();
	await p.locator(".chapter-card .link").click();
	await paste("序文");
	await tap("‹ 章一覧");
	for (const name of ["長い章", "空章", "幕間", "終章"]) {
		await fill("章タイトル", name);
		await tap("章を作成");
		const card = p.locator(".chapter-card .link").filter({ hasText: name });
		await expect(card).toBeVisible();
		if (name === "空章") continue;
		await card.click();
		await paste(
			name === "長い章"
				? Array.from({ length: 2000 }, (_, i) =>
						i >= 980 && i <= 1020
							? `${i + 1}番${"長文".repeat(220)}`
							: `${i + 1}番`,
					).join("\n")
				: `${name}の本文`,
		);
		await tap("‹ 章一覧");
	}
	await tap("作品出力");
	const data = await output(p, "html");
	const q = await p.context().newPage();
	await q.setViewportSize({ width: 320, height: 650 });
	await q.route(`${url}jump.html`, (r) =>
		r.fulfill({ body: data, contentType: "text/html" }),
	);
	await q.goto(`${url}jump.html`);
	const button = (name: string) => q.getByRole("button", { name, exact: true });
	const pos = q.locator(".nav-position"),
		slider = q.getByRole("slider"),
		paper = q.locator("#paper"),
		location = q.locator("#location");
	const mark = () =>
		q.evaluate(() =>
			JSON.parse(
				Object.entries(localStorage).find(([key]) =>
					key.startsWith("tsuzuri-reader-v1:"),
				)?.[1] ?? "null",
			),
		);
	await button("最初から読む").tap();
	await expect(q.locator("#prev")).toBeDisabled();
	await expect(q.locator("#next small")).toHaveText("長い章");
	await q.locator("#next").tap();
	await expect(location).toHaveText("長い章　1 / 2000");
	await expect(q.locator("#prev")).toHaveText("前の章へ");
	await button("スクロール表示").tap();
	await expect(q.locator("#book .story")).toHaveCount(2000);
	await expect(pos).toContainText("1 / 2000");
	await expect(location).toHaveText("長い章");
	await expect(slider).toBeHidden();
	await expect(q.locator("#book .text").first()).toHaveCSS(
		"font-family",
		/綴り庭明朝/,
	);
	const width = await paper.evaluate((el) => el.clientWidth);
	await pos.tap();
	await expect(slider).toBeVisible();
	expect(await paper.evaluate((el) => el.clientWidth)).toBe(width);
	expect(await q.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	const box = await slider.boundingBox();
	if (!box) throw Error();
	const y = box.y + box.height / 2;
	const touch =
		browserName === "chromium" ? await q.context().newCDPSession(q) : null;
	if (touch) {
		await touch.send("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: box.x + 14, y }],
		});
		await touch.send("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: [{ x: box.x + box.width / 2, y }],
		});
	} else {
		await q.mouse.move(box.x + 14, y);
		await q.mouse.down();
		await q.mouse.move(box.x + box.width / 2, y, { steps: 16 });
	}
	const n = Number(await slider.inputValue());
	expect(Math.abs(n - 1000)).toBeLessThan(15);
	await expect(pos).toContainText(`${n} / 2000`);
	expect(await paper.evaluate((el) => el.scrollTop)).toBe(0);
	expect(await mark()).toEqual({ chapter: 1, i: 1, mode: "scroll" });
	const start = Date.now();
	if (touch) {
		await touch.send("Input.dispatchTouchEvent", {
			type: "touchEnd",
			touchPoints: [],
		});
		await touch.detach();
	} else await q.mouse.up();
	await expect(q.locator("#book .story").nth(n - 1)).toBeInViewport();
	console.log(
		"AT-OUT07",
		browserName,
		"release to visible",
		Date.now() - start,
		"ms",
	);
	expect(await mark()).toEqual({ chapter: 1, i: n, mode: "scroll" });
	await q.reload();
	await button("続きから読む").tap();
	await expect(pos).toContainText(`${n} / 2000`);
	await expect(slider).toBeHidden();
	await expect(q.locator("#book .story").nth(n - 1)).toBeInViewport();
	await pos.tap();
	await button("末尾へ").tap();
	await expect(pos).toContainText("2000 / 2000");
	const forward = q.locator("#book .chapter-link").last();
	await expect(forward).toContainText("幕間");
	await expect(forward).toBeInViewport({ ratio: 0.98 });
	await pos.tap();
	await expect(slider).toBeHidden();
	await button("先頭へ").tap();
	await expect(q.locator("#book .chapter-link").first()).toBeInViewport();
	await paper.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect(pos).toContainText("2000 / 2000");
	await forward.tap();
	await expect(location).toHaveText("幕間　1 / 1");
	await expect(q.locator("#jump")).toBeHidden();
	await expect(q.locator("#book .story")).toHaveCount(1);
	expect(await mark()).toEqual({ chapter: 3, i: 2001, mode: "scroll" });
	await q.locator("#book .chapter-link").first().tap();
	await expect(pos).toContainText("1 / 2000");
	await button("末尾へ").tap();
	await button("ページ表示").tap();
	await expect(location).toHaveText("長い章　2000 / 2000");
	await expect(q.locator("#jump")).toBeHidden();
	await q.locator("#next").tap();
	await expect(location).toHaveText("幕間　1 / 1");
	await expect(q.locator("#prev")).toHaveText("前の章へ");
	await expect(q.locator("#next")).toContainText("次の章へ");
	await expect(q.locator("#next small")).toHaveText("終章");
	await q.locator("#prev").tap();
	await expect(q.locator("#one .text")).toHaveText("2000番");
	await q.locator("#next").tap();
	await q.locator("#next").tap();
	await expect(location).toHaveText("終章　1 / 1");
	await button("スクロール表示").tap();
	await q.locator(".end button").tap();
	await expect(q.locator("#title")).toBeVisible();
	await q.close();
});

test("AT-REL01 汎用MIMEのPNGを登録してZIPで復元できる", async ({ page: p }) => {
	const { create, tap } = ui(p);
	await p.goto(url);
	await create();
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.locator("input[type=file]").setInputFiles({
		name: "dummy.png",
		mimeType: "application/octet-stream",
		buffer: Buffer.from(
			await p.evaluate(
				() => document.createElement("canvas").toDataURL().split(",")[1],
			),
			"base64",
		),
	});
	await tap("1 × 1");
	await tap("画像を登録");
	await expect(p.getByText(/1件の画像を登録しました/)).toBeVisible();
	await p.reload();
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await tap("ZIPを作成");
	await expect(p.getByRole("status")).toContainText("作成しました");
	const [download] = await Promise.all([
		p.waitForEvent("download"),
		tap("ZIPを保存"),
	]);
	await p.getByLabel("復元するZIP").setInputFiles(await download.path());
	await tap("新しい作品として復元");
	await expect(p.getByRole("status")).toContainText("1作品を新しく追加");
	await expect(p.locator("article")).toHaveCount(2);
});

test("AT-F24 320px 階層・ID更新・新規の混在・絞り込みと一括保存", async ({
	page: p,
}) => {
	test.setTimeout(100000);
	await p.setViewportSize({ width: 320, height: 720 });
	const { create, tap, people, btn, fill } = ui(p);
	await create();
	await people();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).tap();
	const parent = p.getByLabel("親カテゴリ", { exact: true });
	for (const name of ["普段着", "戦闘服"]) {
		await parent.selectOption("");
		await fill("表情カテゴリ名", name);
		await tap("カテゴリ追加");
		await parent.selectOption({ label: name });
		await fill("表情カテゴリ名", "通常");
		await tap("子カテゴリ追加");
	}
	await fill("表情カテゴリ名", "特殊");
	await tap("子カテゴリ追加");
	await expect(
		p
			.getByRole("group", { name: "戦闘服の子カテゴリ" })
			.getByRole("button", { name: "表情カテゴリを並べ替え" })
			.first(),
	).toBeEnabled();
	await p
		.getByRole("group", { name: "戦闘服の子カテゴリ" })
		.getByRole("button", { name: "表情カテゴリを並べ替え" })
		.first()
		.press("ArrowDown");
	const filter = p.getByLabel("表情絞り込み");
	await expect(filter.locator("option")).toHaveText([
		"全カテゴリ",
		"未分類",
		"普段着",
		"普段着 / 通常",
		"戦闘服",
		"戦闘服 / 特殊",
		"戦闘服 / 通常",
	]);
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().tap();
	const cat = p.getByLabel("表情カテゴリ", { exact: true }),
		name = p.getByPlaceholder("表情名"),
		cell = (i: number) => p.locator(".grid button").nth(i);
	await cat.selectOption({ label: "普段着 / 通常" });
	await expect(p.getByRole("status")).toHaveText("未保存");
	await tap("1件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await expect(name).toHaveValue("通常");
	await cell(1).tap();
	await expect(cat).toHaveValue("");
	await name.fill("微笑");
	await cell(2).tap();
	await expect(cat.locator("option:checked")).toHaveText("普段着 / 通常");
	await name.fill("笑顔");
	await tap("カテゴリ一括設定");
	await tap("全選択");
	await expect(btn("3件に適用")).toBeEnabled();
	await cell(0).tap();
	await p
		.getByLabel("一括設定するカテゴリ")
		.selectOption({ label: "戦闘服 / 通常" });
	await tap("2件に適用");
	await fault(p, true);
	await tap("2件を保存する");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(name).toHaveValue("笑顔");
	await fault(p, false);
	await tap("再試行");
	await expect(p.locator(".grid [data-state=登録済み]")).toHaveCount(3);
	await tap("別表情を追加");
	await cat.selectOption({ label: "戦闘服" });
	await name.fill("笑顔");
	await tap("表情を登録");
	await expect(p.getByLabel("編集対象").locator("option")).toHaveCount(2);
	await p.getByLabel("編集対象").selectOption({ index: 0 });
	await expect(btn("変更を保存する")).toBeDisabled();
	await expect(cat.locator("option:checked")).toHaveText("戦闘服 / 通常");
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("表情");
	const list = p.locator(".face-list .portrait");
	await filter.selectOption({ label: "戦闘服" });
	await expect(list).toHaveCount(3);
	await filter.selectOption({ label: "戦闘服 / 通常" });
	await expect(list).toHaveCount(2);
	await filter.selectOption({ label: "戦闘服" });
	await fill("表情検索", "笑顔");
	await tap("カテゴリ一括設定");
	await tap("全選択");
	await tap("2件に一括保存");
	await expect(p.getByRole("alert")).toContainText("笑顔");
	await expect(p.getByRole("alert")).toContainText("未分類");
	await tap("閉じる");
	await tap("選択解除");
	await expect(btn("0件に一括保存")).toBeDisabled();
	await filter.selectOption({ label: "戦闘服 / 通常" });
	await tap("全選択");
	await tap("1件に一括保存");
	await expect(list).toHaveCount(0);
	await filter.selectOption("");
	await expect(list).toHaveCount(1);
	await p.reload();
	await p.locator(".book .link").click();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await filter.selectOption({ label: "戦闘服" });
	await expect(list).toHaveCount(2);
	await filter.selectOption({ label: "普段着" });
	await expect(btn("通常を編集")).toBeVisible();
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
});

test("AT-F25 子カテゴリ付き配置と既存IDに紐付くブロック、選択画面と読者表示", async ({
	page: p,
}) => {
	const { create, people, paste, face, tap, fill, btn } = ui(p);
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	await paste("「星の庭」");
	await p.locator("article .link").click();
	await face("通常");
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	await fill("表情カテゴリ名", "普段着");
	await tap("カテゴリ追加");
	await p
		.getByLabel("親カテゴリ", { exact: true })
		.selectOption({ label: "普段着" });
	await fill("表情カテゴリ名", "朝");
	await tap("子カテゴリ追加");
	await tap("‹ 管理メニュー");
	await tap("元画像");
	await p.locator(".image-row").first().click();
	const cat = p.getByLabel("表情カテゴリ", { exact: true });
	await cat.selectOption({ label: "普段着 / 朝" });
	await tap("1件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await p.getByPlaceholder("表情名").fill("朝の顔");
	await tap("1件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await p.getByText("表情配置プリセット", { exact: true }).click();
	await fill("プリセット名", "朝の配置");
	await tap("プリセットを保存");
	await expect(btn("「朝の配置」を更新")).toBeVisible();
	await tap("プリセットを読み込む");
	await expect(cat.locator("option:checked")).toHaveText("普段着 / 朝");
	await expect(p.getByText("別表情として追加します")).toBeVisible();
	await p.getByPlaceholder("表情名").fill("朝の顔・差分");
	await tap("「朝の顔」の更新に切替");
	await tap("このマスだけ保存");
	await expect(btn("表情を登録")).toBeEnabled();
	await p.locator(".grid button").nth(1).tap();
	await tap("このマスの変更を取消");
	await tap("‹ 元画像");
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await p.reload();
	await tap("続きから編集");
	await tap("顔グラ変更");
	await p.getByLabel("表情絞り込み").selectOption({ label: "普段着" });
	await expect(btn("朝の顔・差分")).toHaveAttribute("aria-pressed", "true");
	await expect(btn("笑顔")).toHaveCount(0);
	await p.getByLabel("子カテゴリ絞り込み").selectOption({ label: "朝" });
	await expect(btn("朝の顔・差分")).toBeVisible();
	await tap("キャンセル");
	await tap("読者画面");
	await expect(p.locator(".paper .portrait")).toBeVisible();
	await expect(p.locator(".paper")).toContainText("星の庭");
});

test("AT-F28 元画像一覧から改名、旧名再利用、一括交換、再開後も元の顔グラを表示", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 720 });
	const { create, tap, people, paste, face, btn } = ui(p);
	await create();
	await people();
	await p.locator(".chapter-card .link").click();
	await paste("「星空」");
	await p.locator("article .link").click();
	await face("通常");
	await tap("‹ 章一覧");
	await tap("人物・顔グラ管理");
	await tap("元画像");
	const image = p.locator(".image-row").first();
	await image.click();
	const name = p.getByPlaceholder("表情名");
	const cell = (n: number) => p.locator(".grid button").nth(n);
	await expect(name).toHaveValue("通常");
	await name.fill("微笑");
	await tap("1件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await cell(2).tap();
	await name.fill("通常");
	await tap("表情を登録");
	await expect(btn("変更を保存する")).toBeDisabled();
	await cell(0).tap();
	await name.fill("通常");
	await tap("1件を保存する");
	await expect(p.getByRole("alert")).toContainText("同名");
	await expect(name).toHaveValue("通常");
	await cell(2).tap();
	await name.fill("微笑");
	await tap("2件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await cell(0).tap();
	await name.fill("朝");
	await cell(3).tap();
	await name.fill("通常");
	await tap("2件を保存する");
	await expect(btn("変更を保存する")).toBeDisabled();
	await tap("‹ 元画像");
	await expect(image).toContainText("4/8");
	await p.reload();
	await tap("続きから編集");
	await tap("顔グラ変更");
	await expect(btn("朝")).toHaveAttribute("aria-pressed", "true");
	await expect(btn("通常")).toHaveAttribute("aria-pressed", "false");
	await expect(btn("微笑")).toHaveCount(1);
});

test("AT-F29 320px カテゴリ階層一覧、改名、所属と削除、使用中の保護", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 740 });
	const { create, people, tap, fill, btn } = ui(p);
	await create();
	await people();
	await tap("人物・顔グラ管理");
	await tap("人物");
	await p.getByText("人物カテゴリの管理", { exact: true }).click();
	await tap("人物カテゴリ「主人公」を編集");
	await expect(p.getByText(/人物が使用中/)).toBeVisible();
	await expect(btn("カテゴリを削除")).toHaveCount(0);
	await fill("変更後のカテゴリ名", "旅人");
	await tap("カテゴリを保存");
	await expect(p.locator(".person-row")).toContainText("旅人");
	await fill("人物カテゴリ名", "仮");
	await tap("カテゴリ追加");
	await tap("人物カテゴリ「仮」を編集");
	p.once("dialog", (d) => d.dismiss());
	await tap("カテゴリを削除");
	await expect(btn("カテゴリを削除")).toBeVisible();
	p.once("dialog", (d) => d.accept());
	await tap("カテゴリを削除");
	await expect(p.getByLabel("人物絞り込み").locator("option")).toHaveText([
		"全カテゴリ",
		"未分類",
		"旅人",
	]);
	await tap("‹ 管理メニュー");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).click();
	for (const n of ["普段着", "戦闘服"]) {
		await fill("表情カテゴリ名", n);
		await tap("カテゴリ追加");
	}
	await p
		.getByLabel("親カテゴリ", { exact: true })
		.selectOption({ label: "普段着" });
	await fill("表情カテゴリ名", "通常");
	await tap("子カテゴリ追加");
	await tap("表情カテゴリ「普段着」を編集");
	await expect(p.getByText(/子カテゴリがあります/)).toBeVisible();
	await tap("キャンセル");
	await tap("表情カテゴリ「普段着 / 通常」を編集");
	await fill("変更後のカテゴリ名", "朝");
	await p.getByLabel("カテゴリの所属").selectOption({ label: "戦闘服の子" });
	expect(
		await p.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
	await tap("カテゴリを保存");
	await expect(btn("表情カテゴリ「戦闘服 / 朝」を編集")).toBeVisible();
	await tap("表情カテゴリ「普段着」を編集");
	p.once("dialog", (d) => d.accept());
	await tap("カテゴリを削除");
	await expect(p.getByLabel("表情絞り込み").locator("option")).toHaveText([
		"全カテゴリ",
		"未分類",
		"戦闘服",
		"戦闘服 / 朝",
	]);
});

test("AT-THEME01 4配色の保存と組版、設定・読者・編集の分離", async ({
	page: p,
}) => {
	const { create, tap, btn, paste } = ui(p);
	await p.setViewportSize({ width: 320, height: 740 });
	await create();
	await tap("作品設定");
	await expect(btn("標準")).toHaveAttribute("aria-pressed", "true");
	await expect(p.locator(".reading-example .text").first()).toHaveCSS(
		"font-family",
		/綴り庭明朝/,
	);
	const sample = ".reading-example .story:last-child";
	const original = await readingLayout(p, sample);
	const height = await p.locator(sample).evaluate((e) => e.clientHeight);
	for (const [label, ink, name] of [
		["ワインナイト", "rgb(243, 228, 230)", "rgb(220, 164, 175)"],
		["ロゼ", "rgb(80, 50, 61)", "rgb(147, 75, 97)"],
		["標準", "rgb(35, 61, 64)", "rgb(25, 70, 71)"],
		["ノワール", "rgb(234, 230, 223)", "rgb(209, 183, 140)"],
	]) {
		await tap(label);
		await expect(btn(label)).toHaveAttribute("aria-pressed", "true");
		await expect(p.getByRole("status")).toHaveText("保存済み");
		for (const row of await p.locator(".reading-example .text").all())
			await expect(row).toHaveCSS("color", ink);
		await expect(p.locator(".reading-example .name")).toHaveCSS("color", name);
		await expect(p.locator("html")).toHaveCSS(
			"background-color",
			"rgb(248, 246, 239)",
		);
		expect(await readingLayout(p, sample)).toEqual(original);
		expect(await p.locator(sample).evaluate((e) => e.clientHeight)).toBe(
			height,
		);
		expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
			320,
		);
	}
	await p.reload();
	await p.locator(".book .link").click();
	await tap("作品設定");
	await expect(btn("ノワール")).toHaveAttribute("aria-pressed", "true");
	await tap("‹ 章一覧");
	await p.locator(".chapter-card .link").click();
	await paste("夜の庭\n「星だ」");
	const card = p.locator("article").first();
	const before = await card.evaluate(
		(e) => getComputedStyle(e).backgroundColor,
	);
	await tap("読者画面");
	await expect(p.locator("html")).toHaveCSS(
		"background-color",
		"rgb(24, 28, 34)",
	);
	await expect(p.locator(".reader .primary")).toHaveCSS(
		"background-color",
		"rgb(56, 62, 72)",
	);
	await tap("スクロール表示");
	await expect(p.locator(".paper .text").last()).toHaveCSS(
		"color",
		"rgb(234, 230, 223)",
	);
	await tap("‹ 編集に戻る");
	await expect(card).toHaveCSS("background-color", before);
	await expect(p.locator("html")).toHaveCSS(
		"background-color",
		"rgb(248, 246, 239)",
	);
});

test("AT-UI05 作品棚だけに保存案内を表示し、共通ページは別タブで開く", async ({
	page: p,
	context,
}) => {
	const href = "https://cerulean-first-rise.github.io/privacy/";
	const notice = p.getByRole("region", { name: "データの保存について" });
	const link = notice.getByRole("link", {
		name: "データの保存について詳しく知る",
		exact: true,
	});
	await context.route(href, (r) =>
		r.fulfill({ contentType: "text/html", body: "<title>保存案内</title>" }),
	);
	await expect(notice.locator("strong")).toHaveText(
		"あなたの創作は、あなただけのもの。",
	);
	await expect(notice.locator("p")).toHaveText(
		"作成したデータは運営者に送信されず、お使いの端末に保存されます。大切なデータは、こまめにバックアップしましょう。",
	);
	for (const width of [320, 390]) {
		await p.setViewportSize({ width, height: 740 });
		await expect(link).toBeInViewport();
		expect(
			await link.evaluate((a) => a.getBoundingClientRect().height),
		).toBeGreaterThanOrEqual(44);
		expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
			width,
		);
	}
	await expect(link).toHaveAttribute("href", href);
	const [info] = await Promise.all([context.waitForEvent("page"), link.tap()]);
	await expect(info).toHaveURL(href);
	expect(
		await info.evaluate(
			() => window.opener === null && document.referrer === "",
		),
	).toBe(true);
	await info.close();
	const { create, tap, paste } = ui(p);
	await create();
	await expect(notice).toHaveCount(0);
	await p.locator(".chapter-card .link").click();
	await paste("静かな庭。");
	await expect(notice).toHaveCount(0);
	await tap("読者画面");
	await expect(p.locator(".reader")).toBeVisible();
	await expect(notice).toHaveCount(0);
	await tap("‹ 編集に戻る");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await expect(notice).toBeVisible();
});

test("AT-F31 子があるときだけ複製を表示し、重複回避・直後の順・独立した改名・再読込を確認", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 740 });
	const { create, tap, fill, btn } = ui(p);
	await create();
	async function manage() {
		await tap("人物・顔グラ管理");
		await tap("表情");
		await p.getByText("表情カテゴリの管理", { exact: true }).click();
	}
	await manage();
	const edit = (name: string) => tap(`表情カテゴリ「${name}」を編集`);
	for (const n of ["普段着", "戦闘服"]) {
		await fill("表情カテゴリ名", n);
		await tap("カテゴリ追加");
	}
	await p
		.getByLabel("親カテゴリ", { exact: true })
		.selectOption({ label: "普段着" });
	for (const n of ["喜び", "通常"]) {
		await fill("表情カテゴリ名", n);
		await tap("子カテゴリ追加");
	}
	await expect(btn("複製")).toHaveCount(0);
	await edit("普段着 / 喜び");
	await expect(btn("複製")).toHaveCount(0);
	await tap("キャンセル");
	for (const suffix of ["", "2", "3"]) {
		await edit("普段着");
		await tap("複製");
		await expect(
			btn(`表情カテゴリ「普段着（コピー${suffix}） / 通常」を編集`),
		).toBeVisible();
	}
	await edit("普段着（コピー） / 喜び");
	await fill("変更後のカテゴリ名", "笑顔");
	await tap("カテゴリを保存");
	await expect(
		btn("表情カテゴリ「普段着（コピー） / 笑顔」を編集"),
	).toBeVisible();
	await p.reload();
	await p.locator(".book .link").click();
	await manage();
	const list = p.getByLabel("表情絞り込み").locator("option");
	await expect(list).toHaveText([
		"全カテゴリ",
		"未分類",
		"普段着",
		"普段着 / 喜び",
		"普段着 / 通常",
		...["3", "2", ""].flatMap((suffix) => {
			const root = `普段着（コピー${suffix}）`;
			return [root, `${root} / ${suffix ? "喜び" : "笑顔"}`, `${root} / 通常`];
		}),
		"戦闘服",
	]);
	await edit("戦闘服");
	await expect(btn("複製")).toHaveCount(0);
	await tap("キャンセル");
	await edit("普段着");
	await fill("変更後のカテゴリ名", "仮");
	await expect(btn("複製")).toBeDisabled();
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
});

test("AT-F33 孫を追加・折りたたみ・並べ替え・複製し、顔グラを段階的に選ぶ", async ({
	page: p,
}) => {
	test.setTimeout(100000);
	await p.setViewportSize({ width: 320, height: 740 });
	const { create, tap, people, fill, btn, paste } = ui(p);
	await create();
	await people();
	await tap("人物・顔グラ管理");
	await tap("表情");
	await p.getByText("表情カテゴリの管理", { exact: true }).tap();
	const parent = p.getByLabel("親カテゴリ", { exact: true });
	for (const [name, owner] of [
		["旅装", ""],
		["礼服", ""],
		["晴天", "旅装"],
		["雨天", "旅装"],
		["昼", "旅装 / 晴天"],
		["朝", "旅装 / 晴天"],
	]) {
		if (owner) await parent.selectOption({ label: owner });
		await fill("表情カテゴリ名", name);
		await tap(
			owner.includes("/")
				? "孫カテゴリ追加"
				: owner
					? "子カテゴリ追加"
					: "カテゴリ追加",
		);
	}
	await expect(parent.locator("option")).toHaveText([
		"親カテゴリを管理",
		"旅装",
		"旅装 / 晴天",
		"旅装 / 雨天",
		"礼服",
	]);
	await tap("旅装 / 晴天を折りたたむ");
	await expect(btn("表情カテゴリ「旅装 / 晴天 / 昼」を編集")).toHaveCount(0);
	await tap("旅装 / 晴天を展開する");
	await p
		.getByRole("group", { name: "旅装 / 晴天の子カテゴリ" })
		.getByRole("button", { name: "表情カテゴリを並べ替え" })
		.first()
		.press("ArrowDown");
	await tap("表情カテゴリ「旅装」を編集");
	await tap("複製");
	const filter = p.getByLabel("表情絞り込み");
	await expect(filter.locator("option")).toHaveText([
		"全カテゴリ",
		"未分類",
		...["旅装", "旅装（コピー）"].flatMap((root) => [
			root,
			`${root} / 晴天`,
			`${root} / 晴天 / 朝`,
			`${root} / 晴天 / 昼`,
			`${root} / 雨天`,
		]),
		"礼服",
	]);
	await p.getByText("表情カテゴリの管理", { exact: true }).tap();
	await tap("カテゴリ一括設定");
	await p.locator(".bulk-choice").first().tap();
	await p
		.getByLabel("一括設定するカテゴリ")
		.selectOption({ label: "旅装 / 晴天 / 朝" });
	await tap("1件に一括保存");
	await filter.selectOption({ label: "旅装" });
	await expect(btn("通常を編集")).toBeVisible();
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await p.reload();
	await p.locator(".book .link").click();
	await p.locator(".chapter-card .link").click();
	await paste("「おはよう」");
	await p.locator("article .link").click();
	await tap("＋ 顔グラ未設定");
	await filter.selectOption({ label: "旅装" });
	const child = p.getByLabel("子カテゴリ絞り込み"),
		leaf = p.getByLabel("孫カテゴリ絞り込み");
	await expect(btn("通常")).toBeVisible();
	await expect(btn("笑顔")).toHaveCount(0);
	await child.selectOption({ label: "晴天" });
	await expect(btn("通常")).toBeVisible();
	await leaf.selectOption({ label: "昼" });
	await expect(btn("通常")).toHaveCount(0);
	await leaf.selectOption({ label: "朝" });
	await btn("通常").tap();
	await expect(p.locator(".sheet .reading .portrait")).toBeVisible();
	expect(
		await p.locator(".sheet").evaluate((e) => e.scrollWidth - e.clientWidth),
	).toBe(0);
	await child.selectOption({ label: "雨天" });
	await expect(leaf).toHaveCount(0);
	await filter.selectOption({ label: "礼服" });
	await expect(child).toHaveCount(0);
	await filter.selectOption({ label: "未分類" });
	await expect(btn("笑顔")).toBeVisible();
});

test("AT-F35 320pxで枝を昇格、一括移動を取消・保存失敗・再試行し、再読込", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await p.setViewportSize({ width: 320, height: 740 });
	const { create, tap, fill, btn } = ui(p);
	await create();
	async function manage() {
		await tap("人物・顔グラ管理");
		await tap("表情");
		await p.getByText("表情カテゴリの管理", { exact: true }).tap();
	}
	await manage();
	const parent = p.getByLabel("親カテゴリ", { exact: true });
	for (const [name, owner] of [
		["夏", ""],
		["冬", ""],
		["晴", "夏"],
		["雨", "夏"],
		["朝", "夏 / 晴"],
		["雪", "冬"],
	]) {
		if (owner) await parent.selectOption({ label: owner });
		await fill("表情カテゴリ名", name);
		await tap(
			owner.includes("/")
				? "孫カテゴリ追加"
				: owner
					? "子カテゴリ追加"
					: "カテゴリ追加",
		);
	}
	await tap("表情カテゴリ「夏」を編集");
	await expect(p.getByLabel("カテゴリの所属")).toBeDisabled();
	await tap("キャンセル");
	await tap("表情カテゴリ「夏 / 晴」を編集");
	await p.getByLabel("カテゴリの所属").selectOption("");
	await tap("カテゴリを保存");
	const order = p.getByLabel("表情絞り込み").locator("option");
	await expect(order).toHaveText([
		"全カテゴリ",
		"未分類",
		"夏",
		"夏 / 雨",
		"冬",
		"冬 / 雪",
		"晴",
		"晴 / 朝",
	]);
	const check = (path: string) =>
		p.getByRole("checkbox", { name: `${path}を選択`, exact: true });
	await tap("一括移動");
	await check("晴").check();
	await tap("キャンセル");
	await tap("一括移動");
	await expect(check("晴")).not.toBeChecked();
	for (const path of ["晴 / 朝", "晴", "夏 / 雨"]) await check(path).check();
	const dest = p.getByLabel("移動先", { exact: true });
	await expect(dest.locator("option")).toHaveText([
		"移動先を選択",
		"最上位（親カテゴリ）",
		"夏",
		"冬",
	]);
	await dest.selectOption({ label: "冬" });
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	await fault(p, true);
	await tap("配下を含む3件を移動");
	await expect(p.getByRole("alert")).toBeVisible();
	await expect(check("晴 / 朝")).toBeChecked();
	await fault(p, false);
	await tap("再試行");
	await expect(btn("表情カテゴリ「冬 / 晴 / 朝」を編集")).toBeVisible();
	await p.reload();
	await p.locator(".book .link").click();
	await manage();
	await expect(order).toHaveText([
		"全カテゴリ",
		"未分類",
		"夏",
		"冬",
		"冬 / 雪",
		"冬 / 雨",
		"冬 / 晴",
		"冬 / 晴 / 朝",
	]);
});

test("AT-F37 320pxで中間階層の枝を複製し、同じ親の直後に保存する", async ({
	page: p,
}) => {
	await p.setViewportSize({ width: 320, height: 740 });
	const { create, tap, fill, btn } = ui(p);
	async function manage() {
		await tap("人物・顔グラ管理");
		await tap("表情");
		await p.getByText("表情カテゴリの管理", { exact: true }).tap();
	}
	await create();
	await manage();
	const parent = p.getByLabel("親カテゴリ", { exact: true });
	for (const [name, owner] of [
		["旅装", ""],
		["私服", ""],
		["晴", "旅装"],
		["雨", "旅装"],
		["昼", "旅装 / 晴"],
		["朝", "旅装 / 晴"],
	]) {
		if (owner) await parent.selectOption({ label: owner });
		await fill("表情カテゴリ名", name);
		await tap(
			owner.includes("/")
				? "孫カテゴリ追加"
				: owner
					? "子カテゴリ追加"
					: "カテゴリ追加",
		);
	}
	const edit = (name: string) => tap(`表情カテゴリ「${name}」を編集`);
	await edit("旅装 / 晴 / 朝");
	await expect(btn("複製")).toHaveCount(0);
	await tap("キャンセル");
	await edit("旅装 / 晴");
	const dest = p.getByLabel("カテゴリの所属");
	await dest.selectOption({ label: "私服の子" });
	await expect(btn("複製")).toBeDisabled();
	await dest.selectOption({ label: "旅装の子" });
	await tap("複製");
	await expect(
		btn("表情カテゴリ「旅装 / 晴（コピー） / 朝」を編集"),
	).toBeVisible();
	await edit("旅装 / 晴");
	await tap("複製");
	await expect(
		btn("表情カテゴリ「旅装 / 晴（コピー2） / 昼」を編集"),
	).toBeVisible();
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	await p.reload();
	await p.locator(".book .link").click();
	await manage();
	await expect(p.getByLabel("表情絞り込み").locator("option")).toHaveText([
		"全カテゴリ",
		"未分類",
		"旅装",
		...["晴", "晴（コピー2）", "晴（コピー）"].flatMap((n) => [
			`旅装 / ${n}`,
			`旅装 / ${n} / 昼`,
			`旅装 / ${n} / 朝`,
		]),
		"旅装 / 雨",
		"私服",
	]);
});
