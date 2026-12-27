// Plain script shared by file:// and static sites. No editor runtime.
(() => {
	const get = (id) => document.getElementById(id);
	const { edition, initial, both, images, font } = JSON.parse(
		get("config").textContent,
	);
	const preview =
		window.parent !== window &&
		location.protocol === "blob:" &&
		window.origin === "null" &&
		location.hash.startsWith("#tsuzuri-preview=");
	const key = `tsuzuri-reader-v1:${edition}`;
	for (const img of document.querySelectorAll("[data-image]"))
		img.src = images[img.dataset.image];
	const paper = get("paper"),
		book = get("book"),
		one = get("one");
	const blocks = Array.from(book.querySelectorAll(".story"));
	const chapters = Array.from(book.querySelectorAll("section"));
	let current = 0,
		mode = initial,
		saved,
		active = false;
	function screen(id) {
		active = id === "reading";
		for (const name of ["title", "index", "reading"])
			get(name).hidden = name !== id;
		window.scrollTo(0, 0);
	}
	function valid(v) {
		return (
			v &&
			Number.isInteger(v.i) &&
			blocks[v.i] &&
			blocks[v.i].parentElement === chapters[v.chapter] &&
			(v.mode === "page" || v.mode === "scroll") &&
			(both || v.mode === initial)
		);
	}
	try {
		const v = JSON.parse(
			preview
				? decodeURIComponent(location.hash.slice("#tsuzuri-preview=".length))
				: localStorage.getItem(key),
		);
		if (valid(v)) saved = v;
	} catch {}
	function remember() {
		const chapter = chapters.indexOf(blocks[current].parentElement);
		const title = chapters[chapter].querySelector("h2").textContent;
		get("location").textContent = `${title}　${current + 1} / ${blocks.length}`;
		if (saved?.i === current && saved.mode === mode) return;
		saved = { i: current, mode, chapter };
		try {
			if (preview)
				window.parent.postMessage(saved, new URL(location.href).origin);
			else localStorage.setItem(key, JSON.stringify(saved));
		} catch {}
	}
	function home() {
		get("resume").hidden = !saved;
		screen("title");
	}
	function align() {
		const b = blocks[current];
		const at = b.previousElementSibling;
		paper.scrollTop = (at?.tagName === "H2" ? at : b).offsetTop;
	}
	function open(i) {
		current = i;
		screen("reading");
		const scrolling = mode === "scroll";
		book.hidden = !scrolling;
		one.hidden = scrolling;
		get("steps").hidden = scrolling;
		get("switch").textContent = scrolling ? "ページ表示" : "スクロール表示";
		one.replaceChildren();
		if (scrolling) align();
		else {
			one.append(blocks[current].cloneNode(true));
			const last = i === blocks.length - 1;
			get("next").hidden = last;
			get("finish").hidden = !last;
			get("prev").disabled = i === 0;
			paper.scrollTop = 0;
		}
		aligned = paper.scrollTop;
		remember();
	}
	function track() {
		if (!active || mode !== "scroll") return;
		let lo = 0,
			hi = blocks.length;
		while (lo + 1 < hi) {
			const mid = (lo + hi) >> 1;
			if (blocks[mid].offsetTop <= paper.scrollTop + paper.clientHeight * 0.25)
				lo = mid;
			else hi = mid;
		}
		if (
			paper.scrollTop > 0 &&
			paper.scrollTop + paper.clientHeight >= paper.scrollHeight - 1
		)
			lo = blocks.length - 1;
		if (lo !== current) {
			current = lo;
			remember();
		}
	}
	// Keep programmatic jumps near the end from advancing the bookmark.
	let aligned = 0;

	paper.addEventListener(
		"scroll",
		() => {
			if (paper.scrollTop !== aligned) {
				aligned = paper.scrollTop;
				track();
			}
		},
		{ passive: true },
	);
	for (const button of document.querySelectorAll("[data-start]"))
		button.onclick = () => open(Number(button.dataset.start));
	for (const button of document.querySelectorAll("[data-home]"))
		button.onclick = home;
	for (const button of document.querySelectorAll("[data-list]"))
		button.onclick = () => screen("index");
	get("resume").onclick = () => {
		mode = saved.mode;
		open(saved.i);
	};
	get("prev").onclick = () => open(current - 1);
	get("next").onclick = () => open(current + 1);
	// A native click is cancelled by touch scrolling. Bind only the scroll
	// originals: cloneNode used for the page does not copy these listeners.
	if (both) {
		blocks.forEach((block, i) => {
			block.onclick = () => {
				if (!active || mode !== "scroll") return;
				mode = "page";
				open(i);
			};
		});
	}
	get("switch").hidden = !both;
	get("switch").onclick = () => {
		mode = mode === "page" ? "scroll" : "page";
		open(current);
	};
	if (saved) mode = saved.mode;
	home();
	let waiting = true;
	function finish(ok) {
		if (!waiting) return;
		waiting = false;
		clearTimeout(timer);
		if (ok) {
			const root = document.documentElement;
			const fallback =
				getComputedStyle(root).getPropertyValue("--reading-font");
			root.style.setProperty("--reading-font", `"${font}", ${fallback}`);
			if (active && mode === "scroll") {
				align();
				aligned = paper.scrollTop;
			}
		} else {
			get("notice").hidden = false;
			setTimeout(() => {
				get("notice").hidden = true;
			}, 6000);
		}
	}
	const timer = setTimeout(() => finish(false), 5000);
	try {
		document.fonts.load(`400 1em "${font}"`, "庭A").then(
			(f) => finish(f.length >= 2),
			() => finish(false),
		);
	} catch {
		finish(false);
	}
})();
