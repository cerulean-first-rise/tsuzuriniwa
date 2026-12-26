// Node 24. Instrument only an isolated build, never the user's app or storage.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, preview } from "vite";
import { chromium, webkit } from "@playwright/test";
import { create, blank, id, region } from "../src/domain.ts";
const focusTrial = process.argv.includes("--focus");
const layoutTrial = process.argv.includes("--layout");
const outDir = await mkdtemp(join(tmpdir(), "edit-bench-"));
function instrument(code, path) {
	if (!path.includes("/src/")) return;
	const replace = (key, value) => {
		if (!code.includes(key)) throw Error(`Missing probe: ${key}`);
		code = code.replace(key, value);
	};
	if (path.endsWith("/main.tsx")) {
		replace('from "react-dom/client"', 'from "react-dom/profiling"');
		replace(
			"<App />",
			'<Profiler id="app" onRender={(_,phase,d)=>window.addTime("react",d)}><App /></Profiler>',
		);
		code = `import {Profiler} from "react";\n${code}`;
	}
	if (path.endsWith("/domain.ts")) {
		for (const name of ["validate", "parse", "assign", "split"]) {
			const start = code.indexOf("{", code.indexOf(`export function ${name}(`));
			const end = code.indexOf("\n}", start);
			if (start < 0 || end < 0) throw Error(name);
			code =
				code.slice(0, start + 1) +
				"const stamp=performance.now();try{" +
				code.slice(start + 1, end) +
				'}finally{window.addTime("' +
				name +
				'",performance.now()-stamp)}' +
				code.slice(end);
		}
	}
	if (path.endsWith("/store.ts")) {
		replace(
			"const removed = new Set(remove.map",
			"const t=performance.now(); window.addTime('rows',put.length); const removed = new Set(remove.map",
		);
		replace(
			"validate(w, all);\n\t\t// File",
			"window.addTime('order',performance.now()-t);validate(w, all);\n\t\t// File",
		);
		replace(
			"const changed = cache.blockBytes",
			"const capStart=performance.now();const changed = cache.blockBytes",
		);
		replace(
			"await sizes.put(measure(next, all.length, changed, cache.originals));",
			"const result=measure(next, all.length, changed, cache.originals);window.addTime('capacity',performance.now()-capStart);await sizes.put(result);",
		);
		replace(
			"const old = await works.get(w.id);",
			"const begin=performance.now();const old = await works.get(w.id);window.addTime('metadataRead',performance.now()-begin);",
		);
		replace(
			"const saved = await rows.bulkGet",
			"const rs=performance.now();const saved = await rows.bulkGet",
		);
		replace(
			"saved.every(",
			"(window.addTime('rowRead',performance.now()-rs),saved).every(",
		);
		replace(
			code.includes("if (removed.size)")
				? "if (removed.size)"
				: "if (remove.length) await rows.",
			code.includes("if (removed.size)")
				? "const ws=performance.now();if (removed.size)"
				: "const ws=performance.now();if (remove.length) await rows.",
		);
		replace(
			"await works.put(next);",
			"window.addTime('rowWrite',performance.now()-ws);const mw=performance.now();await works.put(next);window.addTime('metadataWrite',performance.now()-mw);",
		);
		replace(
			'await db.transaction("rw", works, rows, assets, sizes, async () => {\n\t\t\tconst begin',
			'const txTime=performance.now();await db.transaction("rw", works, rows, assets, sizes, async () => {\n\t\t\tconst begin',
		);
		replace(
			"this.work = next;",
			"window.addTime('tx',performance.now()-txTime);this.work = next;",
		);
		replace(
			"this.pending = (async () => {",
			"window.saveStart=performance.now();this.pending = (async () => {",
		);
		replace(
			"this.pending = undefined;",
			"window.addTime('save',performance.now()-window.saveStart);this.pending = undefined;",
		);
	}
	if (path.endsWith("/faces.tsx")) {
		replace(
			"const file = await assets.get(a.id);",
			"const t=performance.now();const file = await assets.get(a.id);window.addTime('imageRead',performance.now()-t);window.addTime('reads',1);",
		);
		replace(
			"await img.decode();",
			"const dec=performance.now();await img.decode();window.addTime('decode',performance.now()-dec);window.addTime('decodes',1);",
		);
	}
	return code;
}
await build({
	configFile: false,
	logLevel: "error",
	plugins: [{ name: "local-probes", enforce: "pre", transform: instrument }],
	build: { outDir },
});
const server = await preview({
	configFile: false,
	build: { outDir },
	preview: { host: "127.0.0.1", port: 0 },
});
try {
	for (const engine of [chromium, webkit]) {
		const browser = await engine.launch();
		try {
			for (const n of layoutTrial || focusTrial ? [500] : [10, 100, 500]) {
				// Same distribution as AT-PERF01: four chapters, one expression per dialogue.
				const w = create("合成長編");
				const entries = (length, fn) =>
					Array.from({ length }, (_, i) => ({
						id: id(),
						workId: w.id,
						name: `項目${i}`,
						...fn(i),
					}));
				w.chapters = entries(4, (sortOrder) => ({
					sortOrder,
					name: `章${sortOrder}`,
				}));
				w.images = entries(Math.ceil(n * 0.6), () => ({
					width: 576,
					height: 288,
					cols: 4,
					rows: 2,
				}));
				w.people = entries(10, () => ({
					aliases: [],
					standard: "名前",
					category: "",
				}));
				w.faces = entries(4 * n, (i) => {
					const a = w.images[Math.floor(i / 8)];
					return {
						name: `表情${i}`,
						image: a.id,
						rect: region(a, i % 4, Math.floor((i % 8) / 4)),
						person: w.people[Math.floor(i / (n * 0.4))].id,
						category: "",
					};
				});
				const blocks = w.faces.map((f, i) => ({
					...blank(
						w.id,
						w.chapters[Math.floor(i / n)].id,
						`「${String(i).padStart(4, "0")}${"あ".repeat(layoutTrial ? 10 + (i % 7) * 26 : 44)}」`,
					),
					sortOrder: i % n,
					kind: "会話",
					dialogue: { face: f.id, person: f.person, name: "名前" },
				}));
				const p = await browser.newPage({
					viewport: { width: 390, height: 844 },
					hasTouch: true,
				});
				p.on("pageerror", (e) => console.error(e.message));
				await p.addInitScript(() => {
					window.stats = {};
					window.addTime = (k, d) => {
						window.stats[k] = (window.stats[k] ?? 0) + d;
					};
					for (const [proto, key, label] of [
						[Element.prototype, "scrollIntoView", "scroll"],
						[Node.prototype, "appendChild", "dom"],
						[Node.prototype, "removeChild", "dom"],
						[Document.prototype, "createElement", "dom"],
					]) {
						const fn = proto[key];
						proto[key] = function (...args) {
							const t = performance.now();
							try {
								return fn.apply(this, args);
							} finally {
								window.addTime(label, performance.now() - t);
							}
						};
					}
					window.confirm = () => true;
				});
				await p.goto(server.resolvedUrls.local[0]);
				await p.getByPlaceholder("作品タイトル").waitFor();
				await p.evaluate(
					async ({ w, blocks }) => {
						const c = document.createElement("canvas");
						c.width = 576;
						c.height = 288;
						c.getContext("2d").fillRect(0, 0, 576, 288);
						const bytes = await (
							await new Promise((r) => c.toBlob(r))
						).arrayBuffer();
						const db = await new Promise((r, j) => {
							const q = indexedDB.open("tsuzuriniwa");
							q.onsuccess = () => r(q.result);
							q.onerror = j;
						});
						const tx = db.transaction(
							["works", "blocks", "assets"],
							"readwrite",
						);
						tx.objectStore("works").add(w);
						for (const b of blocks) tx.objectStore("blocks").add(b);
						for (const a of w.images)
							tx.objectStore("assets").add({
								id: a.id,
								workId: w.id,
								bytes,
								mime: "image/png",
							});
						await new Promise((r, j) => {
							tx.oncomplete = r;
							tx.onabort = j;
						});
						db.close();
					},
					{ w, blocks },
				);
				await p.reload();
				await p.locator(".book .capacity").waitFor();
				await p.locator(".book .link").click();
				for (let round = 0; round < (layoutTrial ? 6 : 3); round++) {
					await p.getByText("章0", { exact: true }).waitFor();
					const lazy = layoutTrial && [1, 2, 5].includes(round);
					if (layoutTrial)
						await p.evaluate((enabled) => {
							document.getElementById("trial")?.remove();
							if (enabled) {
								const css = document.createElement("style");
								css.id = "trial";
								css.textContent =
									"article.card:not(.selected){content-visibility:auto;contain-intrinsic-block-size:auto 220px}";
								document.head.appendChild(css);
							}
						}, lazy);
					const wall = Date.now();
					const results = await p.evaluate(
						async ({ n, layoutTrial, focusTrial }) => {
							const out = {},
								q = (s) => document.querySelector(s),
								frame = () => new Promise((r) => requestAnimationFrame(r));
							const button = (name) =>
								Array.from(document.querySelectorAll("button")).find(
									(x) => x.textContent.trim() === name,
								);
							const tap = (name) => {
								const el = button(name);
								if (!el || el.matches(":disabled"))
									throw Error(`button ${name}`);
								el.click();
							};
							const area = () => q("article.selected textarea");
							const input = (el, text) => {
								Object.getOwnPropertyDescriptor(
									Object.getPrototypeOf(el),
									"value",
								).set.call(el, text);
								el.dispatchEvent(new Event("input", { bubbles: true }));
							};
							const saved = () =>
								q("[role=status]")?.textContent === "保存済み";
							const count = () =>
								document.getElementsByTagName("article").length;
							async function run(key, action, ready = saved) {
								if (focusTrial) {
									for (let j = 0; j < 4; j++) await frame();
									await new Promise((done) => setTimeout(done, 300));
								}
								window.stats = {};
								const t = performance.now();
								action();
								for (let i = 0; ; i++) {
									await frame();
									const l = performance.now();
									void document.body.offsetHeight;
									window.addTime("layout", performance.now() - l);
									if (i >= 1 && ready()) break;
									if (performance.now() - t > 15000)
										throw Error(
											`${key} ${q("[role=status]")?.textContent} ${count()}`,
										);
								}
								await frame();
								out[key] = { ...window.stats, total: performance.now() - t };
							}
							await run(
								"list",
								() => q(".chapter-card .link").click(),
								() => saved() && count() === n,
							);
							if (layoutTrial) {
								if (!CSS.supports("content-visibility", "auto"))
									throw Error("No content-visibility support");
								const last = document.querySelectorAll("article")[n - 1];
								for (let j = 0; !button("末尾へ"); j++) {
									if (j > 120) throw Error("末尾操作");
									await frame();
								}
								const height = document.body.scrollHeight;
								tap("末尾へ");
								for (let j = 0; j < 6; j++) await frame();
								const bottom = last.getBoundingClientRect().bottom;
								const shifted = document.body.scrollHeight - height;
								out.tail = {
									bottom,
									shifted,
									visible: bottom > 0 && bottom <= innerHeight,
								};
								tap("先頭へ");
								for (let j = 0; j < 5; j++) await frame();
								await run(
									"edit",
									() => q("article .link").click(),
									() => saved() && area(),
								);
								for (let j = 0; j < 4; j++) await frame();
								const text = area().value;
								const burst = [];
								for (let i = 1; i <= 12; i++) {
									window.stats = {};
									const start = performance.now();
									input(area(), text + "字".repeat(i));
									const dispatch = performance.now() - start;
									await frame();
									burst.push({
										dispatch,
										react: window.stats.react,
										frame: performance.now() - start,
									});
								}
								out.burst = burst;
								await run("flush", () => {}, saved);
								if (area().value !== text + "字".repeat(12))
									throw Error("typing");
								await run(
									"restore",
									() => tap("元に戻す"),
									() => saved() && area()?.value === text,
								);
								await run(
									"return",
									() => tap("‹ 章一覧"),
									() => !count(),
								);
								return out;
							}
							await run(
								"edit",
								() => q("article .link").click(),
								() => saved() && area(),
							);
							const original = area().value;
							const undo = () => tap("元に戻す");
							if (!focusTrial) {
								const start = performance.now();
								await run(
									"input",
									() => input(area(), `${original}\n追記`),
									() => area().value.endsWith("追記"),
								);
								await run("autosave", () => {}, saved);
								out.autosave.delay = window.saveStart - start;
								out.autosave.total = performance.now() - window.saveStart;

								await run(
									"lines",
									() => tap("改行分割"),
									() => saved() && count() === n + 1,
								);
								await run("undo", undo, () => saved() && count() === n);
								await run(
									"redo",
									() => tap("やり直す"),
									() => saved() && count() === n + 1,
								);
								await run("reset", undo, () => saved() && count() === n);
								area().setSelectionRange(20, 20);
								await run(
									"split",
									() => tap("位置分割"),
									() => saved() && count() === n + 1,
								);
								function menu(name) {
									q("article.selected details").open = true;
									tap(name);
								}
								await run("move", () => menu("下へ移動"));
								await run(
									"merge",
									() => menu("上のブロックと結合"),
									() => saved() && count() === n,
								);
								await run(
									"insert",
									() => menu("下に空ブロックを追加"),
									() => saved() && count() === n + 1,
								);
								await run(
									"delete",
									() => menu("削除"),
									() => saved() && count() === n,
								);
								for (let i = 0; i < 5; i++) await run(`back${i}`, undo);
								if (area().value !== `${original}\n追記`)
									throw Error("history");
							}
							await run(
								"picker",
								() => tap("顔グラ変更"),
								() => q(".sheet"),
							);
							const target = `表情${n * 0.4 - 1}`;
							await run(
								"search",
								() => input(q('[aria-label="表情検索"]'), target),
								() =>
									q(`.sheet button[aria-label="${target}"]`) &&
									(!focusTrial || !q('.sheet button[aria-label="表情0"]')),
							);
							await run("choose", () => tap(target));
							await run(
								"assign",
								() => tap("完了"),
								() => saved() && !q(".sheet"),
							);
							await run("resetFace", undo);
							if (!focusTrial) await run("resetText", undo);
							if (area().value !== original) throw Error("reset");
							await run(
								"return",
								() => tap("‹ 章一覧"),
								() => !count(),
							);
							return out;
						},
						{ n, layoutTrial, focusTrial },
					);
					console.log(
						JSON.stringify({
							browser: engine.name(),
							n,
							round,
							lazy,
							wall: Date.now() - wall,
							results,
						}),
					);
				}
				await p.close();
			}
		} finally {
			await browser.close();
		}
	}
} finally {
	await server.close();
	await rm(outDir, { recursive: true, force: true });
}
