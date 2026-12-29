import { createHash } from "node:crypto";
import { chromium, webkit, expect } from "@playwright/test";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const source = await readFile("dist-local/tsuzuriniwa.html", "utf8");
const raw = "「　｜光《ひかり》と《《庭》》」";
for (const engine of [chromium, webkit]) {
	const dir = await mkdtemp(resolve("test-results-local-"));
	const file = resolve(dir, "tsuzuriniwa.html");
	const url = pathToFileURL(file).href;
	const profile = resolve(dir, "profile");
	const unexpected = [];
	async function run(work, profileDir = profile, entry = url) {
		const ctx = await engine.launchPersistentContext(profileDir, {
			offline: true,
			acceptDownloads: true,
			viewport: { width: 375, height: 812 },
		});
		const p = ctx.pages()[0] ?? (await ctx.newPage());
		ctx.on("request", (r) => {
			if (
				![entry, "about:blank"].includes(r.url()) &&
				!/^(blob|data):/.test(r.url())
			)
				unexpected.push(r.url().slice(0, 100));
		});
		p.on("pageerror", (e) => unexpected.push(e.message.slice(0, 120)));
		p.on("console", (m) => {
			if (m.type() === "error") console.error(m.text().slice(0, 170));
		});
		p.setDefaultTimeout(10000);
		const btn = (name) => p.getByRole("button", { name, exact: true });
		const tap = (name) => btn(name).first().click();
		async function save(button, name) {
			const [download] = await Promise.all([
				p.waitForEvent("download"),
				tap(button),
			]);
			await download.saveAs(resolve(dir, name));
			const bytes = await readFile(resolve(dir, name));
			console.log(engine.name(), name, bytes.length);
			await tap("共有");
			await expect(
				p.getByText("保存先でファイルを確認してください。"),
			).toBeVisible();
			const result = await p.evaluate(async () => {
				const file = window.lastFile;
				const digest = await crypto.subtle.digest(
					"SHA-256",
					await file.arrayBuffer(),
				);
				return [file.name, file.type, Array.from(new Uint8Array(digest))];
			});
			expect(result).toEqual([
				download.suggestedFilename(),
				name.endsWith(".zip") ? "application/zip" : "text/html",
				Array.from(createHash("sha256").update(bytes).digest()),
			]);
		}
		try {
			await p.goto(entry);
			await expect(p.getByPlaceholder("作品タイトル")).toBeVisible();
			await work({ p, tap, btn, save });
			expect(unexpected).toEqual([]);
		} catch (e) {
			console.log(
				engine.name(),
				unexpected,
				(await p.locator("body").innerText()).slice(0, 380),
			);
			throw e;
		} finally {
			await ctx.close();
		}
	}
	try {
		await writeFile(file, source);
		await run(async ({ p, tap, btn, save }) => {
			expect(
				await p.evaluate(async () =>
					Promise.all(
						["綴り庭明朝", "綴り庭ゴシック"].map(
							async (f) =>
								(await document.fonts.load(`19px "${f}"`, "庭A")).length,
						),
					),
				),
			).toEqual([2, 2]);
			// Observe the real file context before injecting a share mock. Never open a system target.
			console.log(
				engine.name(),
				"file API",
				await p.evaluate(() => ({
					secure: window.isSecureContext,
					share: typeof navigator.share,
					canShare: typeof navigator.canShare,
				})),
			);
			await p.evaluate(() => {
				Object.defineProperties(navigator, {
					canShare: {
						value: ({ files }) =>
							files?.length === 1 && files[0] instanceof File,
					},
					share: {
						value: async ({ files }) => {
							window.lastFile = files[0];
						},
					},
				});
			});
			await p.getByPlaceholder("作品タイトル").fill("合成作品・星の庭");
			await tap("＋ 作品を作成");
			await tap("‹ 章一覧");
			await tap("作品設定");
			await p.getByAltText("サンプル顔グラ").evaluate((img) => img.decode());
			await tap("ロゼ");
			await tap("ゴシック体");
			await expect(btn("ゴシック体")).toHaveAttribute("aria-pressed", "true");
			await tap("‹ 章一覧");
			await tap("人物・顔グラ管理");
			await tap("人物");
			await tap("＋ 人物を追加");
			await p.getByLabel("人物名（管理用）", { exact: true }).fill("レオン");
			await tap("人物を登録");
			await tap("‹ 管理メニュー");
			await tap("元画像");
			await tap("＋ 画像を追加");
			const data = await p.evaluate(() => {
				const c = document.createElement("canvas");
				c.width = 128;
				c.height = 64;
				c.getContext("2d").fillRect(0, 0, 32, 32);
				return c.toDataURL().split(",")[1];
			});
			await p.getByLabel("画像ファイル").setInputFiles({
				name: "test.png",
				mimeType: "image/png",
				buffer: Buffer.from(data, "base64"),
			});
			await tap("画像を登録");
			await tap("元画像一覧へ");
			await p.locator(".image-row").first().click();
			await p.getByPlaceholder("表情名").fill("通常");
			await tap("表情を登録");
			await expect(p.getByRole("status")).toHaveText("保存済み");
			await tap("‹ 元画像");
			await tap("‹ 管理メニュー");
			await tap("‹ 章一覧");
			await p.locator(".chapter-card .link").first().click();
			await p.getByLabel("原稿", { exact: true }).fill(`${raw}\n続き`);
			await tap("ブロック化");
			await p.locator("article .link").first().click();
			await tap("＋ 顔グラ未設定");
			await tap("通常");
			await tap("完了");
			await p.getByLabel("本文", { exact: true }).fill(`${raw}追記`);
			await tap("編集を閉じる");
			await tap("‹ 章一覧");
			await tap("作品出力");
			await tap("HTMLを生成する");
			await expect(btn("HTMLをダウンロード")).toBeEnabled({ timeout: 20000 });
			await save("HTMLをダウンロード", "reader.html");
			await tap("出力作品を開く");
			const frame = p.frameLocator("dialog iframe");
			await expect(frame.locator("#title")).toBeVisible();
			await expect(frame.locator("html")).toHaveAttribute("data-theme", "rose");
			expect(
				await frame.locator("#title").evaluate(() => {
					try {
						return parent.document.title;
					} catch {
						return window.origin;
					}
				}),
			).toBe("null");
			await frame.getByText("最初から読む").click();
			await expect(frame.locator("#one rt")).toHaveText("ひかり");
			await expect(frame.locator("#one img")).toBeVisible();
			await expect(frame.locator("#one .text")).toHaveCSS(
				"font-family",
				/綴り庭ゴシック/,
			);
			await frame.locator("#next").click();
			await expect(frame.locator("#one")).toContainText("続き");
			await tap("プレビューを閉じる");
			await tap("出力作品を開く");
			await frame.locator("#resume").click();
			await expect(frame.locator("#one")).toContainText("続き");
			await tap("プレビューを閉じる");
			await p.getByLabel("出力形式").selectOption("zip");
			await tap("作品を出力");
			await save("ファイルを保存", "web.zip");
			await tap("‹ 章一覧");
			await tap("‹ 作品棚");
			await p.getByText("バックアップ・復元", { exact: true }).click();
			await tap("ZIPを作成");
			await save("ZIPを保存", "backup.zip");
		});
		async function check({ p, tap }) {
			await expect(p.locator(".book")).toHaveCount(1);
			await tap("続きから編集");
			await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
				`${raw}追記`,
			);
			await expect(
				p.getByRole("button", { name: "顔グラ変更", exact: true }),
			).toBeVisible();
		}
		await run(check);
		console.log(engine.name(), "restart ok");
		await rm(file);
		await writeFile(file, source.replace("<title>", "<title>更新試験 "));
		await run(async (ui) => {
			await check(ui);
			await expect(ui.p).toHaveTitle(/更新試験/);
		});
		const moved = resolve(dir, "another.html");
		await writeFile(moved, source);
		await run(
			async ({ p }) => {
				await p.locator(".book, .empty, main").first().waitFor();
				await expect(p.locator("body")).toContainText(
					/まだ作品がありません|合成作品・星の庭/,
				);
				console.log(
					engine.name(),
					"other filename, works:",
					await p.locator(".book").count(),
				);
			},
			profile,
			pathToFileURL(moved).href,
		);
		await run(
			async ({ p, tap }) => {
				await expect(p.getByText(/まだ作品がありません/)).toBeVisible();
				await p.getByText("バックアップ・復元", { exact: true }).click();
				await p
					.getByLabel("復元するZIP")
					.setInputFiles(resolve(dir, "backup.zip"));
				await tap("新しい作品として復元");
				await expect(p.locator(".book")).toHaveCount(1);
				await tap("続きから編集");
				await expect(p.getByLabel("本文", { exact: true })).toHaveValue(
					`${raw}追記`,
				);
				await expect(
					p.getByRole("button", { name: "顔グラ変更", exact: true }),
				).toBeVisible();
			},
			resolve(dir, "fresh-profile"),
		);
		console.log(engine.name(), "replacement, ZIP restore and offline ok");
	} catch (e) {
		console.error(String(e).slice(0, 500));
		process.exitCode = 1;
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
