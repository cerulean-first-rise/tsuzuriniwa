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
	function supplyImages(node) {
		for (const img of node.querySelectorAll("[data-image]"))
			if (!img.hasAttribute("src")) img.src = images[img.dataset.image];
	}
	supplyImages(get("title"));
	const paper = get("paper"),
		book = get("book"),
		one = get("one");
	const ending = book.querySelector(".end");
	// Keep the original chapter indices and absolute bookmark IDs, including
	// empty chapters. Detach before the reading screen is ever shown.
	const blocks = [],
		owners = [];
	for (const [index, node] of book.querySelectorAll("section").entries()) {
		const heading = node.querySelector("h2");
		const stories = node.querySelectorAll(".story");
		const chapter = {
			index,
			node,
			title: heading.textContent,
			start: blocks.length,
			count: stories.length,
		};
		heading.remove();
		for (const block of stories) {
			owners.push(chapter);
			blocks.push(block);
		}
	}
	book.replaceChildren();
	const jump = document.createElement("div");
	jump.id = "jump";
	jump.hidden = true;
	function button(label, action) {
		const el = document.createElement("button");
		el.type = "button";
		el.textContent = label;
		el.onclick = action;
		return el;
	}
	const line = document.createElement("div");
	line.className = "nav-line";
	const position = button("", () => expand(slider.hidden));
	position.className = "nav-position";
	const slider = document.createElement("input");
	slider.type = "range";
	slider.min = "1";
	slider.setAttribute("aria-label", "章内のブロック番号");
	line.append(
		button("先頭へ", () => go(1)),
		position,
		button("末尾へ", () => go(owners[current].count)),
	);
	jump.append(line, slider);
	get("reading").append(jump);
	let drag = null,
		aligned = 0;
	function expand(value) {
		slider.hidden = !value;
		position.setAttribute("aria-expanded", String(value));
		if (!value) drag = null;
		if (!jump.hidden) {
			display();
			// Moving the dock can clamp scrollTop near the end. Keep the bookmark.
			const block = blocks[current];
			if (block.offsetTop >= paper.scrollTop + paper.clientHeight) align();
			else aligned = paper.scrollTop;
		}
	}
	expand(false);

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
			owners[v.i]?.index === v.chapter &&
			Number.isInteger(v.chapter) &&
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
	function display(candidate) {
		const c = owners[current];
		const n = candidate ?? current - c.start + 1;
		const label = `${n} / ${c.count}`;
		if (candidate === undefined)
			get("location").textContent = jump.hidden
				? `${c.title}　${label}`
				: c.title;
		if (!jump.hidden) {
			position.textContent = `${label} ${slider.hidden ? "⌃" : "⌄"}`;
			slider.value = String(n);
		}
	}
	function remember() {
		display();
		const chapter = owners[current].index;
		if (saved?.i === current && saved.mode === mode) return;
		saved = { i: current, mode, chapter };
		try {
			if (preview) {
				// file-backed Blob URLs can have an opaque origin. Only send the
				// bookmark (indices and mode) to the embedding window.
				const origin = new URL(location.href).origin;
				window.parent.postMessage(
					saved,
					origin === "null" || origin === "file://" ? "*" : origin,
				);
			} else localStorage.setItem(key, JSON.stringify(saved));
		} catch {}
	}
	function home() {
		get("resume").hidden = !saved;
		screen("title");
	}
	function align() {
		paper.scrollTop =
			current === owners[current].start ? 0 : blocks[current].offsetTop;
		aligned = paper.scrollTop;
	}
	function measure() {
		if (!active || mode !== "scroll") return;
		// Compare against the height available with the dock removed.
		const height =
			paper.clientHeight +
			(jump.hidden
				? 0
				: jump.offsetHeight +
					parseFloat(getComputedStyle(get("reading")).rowGap));
		const visible =
			owners[current].count > 1 && book.offsetHeight > height + 120;
		if (visible === !jump.hidden) return;
		jump.hidden = !visible;
		if (!visible) expand(false);
		display();
	}
	function chapterLink(label, target) {
		const el = button(label, () => open(target.start));
		el.className = "chapter-link";
		const title = document.createElement("small");
		title.textContent = target.title;
		el.append(title);
		return el;
	}
	function open(i) {
		current = i;
		const c = owners[i],
			previous = owners[c.start - 1],
			next = owners[c.start + c.count];
		screen("reading");
		const scrolling = mode === "scroll";
		jump.hidden = true;
		expand(false);
		book.hidden = !scrolling;
		one.hidden = scrolling;
		get("steps").hidden = scrolling;
		get("switch").textContent = scrolling ? "ページ表示" : "スクロール表示";
		one.replaceChildren();
		book.replaceChildren();
		if (scrolling) {
			if (previous) book.append(chapterLink("← 前の章へ", previous));
			supplyImages(c.node);
			book.append(c.node, next ? chapterLink("次の章へ →", next) : ending);
			slider.max = String(c.count);
			display();
			measure();
			align();
		} else {
			const copy = blocks[i].cloneNode(true);
			supplyImages(copy);
			one.append(copy);
			const last = i === blocks.length - 1;
			const forward = get("next");
			forward.hidden = last;
			forward.textContent = "次へ";
			if (next && i + 1 === next.start) {
				forward.textContent = "次の章へ";
				const title = document.createElement("small");
				title.textContent = next.title;
				forward.append(title);
			}
			get("finish").hidden = !last;
			get("prev").disabled = i === 0;
			get("prev").textContent = previous && i === c.start ? "前の章へ" : "前へ";
			paper.scrollTop = 0;
		}
		remember();
	}
	function go(n) {
		if (jump.hidden || !active || mode !== "scroll") return;
		current = owners[current].start + n - 1;
		align();
		remember();
	}
	function previewNumber(e) {
		const ratio = Math.max(
			0,
			Math.min(1, (e.clientX - drag.left) / drag.width),
		);
		return 1 + Math.round(ratio * (owners[current].count - 1));
	}
	slider.onpointerdown = (e) => {
		if (!e.isPrimary || e.button !== 0) return;
		e.preventDefault();
		const rect = slider.getBoundingClientRect();
		slider.setPointerCapture(e.pointerId);
		drag = { id: e.pointerId, left: rect.left + 12, width: rect.width - 24 };
		display(previewNumber(e));
	};
	slider.onpointermove = (e) => {
		if (drag?.id === e.pointerId) display(previewNumber(e));
	};
	slider.onpointerup = (e) => {
		if (drag?.id !== e.pointerId) return;
		const n = previewNumber(e);
		drag = null;
		go(n);
	};
	slider.onlostpointercapture = (e) => {
		if (drag?.id !== e.pointerId) return;
		drag = null;
		display();
	};
	slider.oninput = () => {
		if (!drag) go(slider.valueAsNumber);
	};
	function track() {
		if (!active || mode !== "scroll" || drag || paper.scrollTop === aligned)
			return;
		aligned = paper.scrollTop;
		const c = owners[current];
		let lo = c.start,
			hi = c.start + c.count;
		const readingLine = aligned + paper.clientHeight * 0.4;
		if (aligned > 0) {
			if (aligned + paper.clientHeight >= paper.scrollHeight - 1) lo = hi - 1;
			else
				while (lo + 1 < hi) {
					const mid = (lo + hi) >>> 1;
					if (blocks[mid].offsetTop <= readingLine) lo = mid;
					else hi = mid;
				}
		}
		if (lo !== current) {
			current = lo;
			remember();
		}
	}
	paper.addEventListener("scroll", track, { passive: true });
	const observer = new ResizeObserver(measure);
	observer.observe(book);
	// Observe the outer viewport, not the paper that the dock itself resizes.
	observer.observe(get("reading"));
	ending.querySelector("button").onclick = home;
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
				measure();
				align();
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
