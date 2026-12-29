import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { build } from "vite";

const result = await build({
	configFile: false,
	mode: "standalone",
	define: {
		"import.meta.url": "document.baseURI",
		"process.env.NODE_ENV": JSON.stringify("production"),
	},
	build: {
		license: { fileName: "licenses.md" },
		write: false,
		copyPublicDir: false,
		lib: {
			entry: "src/local-entry.ts",
			name: "Tsuzuriniwa",
			formats: ["iife"],
		},
		rolldownOptions: { output: { codeSplitting: false } },
	},
});
const output = [result].flat().flatMap((x) => x.output);
const licenses = output.find(
	(x) => x.type === "asset" && x.fileName === "licenses.md",
);
const js = output.find((x) => x.type === "chunk");
const css = output.find(
	(x) => x.type === "asset" && x.fileName.endsWith(".css"),
);
if (
	!js ||
	!css ||
	!licenses ||
	output.length !== 3 ||
	js.imports.length ||
	js.dynamicImports.length
)
	throw Error(`Unexpected output: ${output.map((x) => x.fileName).join(", ")}`);
const files = {};
for (const name of await readdir("public/fonts")) {
	const path = `/fonts/${name}`;
	if (name.endsWith(".woff2")) {
		files[path] =
			`data:font/woff2;base64,${await readFile(`public${path}`, "base64")}`;
	} else if (name.endsWith(".txt"))
		files[path] = await readFile(`public${path}`, "utf8");
}
files["/sample-portrait.svg"] =
	"data:image/svg+xml;base64," +
	(await readFile("public/sample-portrait.svg", "base64"));
const sheet = String(css.source);
for (const [, ref] of sheet.matchAll(/url\(\s*["']?([^"')]+)/g)) {
	if (!ref.startsWith("data:") && !Object.hasOwn(files, ref))
		throw Error(`Missing asset: ${ref}`);
}
const code = js.code.replace(/<\/script/gi, "<\\/script");
if (/<\/script/i.test(sheet)) throw Error("Unexpected CSS closing tag");
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f8f6ef">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-src blob:; base-uri 'none'; form-action 'none'">
<link rel="icon" href="data:,"><title>綴り庭 ｜ ローカル版</title>
<script type="text/plain" id="licenses">${String(licenses.source).replace(/<\/script/gi, "<\\/script")}</script>
<script type="application/json" id="local-files">${JSON.stringify(files).replaceAll("<", "\\u003c")}</script>
<script type="text/plain" id="local-style">${sheet}</script>
</head><body><div id="root">綴り庭を起動しています。画面が変わらない場合はJavaScriptとIndexedDBに対応したビューアで開いてください。</div>
<script>${code}</script></body></html>`;
await mkdir("dist-local", { recursive: true });
await writeFile("dist-local/tsuzuriniwa.html", html);
console.log("dist-local/tsuzuriniwa.html", Buffer.byteLength(html), "bytes");
