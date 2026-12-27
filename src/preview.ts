import { loadHtml } from "./artifact";

// The untrusted frame cannot choose a storage key or ask for any editor data.
function bookmark(data: unknown) {
	if (!data || typeof data !== "object") return;
	const { i, chapter, mode } = data as Record<string, unknown>;
	if (
		typeof i === "number" &&
		Number.isSafeInteger(i) &&
		i >= 0 &&
		typeof chapter === "number" &&
		Number.isSafeInteger(chapter) &&
		chapter >= 0 &&
		(mode === "page" || mode === "scroll")
	)
		return JSON.stringify({ i, chapter, mode });
}

async function open() {
	const item = await loadHtml(location.hash.slice(1));
	const frame = document.createElement("iframe");
	frame.title = document.title = item.title;
	frame.sandbox.add("allow-scripts");
	const key = `tsuzuri-preview:${item.token}`;
	let start = "";
	try {
		start = bookmark(JSON.parse(localStorage.getItem(key) ?? "null")) ?? "";
	} catch {
		/* Optional bookmark. */
	}
	window.addEventListener("message", (event) => {
		if (event.source !== frame.contentWindow || event.origin !== "null") return;
		const position = bookmark(event.data);
		if (position)
			try {
				localStorage.setItem(key, position);
			} catch {
				/* Storage can be unavailable. */
			}
	});
	const url = URL.createObjectURL(item.file);
	frame.addEventListener("load", () => URL.revokeObjectURL(url), {
		once: true,
	});
	frame.src = `${url}#tsuzuri-preview=${encodeURIComponent(start)}`;
	window.addEventListener("pagehide", (e) => {
		if (!e.persisted) URL.revokeObjectURL(url);
	});
	document.body.replaceChildren(frame);
}
open().catch(() => {
	document.body.textContent =
		"生成済みHTMLを開けません。作品出力画面から開き直してください。";
});
