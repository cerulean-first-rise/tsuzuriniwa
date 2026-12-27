import { test, expect } from "@playwright/test";
import type { Work, Block } from "../src/domain";

// Isolated, non-persistent Playwright context. No personal works or server APIs.
test("AT-PERF01 合成長編の編集・閲覧・ZIP往復", async ({
	page: p,
	browserName,
}) => {
	test.setTimeout(600000);
	p.setDefaultTimeout(60000);
	const url = "http://127.0.0.1:4174/";
	const external: string[] = [];
	await p.route(/^https?:/, (route) => {
		if (route.request().url().startsWith(url)) return route.continue();
		external.push(new URL(route.request().url()).origin);
		return route.abort();
	});
	await p.addInitScript(() => {
		const stats = { reads: 0, puts: 0, transactions: 0 };
		Object.assign(window, { stats });
		const store = IDBObjectStore.prototype,
			get = store.get,
			put = store.put,
			transaction = IDBDatabase.prototype.transaction;
		store.get = function (...args) {
			if (this.name === "assets") stats.reads++;
			return get.apply(this, args);
		};
		store.put = function (...args) {
			if (this.name === "works") stats.puts++;
			return put.apply(this, args);
		};
		IDBDatabase.prototype.transaction = function (...args) {
			stats.transactions++;
			return transaction.apply(this, args);
		};
	});
	const heap =
		browserName === "chromium" ? await p.context().newCDPSession(p) : undefined;
	const sample = () =>
		p.evaluate(() => {
			const stats = (
				window as unknown as Window & {
					stats: { reads: number; puts: number; transactions: number };
				}
			).stats;
			return { ...stats, nodes: document.getElementsByTagName("*").length };
		});
	const settle = () =>
		p.evaluate(
			() =>
				new Promise<void>((done) =>
					requestAnimationFrame(() => requestAnimationFrame(() => done())),
				),
		);
	async function measure(
		label: string,
		action: () => Promise<unknown>,
		reload = false,
	) {
		const before = await sample();
		const start = Date.now();
		await action();
		await settle();
		const ms = Date.now() - start;
		const after = await sample();
		const memory = await heap?.send("Runtime.getHeapUsage");
		const stats = {
			ms,
			reads: after.reads - (reload ? 0 : before.reads),
			puts: after.puts - (reload ? 0 : before.puts),
			tx: after.transactions - (reload ? 0 : before.transactions),
			nodes: after.nodes,
			heapMiB: memory ? Math.round(memory.usedSize / 1048576) : undefined,
		};
		console.log("PERF", browserName, label, JSON.stringify(stats));
		return stats;
	}
	const tap = (name: string) =>
		p.getByRole("button", { name, exact: true }).first().click();
	const saved = () =>
		expect(p.getByRole("status")).toHaveText("保存済み", { timeout: 60000 });
	await p.goto(url);
	for (const title of ["別作品", "合成長編"]) {
		await p.getByPlaceholder("作品タイトル").fill(title);
		await tap("＋ 作品を作成");
		await tap("‹ 章一覧");
		if (title === "別作品") await tap("‹ 作品棚");
	}
	await tap("人物・顔グラ管理");
	await tap("元画像");
	await tap("＋ 画像を追加");
	await p.getByLabel("画像ファイル").evaluate((el) => {
		const data = new DataTransfer(),
			c = document.createElement("canvas");
		c.width = 576;
		c.height = 288;
		const ctx = c.getContext("2d");
		if (!ctx) throw Error("canvas");
		for (let i = 0; i < 300; i++) {
			ctx.fillStyle = `hsl(${i} 60% 50%)`;
			ctx.fillRect(0, 0, 576, 288);
			const bytes = Uint8Array.from(atob(c.toDataURL().split(",")[1]), (x) =>
				x.charCodeAt(0),
			);
			data.items.add(new File([bytes], `顔${i}.png`, { type: "image/png" }));
		}
		(el as HTMLInputElement).files = data.files;
		el.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await measure("import300", async () => {
		await tap("画像を登録");
		await p.getByText(/300件の画像を登録しました/).waitFor({ timeout: 180000 });
	});
	const listStats = await measure("imageList300", async () => {
		await tap("‹ 元画像");
		await expect(p.locator(".image-row")).toHaveCount(300);
		await expect(p.locator(".image-row canvas").first()).toHaveJSProperty(
			"width",
			128,
		);
	});
	expect(listStats.reads).toBeGreaterThan(0);
	expect(listStats.reads).toBeLessThan(30);
	const searchStats = await measure("imageSearch300", async () => {
		await p.getByLabel("ファイル名検索").fill("顔299.");
		await expect(p.locator(".image-row")).toHaveCount(1);
		await expect(p.locator(".image-row canvas")).toHaveJSProperty("width", 128);
	});
	expect(searchStats.reads).toBeLessThan(20);
	await tap("‹ 管理メニュー");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.locator(".book").first().waitFor();
	// Seed metadata and blocks outside the timings, preserving all imported originals.
	await p.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open("tsuzuriniwa");
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		const works = await new Promise<Work[]>((resolve, reject) => {
			const req = db.transaction("works").objectStore("works").getAll();
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		const w = works.find((x) => x.title === "合成長編");
		if (!w || works.length !== 2 || w.images.length !== 300)
			throw Error("fixture");
		const id = () =>
			Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
				x.toString(16).padStart(2, "0"),
			).join("");
		const entry = (name: string) => ({ name, id: id(), workId: w.id });
		w.chapters = Array.from({ length: 4 }, (_, i) => ({
			...entry(`章${i}`),
			sortOrder: i,
		}));
		w.position = undefined;
		w.people = Array.from({ length: 10 }, (_, i) => ({
			...entry(`人物${i}`),
			aliases: [],
			standard: `名前${i}`,
			category: "",
		}));
		w.faces = Array.from({ length: 2000 }, (_, i) => ({
			...entry(`表情${i}`),
			category: "",
			person: w.people[Math.floor(i / 200)].id,
			image: w.images[Math.floor(i / 8)].id,
			rect: {
				x: (i % 4) * 144,
				y: Math.floor((i % 8) / 4) * 144,
				w: 144,
				h: 144,
			},
		}));
		w.revision++;
		const tx = db.transaction(["works", "blocks"], "readwrite");
		tx.objectStore("works").put(w);
		for (let i = 0; i < 2000; i++) {
			const f = w.faces[i];
			const b: Block = {
				id: id(),
				workId: w.id,
				chapter: w.chapters[Math.floor(i / 500)].id,
				sortOrder: i % 500,
				rawText: `「${String(i).padStart(4, "0")}${"あ".repeat(44)}」`,
				kind: "会話",
				manual: false,
				dialogue: {
					face: f.id,
					person: f.person,
					name: i >= 1500 && i % 2 ? "レオン" : "名前",
				},
			};
			tx.objectStore("blocks").add(b);
		}
		await new Promise<void>((resolve, reject) => {
			tx.oncomplete = () => resolve();
			tx.onabort = () => reject(tx.error);
		});
		db.close();
	});
	const shelf = async () => {
		await p.reload();
		await expect(p.locator(".book .capacity")).toHaveCount(2, {
			timeout: 60000,
		});
	};
	await measure("repair", shelf, true);
	expect((await measure("shelf", shelf, true)).reads).toBe(0);
	await measure("chapters", async () => {
		await p.locator(".book .link").filter({ hasText: "合成長編" }).click();
		await p.getByRole("heading", { name: "章一覧" }).waitFor();
	});
	await tap("作品出力");
	for (const format of ["html", "zip"]) {
		await p.getByLabel("出力形式").selectOption(format);
		await measure(`publish-${format}`, async () => {
			if (format === "html")
				await p.getByRole("button", { name: /^HTMLを再?生成する$/ }).click();
			else await tap("作品を出力");
			await expect(
				p.getByText(format === "html" ? /^生成済み$/ : /出力完了/),
			).toBeVisible({ timeout: 180000 });
		});
		const [file] = await Promise.all([
			p.waitForEvent("download"),
			tap(format === "html" ? "HTMLをダウンロード" : "ファイルを保存"),
		]);
		let bytes = 0;
		for await (const chunk of await file.createReadStream())
			bytes += chunk.length;
		console.log("EXPORT", browserName, format, bytes);
		expect(bytes).toBeGreaterThan(1000000);
		if (format === "html") {
			await measure("open-html-and-next-chapter", async () => {
				const [tab] = await Promise.all([
					p.context().waitForEvent("page"),
					tap("出力作品を開く ↗"),
				]);
				const frame = tab.frameLocator("iframe");
				await frame.locator("#title [data-start]").click({ timeout: 60000 });
				await expect(frame.locator("#one .text")).toBeVisible();
				await frame.locator("#switch").tap();
				await expect(frame.locator("#book section")).toHaveCount(1);
				await expect(frame.locator(".story")).toHaveCount(500);
				await frame.getByRole("button", { name: "末尾へ" }).tap();
				await expect(frame.locator(".nav-position")).toContainText("500 / 500");
				await frame.locator(".chapter-link").last().tap();
				await expect(frame.locator("#location")).toHaveText("章1");
				await expect(frame.locator(".story")).toHaveCount(500);
				await expect(frame.locator(".nav-position")).toContainText("1 / 500");
				await tab.close();
			});
		}
	}
	await tap("‹ 章一覧");
	await measure("blocks", async () => {
		await p.getByText("章0", { exact: true }).click();
		await expect(p.locator("article")).toHaveCount(500, { timeout: 60000 });
	});
	const area = p.getByLabel("本文", { exact: true });
	await measure("edit", async () => {
		await p.locator("article .link").first().click();
		await area.waitFor();
	});
	const original = await area.inputValue();
	const start = Date.now();
	await measure("input", () => area.fill(`${original}追記`));
	await saved();
	console.log("SAVE", browserName, Date.now() - start);
	await area.evaluate((el: HTMLTextAreaElement) =>
		el.setSelectionRange(20, 20),
	);
	await measure("split", async () => {
		await tap("位置分割");
		await saved();
	});
	await expect(p.locator("article")).toHaveCount(501);
	const menu = p.locator("article.selected details");
	await menu.locator("summary").click();
	await measure("move", async () => {
		await tap("下へ移動");
		await saved();
	});
	if (!(await menu.evaluate((el) => el.hasAttribute("open"))))
		await menu.locator("summary").click();
	p.once("dialog", (d) => d.accept());
	await measure("merge", async () => {
		await tap("上のブロックと結合");
		await saved();
	});
	await expect(p.locator("article")).toHaveCount(500);
	await tap("元に戻す");
	await tap("元に戻す");
	await tap("元に戻す");
	await expect(area).toHaveValue(`${original}追記`);
	await measure("picker", async () => {
		await tap("顔グラ変更");
		await p.locator(".sheet").waitFor();
	});
	await measure("search", async () => {
		await p.getByLabel("表情検索").fill("表情199");
		await p.getByRole("button", { name: "表情199", exact: true }).waitFor();
	});
	await measure("assign", async () => {
		await tap("表情199");
		await tap("完了");
		await saved();
	});
	await measure("page", async () => {
		await tap("読者画面");
		await p.locator(".paper").waitFor();
	});
	await measure("scroll", async () => {
		await tap("スクロール表示");
		await expect(p.locator(".paper button")).toHaveCount(2000, {
			timeout: 60000,
		});
	});
	await tap("‹ 編集に戻る");
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p.getByText("バックアップ・復元", { exact: true }).click();
	await measure("zip", async () => {
		await tap("ZIPを作成");
		await p
			.getByText("ZIPを保存", { exact: true })
			.waitFor({ timeout: 120000 });
	});
	const [download] = await Promise.all([
		p.waitForEvent("download"),
		tap("ZIPを保存"),
	]);
	await p.getByLabel("復元するZIP").setInputFiles(await download.path());
	await measure("restore", async () => {
		await tap("新しい作品として復元");
		await expect(p.locator(".book")).toHaveCount(4, { timeout: 120000 });
	});
	await p.reload();
	await expect(p.locator(".book")).toHaveCount(4);
	await p
		.locator(".book .link")
		.filter({ hasText: "合成長編" })
		.first()
		.click();
	await p.getByText("章0", { exact: true }).click();
	await expect(p.locator("article .text").first()).toHaveText(
		`${original}追記`,
	);
	await expect(p.locator("article .portrait").first()).toHaveAttribute(
		"title",
		"表情199",
	);
	await tap("‹ 章一覧");
	await tap("‹ 作品棚");
	await p
		.locator(".book")
		.filter({ hasText: "合成長編" })
		.first()
		.getByText("作品をコピー")
		.click();
	await measure("copy", async () => {
		await tap("コピーを作成");
		await expect(p.locator(".book")).toHaveCount(5, { timeout: 120000 });
	});
	await p.reload();
	const copied = p.locator(".book").filter({ hasText: "合成長編（コピー）" });
	await expect(copied.locator(".capacity")).toBeVisible();
	const result = await p.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open("tsuzuriniwa");
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		const tx = db.transaction(["works", "assets", "blocks"]);
		const read = <T>(req: IDBRequest<T>) =>
			new Promise<T>((resolve, reject) => {
				req.onsuccess = () => resolve(req.result);
				req.onerror = () => reject(req.error);
			});
		const works: Work[] = await read(tx.objectStore("works").getAll());
		const work = works.find((w) => w.title === "合成長編（コピー）");
		if (!work) throw Error("copy");
		const [images, blocks] = await Promise.all(
			["assets", "blocks"].map((t) =>
				read(tx.objectStore(t).index("workId").count(work.id)),
			),
		);
		db.close();
		return {
			images,
			blocks,
			faces: work.faces.length,
			chapters: work.chapters.length,
		};
	});
	expect(result).toEqual({
		images: 300,
		blocks: 2000,
		faces: 2000,
		chapters: 4,
	});
	await copied.locator(".link").click();
	await p.getByText("章0", { exact: true }).click();
	await expect(p.locator("article .text").first()).toHaveText(
		`${original}追記`,
	);
	await expect(p.locator("article .portrait").first()).toHaveAttribute(
		"title",
		"表情199",
	);
	await tap("‹ 章一覧");
	const chapters = p.locator(".chapter-card");
	const countLabel = chapters.nth(1).locator(".link small");
	await expect(countLabel).toHaveText("500 ブロック");
	await chapters.nth(1).locator("summary").click();
	p.once("dialog", (d) => d.accept());
	await measure("chapterMerge", async () => {
		await tap("下の章と結合");
		await expect(chapters).toHaveCount(3, { timeout: 60000 });
		await expect(countLabel).toHaveText("1000 ブロック");
	});
	await measure("chapterUndo", async () => {
		await tap("元に戻す");
		await expect(chapters).toHaveCount(4, { timeout: 60000 });
		await expect(countLabel).toHaveText("500 ブロック");
	});
	await chapters.nth(1).locator("summary").click();
	p.once("dialog", (d) => d.accept());
	await measure("chapterClear", async () => {
		await tap("全ブロックを削除");
		await expect(countLabel).toHaveText("0 ブロック", {
			timeout: 60000,
		});
	});
	await tap("元に戻す");
	await expect(countLabel).toHaveText("500 ブロック", {
		timeout: 60000,
	});
	await chapters.nth(1).locator("summary").click();
	await measure("chapterReorder", async () => {
		await tap("上へ移動");
		await expect(chapters.first().locator("b")).toHaveText("章1");
	});
	await chapters.first().locator(".link").click();
	await p.locator("article .link").nth(250).click();
	await p.locator("article.selected summary").click();
	await tap("ここから新しい章にする");
	await measure("chapterSplit", async () => {
		await tap("章を分割");
		await expect(p.locator("article")).toHaveCount(250, { timeout: 60000 });
		await saved();
	});
	await tap("‹ 章一覧");
	await expect(chapters).toHaveCount(5);
	await expect(countLabel).toHaveText("250 ブロック");
	await chapters.last().locator("summary").click();
	await tap("表示名チェック");
	const findings = p.locator(".finding");
	expect(
		(
			await measure("checkRunList", async () => {
				await tap("チェック実行");
				await expect(findings).toHaveCount(494);
			})
		).reads,
	).toBe(0);
	await findings.first().click();
	expect(
		(
			await measure("checkApproval", async () => {
				await tap("問題なし・承認して次へ");
				await expect(p.getByText(/2 \/ 494 件目/)).toBeVisible();
			})
		).reads,
	).toBe(0);
	expect(
		(
			await measure("checkList", async () => {
				await tap("結果一覧に戻る");
				await expect(findings).toHaveCount(494);
			})
		).reads,
	).toBe(0);
	expect(external).toEqual([]);
});
