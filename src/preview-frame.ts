import type { loadHtml } from "./artifact";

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

export function previewFrame(item: Awaited<ReturnType<typeof loadHtml>>) {
	const frame = document.createElement("iframe");
	frame.title = item.title;
	frame.sandbox.add("allow-scripts");
	const key = `tsuzuri-preview:${item.token}`;
	let start = "";
	try {
		start = bookmark(JSON.parse(localStorage.getItem(key) ?? "null")) ?? "";
	} catch {
		/* Optional bookmark. */
	}
	function receive(event: MessageEvent) {
		if (event.source !== frame.contentWindow || event.origin !== "null") return;
		const position = bookmark(event.data);
		if (position)
			try {
				localStorage.setItem(key, position);
			} catch {
				/* Storage can be unavailable. */
			}
	}
	window.addEventListener("message", receive);
	const url = URL.createObjectURL(item.file);
	frame.addEventListener("load", () => URL.revokeObjectURL(url), {
		once: true,
	});
	frame.src = `${url}#tsuzuri-preview=${encodeURIComponent(start)}`;
	function dispose() {
		window.removeEventListener("message", receive);
		window.removeEventListener("pagehide", hide);
		URL.revokeObjectURL(url);
		frame.remove();
	}
	function hide(e: PageTransitionEvent) {
		if (!e.persisted) dispose();
	}
	window.addEventListener("pagehide", hide);
	return { frame, dispose };
}
