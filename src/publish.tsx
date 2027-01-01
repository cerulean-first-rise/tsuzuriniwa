import { localFile, standalone } from "./local-files";
import { renderToStaticMarkup } from "react-dom/server.browser";
import {
	BlobReader,
	BlobWriter,
	ZipWriter,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import { assets } from "./store";
import { Front, StoryBody, Text } from "./story";
import {
	defaultReading,
	ensure,
	publication,
	validate,
	type Block,
	type Work,
	type Rect,
	type ImageInfo,
} from "./domain";
import fontCSS from "./fonts.css?raw";
import storyCSS from "./story.css?raw";
import { themeOf } from "./themes";
import themeCSS from "./themes.css?raw";
import viewerCSS from "./viewer.css?raw";
import viewer from "./viewer.js?raw";

function dataURL(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result));
		r.onerror = () => reject(Error("ファイルを変換できません。"));
		r.readAsDataURL(blob);
	});
}
async function resource(path: string) {
	if (standalone) {
		const value = localFile(`/fonts/${path}`);
		if (path.endsWith(".txt")) return new Blob([value]);
		return new Blob(
			[
				Uint8Array.from(atob(value.slice(value.indexOf(",") + 1)), (c) =>
					c.charCodeAt(0),
				),
			],
			{ type: "font/woff2" },
		);
	}
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), 30000);
	try {
		const response = await fetch(localFile(`/fonts/${path}`), {
			mode: "same-origin",
			redirect: "error",
			signal: abort.signal,
		});
		ensure(response.ok);
		return await response.blob();
	} catch {
		throw Error(
			"書体またはライセンスを取得できません。通信状態を確認して再試行してください。",
		);
	} finally {
		clearTimeout(timer);
	}
}
async function crop(image: HTMLImageElement, { x, y, w, h }: Rect) {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	try {
		const ctx = canvas.getContext("2d");
		ensure(ctx, "画像の切り出し用メモリが不足しています。");
		ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) =>
					blob
						? resolve(blob)
						: reject(
								Error(
									"画像をPNGに変換できません。画像サイズを確認してください。",
								),
							),
				"image/png",
			),
		);
	} finally {
		canvas.width = canvas.height = 0;
	}
}
type Part = { key: string; rect: Rect };
async function pictures(
	w: Work,
	blocks: Block[],
	add: (path: string, b: Blob) => Promise<string>,
	progress: (s: string) => void,
) {
	const used = new Set(
		blocks.flatMap((b) => (b.dialogue ? [b.dialogue.face] : [])),
	);
	const groups = new Map<string, Part[]>();
	for (const face of w.faces) {
		if (!used.has(face.id)) continue;
		const group = groups.get(face.image) ?? [];
		group.push({ key: face.id, rect: face.rect });
		groups.set(face.image, group);
	}
	const indices = new Map<string, number>(),
		urls: string[] = [];
	async function convert(meta: ImageInfo, parts: Part[]) {
		const file = await assets.get(meta.id);
		ensure(file?.workId === w.id, "作品の画像が見つかりません。");
		const src = URL.createObjectURL(
			new Blob([file.bytes], { type: file.mime }),
		);
		const img = new Image();
		try {
			img.src = src;
			await img.decode().catch(() => {
				throw Error("作品の画像を読み込めません。");
			});
			ensure(
				img.naturalWidth === meta.width && img.naturalHeight === meta.height,
				"画像サイズが一致しません。",
			);
			for (const { key, rect } of parts) {
				const n = urls.length;
				const path =
					key === "cover" ? "images/cover.png" : `images/face-${n}.png`;
				indices.set(key, n);
				urls.push(await add(path, await crop(img, rect)));
				progress(
					"画像を出力中（" +
						urls.length +
						"/" +
						(used.size + Number(!!w.cover)) +
						"件）",
				);
			}
		} finally {
			img.removeAttribute("src");
			URL.revokeObjectURL(src);
		}
	}
	for (const meta of w.images) {
		const group = groups.get(meta.id);
		if (group) await convert(meta, group);
	}
	if (w.cover)
		await convert(w.cover, [
			{
				key: "cover",
				rect: { x: 0, y: 0, w: w.cover.width, h: w.cover.height },
			},
		]);
	return { indices, urls };
}
async function editionFor(w: Work, body: string, keys: string[]) {
	ensure(
		globalThis.crypto?.subtle,
		"作品出力はHTTPSまたはlocalhostで実行してください。",
	);
	const source = JSON.stringify([
		w.id,
		w.cover?.id,
		keys,
		publication(w),
		w.reading ?? defaultReading,
		w.show,
		body,
	]);
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(source),
	);
	return Array.from(new Uint8Array(digest), (n) =>
		n.toString(16).padStart(2, "0"),
	).join("");
}
export async function publish(
	w: Work,
	blocks: Block[],
	zip: boolean,
	progress: (s: string) => void,
) {
	validate(w, blocks);
	ensure(
		blocks.some((b) => b.rawText.trim()),
		"閲覧できる本文がありません。本文を入力してください。",
	);
	const p = publication(w),
		reading = w.reading ?? defaultReading;
	const writer = zip
		? new ZipWriter(new BlobWriter("application/zip"), {
				level: 0,
				useWebWorkers: false,
			})
		: null;
	async function add(path: string, data: Blob) {
		if (!writer) return dataURL(data);
		await writer.add(path, new BlobReader(data));
		return path;
	}
	progress("書体を準備中…");
	const serif = reading.font === "mincho";
	const font = serif ? "綴り庭明朝" : "綴り庭ゴシック";
	const family = serif ? "noto-serif-jp" : "noto-sans-jp";
	let css = fontCSS
		.split("@font-face")
		.filter((rule) => rule.includes(font))
		.map((rule) => `@font-face${rule}`)
		.join("");
	for (const range of ["japanese", "latin"]) {
		const name = `${family}-${range}-400-normal.woff2`;
		const file = await resource(name);
		ensure(
			(await file.slice(0, 4).text()) === "wOF2",
			"書体ファイルを確認できません。",
		);
		css = css.replace(
			`/fonts/${name}`,
			await add(`fonts/${name}`, new Blob([file], { type: "font/woff2" })),
		);
	}
	const license = `${family}-LICENSE.txt`;
	const notice = await (await resource("NOTICE.txt")).text();
	const terms = await (await resource(license)).text();
	ensure(
		terms.includes("SIL OPEN FONT LICENSE") && notice.includes("Adobe"),
		"書体ライセンスを確認できません。",
	);
	if (writer) {
		await add("fonts/NOTICE.txt", new Blob([notice]));
		await add(`fonts/${license}`, new Blob([terms]));
	}
	css +=
		storyCSS +
		viewerCSS +
		themeCSS +
		":root{--reading-size:" +
		reading.size +
		"px;--reading-font:" +
		(serif ? "serif" : "sans-serif") +
		"}";
	const { indices, urls } = await pictures(w, blocks, add, progress);
	progress("本文を組み立てています…");
	const groups = new Map(w.chapters.map((c) => [c.id, [] as Block[]]));
	for (const b of blocks) groups.get(b.chapter)?.push(b);
	let start = 0;
	const chapters = w.chapters.map((c) => {
		const items = groups.get(c.id) ?? [];
		const entry = { title: c.name, start, items };
		start += items.length;
		return entry;
	});
	// Only rendering props cross the publication boundary. No serialized work or block records.
	const rects = new Map(w.faces.map((f) => [f.id, f.rect]));
	const body = renderToStaticMarkup(
		<>
			<main id="title">
				<Front
					title={p.title}
					author={p.author}
					image={w.cover && <img data-image={indices.get("cover")} alt="" />}
				>
					<button type="button" className="primary" data-start="0">
						最初から読む
					</button>
					<button type="button" id="resume" hidden>
						続きから読む
					</button>
					<button type="button" data-list="">
						章一覧
					</button>
				</Front>
			</main>
			<main id="index" hidden>
				<h2>章一覧</h2>
				{chapters.map((c, i) => (
					<button
						type="button"
						key={w.chapters[i].id}
						disabled={!c.items.length}
						data-start={c.start}
					>
						{c.title}
						{!c.items.length && "（本文なし）"}
					</button>
				))}
				<button type="button" data-home="">
					タイトルへ
				</button>
			</main>
			<main id="reading" hidden>
				<nav>
					<button type="button" data-home="">
						タイトルへ
					</button>
					<button type="button" data-list="">
						章一覧
					</button>
					<button type="button" id="switch">
						表示切替
					</button>
				</nav>
				<div id="location" />
				<div id="paper">
					<div id="one" />
					<div id="book">
						{chapters.map((c, i) => (
							<section key={w.chapters[i].id} hidden={!c.items.length}>
								<h2>{c.title}</h2>
								{c.items.map((b) => {
									const d = b.dialogue;
									const rect = d ? rects.get(d.face) : undefined;
									return (
										<StoryBody
											key={b.id}
											name={w.show ? d?.name : undefined}
											portrait={
												d &&
												rect && (
													<span className="portrait">
														<img
															loading="lazy"
															width={rect.w}
															height={rect.h}
															data-image={indices.get(d.face)}
															alt=""
														/>
													</span>
												)
											}
										>
											<Text raw={b.rawText} />
										</StoryBody>
									);
								})}
							</section>
						))}
						<div className="end">
							おわり
							<br />
							<button type="button" data-home="">
								タイトルへ
							</button>
						</div>
					</div>
				</div>
				<footer id="steps">
					<button type="button" id="prev">
						前へ
					</button>
					<button type="button" className="primary" id="next">
						次へ
					</button>
					<button type="button" id="finish" data-home="">
						おわり・タイトルへ
					</button>
				</footer>
			</main>
			<div id="notice" hidden role="status">
				書体を読み込めないため代替表示しています。
			</div>
		</>,
	).replaceAll("\r", "&#13;");
	const edition = await editionFor(w, body, [...indices.keys()]);
	const config = JSON.stringify({
		edition,
		font,
		initial: p.mode === "both" ? p.initial : p.mode,
		both: p.mode === "both",
		images: urls,
	}).replaceAll("<", "\\u003c");
	const tag = zip
		? '<link rel="stylesheet" href="reader.css">'
		: `<style>${css}</style>`;
	const script = zip
		? '<script src="reader.js"></script>'
		: `<script>${viewer}</script>`;
	const licenses = zip
		? ""
		: renderToStaticMarkup(<pre hidden>{`${notice}\n${terms}`}</pre>);
	const html =
		`<!doctype html><html lang="ja" data-theme="${themeOf(reading.theme)}">` +
		'<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" href="data:,">' +
		renderToStaticMarkup(<title>{p.title}</title>) +
		tag +
		"</head><body>" +
		body +
		licenses +
		'<script type="application/json" id="config">' +
		config +
		"</script>" +
		script +
		"</body></html>";
	if (!writer) return new Blob([html], { type: "text/html;charset=utf-8" });
	progress("ZIPにまとめています…");
	await add("reader.css", new Blob([css]));
	await add("reader.js", new Blob([viewer]));
	await add("index.html", new Blob([html]));
	return writer.close();
}
