import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const url = process.env.TSUZURI_PAGES_TEST
	? "http://127.0.0.1:4174/novel-game-engine/"
	: "http://127.0.0.1:4174/";
const button = (p: Page, name: string) =>
	p.getByRole("button", { name, exact: true });
const tap = (p: Page, name: string) => button(p, name).tap();

declare global {
	interface Window {
		shareMode: string;
		sent?: File;
		activeShare?: boolean;
	}
}
async function setup(p: Page) {
	await p.setViewportSize({ width: 320, height: 740 });
	await p.addInitScript(() => {
		window.shareMode = "ok";
		Object.defineProperties(navigator, {
			canShare: {
				value: (data: ShareData) => {
					const file = data.files?.[0];
					if (!file || window.shareMode === "none") return false;
					if (window.shareMode === "zip")
						return file.type === "application/zip";
					if (window.shareMode === "limit") return file.size < 100;
					return true;
				},
			},
			share: {
				configurable: true,
				value: async (data: ShareData) => {
					if (
						Object.keys(data).join() !== "files" ||
						data.files?.length !== 1 ||
						!(data.files[0] instanceof File)
					)
						throw Error("not one file");
					window.activeShare = navigator.userActivation.isActive;
					window.sent = data.files[0];
					if (window.shareMode !== "ok")
						throw new DOMException("mock", window.shareMode);
				},
			},
		});
	});
	await p.goto(url);
	await p.getByPlaceholder("作品タイトル").fill("星/庭");
	await tap(p, "＋ 作品を作成");
	await p.getByLabel("原稿", { exact: true }).fill("合成の本文");
	await tap(p, "ブロック化");
	await tap(p, "‹ 章一覧");
}
async function compare(p: Page, label: string, type: string, pattern: RegExp) {
	const [d] = await Promise.all([p.waitForEvent("download"), tap(p, label)]);
	expect(d.suggestedFilename()).toMatch(pattern);
	const bytes = await readFile(await d.path());
	await p.evaluate(() => {
		delete window.sent;
	});
	await tap(p, "共有");
	await expect(
		p.getByText("保存先でファイルを確認してください。"),
	).toBeVisible();
	const shared = await p.evaluate(async () => {
		const file = window.sent;
		if (!file) return null;
		const digest = await crypto.subtle.digest(
			"SHA-256",
			await file.arrayBuffer(),
		);
		return [
			window.activeShare,
			file.name,
			file.type,
			file.size,
			Array.from(new Uint8Array(digest)),
		];
	});
	expect(shared).toEqual([
		true,
		d.suggestedFilename(),
		type,
		bytes.length,
		Array.from(createHash("sha256").update(bytes).digest()),
	]);
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
}
test("AT-SHARE01 保存済みHTML・Web用ZIP・作品別と全作品ZIPの実体と復元（共有モック）", async ({
	page: p,
}) => {
	test.setTimeout(90000);
	await setup(p);
	await tap(p, "作品出力");
	await tap(p, "HTMLを生成する");
	await expect(button(p, "共有")).toBeEnabled({ timeout: 15000 });
	expect(await p.evaluate(() => !!window.sent)).toBe(false);
	await p.reload();
	await p.locator(".book .link").click();
	await tap(p, "作品出力");
	await compare(p, "HTMLをダウンロード", "text/html", /^星_庭\.html$/);
	await p.getByLabel("出力形式").selectOption("zip");
	await tap(p, "作品を出力");
	await expect(button(p, "共有")).toBeEnabled({ timeout: 15000 });
	await compare(p, "ファイルを保存", "application/zip", /^星_庭\.zip$/);
	await tap(p, "‹ 章一覧");
	await tap(p, "‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).tap();
	for (const index of [0, 1]) {
		await p.getByLabel("バックアップ対象").selectOption({ index });
		await tap(p, "ZIPを作成");
		await compare(p, "ZIPを保存", "application/zip", /^tsuzuriniwa-\d+\.zip$/);
	}
	await p.getByLabel("復元するZIP").evaluate((el) => {
		if (!window.sent) throw Error("no file");
		const dt = new DataTransfer();
		dt.items.add(window.sent);
		(el as HTMLInputElement).files = dt.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await tap(p, "新しい作品として復元");
	await expect(p.locator(".book")).toHaveCount(2);
	await p.locator(".book .link").first().click();
	await p.locator(".chapter-card .link").click();
	await expect(p.locator("article .text")).toHaveText("合成の本文");
});

test("AT-SHARE02 形式・容量・非対応、取消とエラー後に同じファイルを再共有", async ({
	page: p,
}) => {
	await setup(p);
	await tap(p, "作品出力");
	await p.evaluate(() => {
		window.shareMode = "zip";
	});
	await tap(p, "HTMLを生成する");
	await expect(p.getByText(/HTML共有は非対応/)).toBeVisible({ timeout: 15000 });
	await expect(button(p, "共有")).toBeDisabled();
	await expect(button(p, "HTMLをダウンロード")).toBeEnabled();
	await tap(p, "‹ 章一覧");
	await tap(p, "‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).click();
	for (const [mode, text] of [
		["none", "ファイル共有を利用できません"],
		["limit", "容量やファイル名"],
		["ok", ""],
	]) {
		await p.evaluate((v) => {
			window.shareMode = v;
		}, mode);
		await tap(p, "ZIPを作成");
		if (text) {
			await expect(p.getByText(text, { exact: false })).toBeVisible();
			await expect(button(p, "共有")).toBeDisabled();
		}
	}
	await expect(button(p, "共有")).toBeEnabled();
	expect(await p.evaluate(() => !!window.sent)).toBe(false);
	for (const [mode, notice] of [
		["AbortError", "共有をキャンセルしました"],
		["DataError", "共有に失敗しました"],
		["NotAllowedError", "共有が許可されませんでした"],
		["ok", "保存先でファイルを確認"],
	]) {
		await p.evaluate((v) => {
			window.shareMode = v;
		}, mode);
		await tap(p, "共有");
		await expect(p.getByText(notice, { exact: false })).toBeVisible();
		await expect(button(p, "ZIPを保存")).toBeEnabled();
		if (mode === "AbortError")
			await expect(p.getByRole("alert")).toHaveCount(0);
	}
	await compare(p, "ZIPを保存", "application/zip", /\.zip$/);
});

test("AT-SHARE03 APIなしでもバックアップをダウンロード", async ({
	page: p,
}) => {
	await setup(p);
	await p.evaluate(() =>
		Object.defineProperty(navigator, "share", {
			value: undefined,
			configurable: true,
		}),
	);
	await tap(p, "‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await tap(p, "ZIPを作成");
	await expect(p.getByText(/共有メニューを利用できません/)).toBeVisible();
	await expect(button(p, "共有")).toBeDisabled();
	await Promise.all([p.waitForEvent("download"), tap(p, "ZIPを保存")]);
});
