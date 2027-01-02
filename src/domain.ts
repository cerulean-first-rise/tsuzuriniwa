export const initialChapterName = "無題の章";
export const id = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
		v.toString(16).padStart(2, "0"),
	).join("");
export function ensure(
	ok: unknown,
	message = "参照が一致しません。再読み込み前に入力を控えてください。",
): asserts ok {
	if (!ok) throw Error(message);
}
export type Entry = { id: string; workId: string; name: string };
export type Person = Entry & {
	standard: string;
	aliases: string[];
	category: string;
};
export type ImageInfo = Entry & {
	width: number;
	height: number;
	cols: number;
	rows: number;
};
export type Rect = { x: number; y: number; w: number; h: number };
export type Face = Entry & {
	// An older registration moved past the representative of this image cell.
	secondary?: true;
	person: string;
	image: string;
	rect: Rect;
	category: string;
};
export type Kind = "会話" | "地の文" | "未設定";
export type Block = {
	id: string;
	workId: string;
	chapter: string;
	sortOrder: number;
	rawText: string;
	kind: Kind;
	manual: boolean;
	dialogue: null | { person: string; face: string; name: string };
};
export type PresetSlot = {
	column: number;
	row: number;
	name: string;
	category: string;
};
export type Preset = Entry & {
	cols: number;
	rows: number;
	slots: PresetSlot[];
	createdAt: number;
	updatedAt: number;
};
export const minSize = 14,
	maxSize = 26;
export type Reading = {
	theme?: import("./themes").Theme;
	font: "mincho" | "gothic";
	size: number;
};
export const defaultReading: Reading = { font: "mincho", size: 19 };
export type Publication = {
	title: string;
	author: string;
	mode: "page" | "scroll" | "both";
	initial: "page" | "scroll";
};
export function publication(w: Work): Publication {
	return (
		w.publication ?? {
			title: w.title,
			author: "",
			mode: "both",
			initial: "page",
		}
	);
}
export function originals(w: Work) {
	return w.cover ? [...w.images, w.cover] : w.images;
}
export type Work = {
	publication?: Publication;
	cover?: ImageInfo;
	reading?: Reading;
	checks?: import("./checks").Inspection[];
	presets: Preset[];
	id: string;
	title: string;
	revision: number;
	updated: number;
	show: boolean;
	chapters: (Entry & { sortOrder: number })[];
	people: Person[];
	images: ImageInfo[];
	faces: Face[];
	categories: (Entry & { type: "人物" | "表情"; parent?: string })[];
	position?: { chapter: string; block?: string; index: number };
};
export function create(title: string): Work {
	ensure(title.trim(), "作品タイトルを入力してください");
	const workId = id();
	return {
		id: workId,
		title,
		revision: 0,
		updated: Date.now(),
		show: true,
		chapters: [{ id: id(), workId, name: initialChapterName, sortOrder: 0 }],
		people: [],
		images: [],
		faces: [],
		presets: [],
		categories: [],
	};
}
export const blank = (
	workId: string,
	chapter: string,
	rawText = "",
): Block => ({
	id: id(),
	workId,
	chapter,
	rawText,
	kind: "未設定",
	manual: false,
	dialogue: null,
	sortOrder: 0,
});
export function region(a: ImageInfo, c: number, r: number) {
	const { width: w, height: h, cols, rows } = a;
	ensure(
		[cols, rows, c, r, w, h].every(Number.isSafeInteger) &&
			cols > 0 &&
			rows > 0 &&
			cols <= w &&
			rows <= h &&
			c >= 0 &&
			r >= 0 &&
			c < cols &&
			r < rows,
		"列・行は画像サイズ以内の正の整数を指定してください",
	);
	const x = Math.floor((c * w) / cols),
		y = Math.floor((r * h) / rows);
	return {
		x,
		y,
		w: Math.floor(((c + 1) * w) / cols) - x,
		h: Math.floor(((r + 1) * h) / rows) - y,
	};
}
export const categoryDepth = 3;
type Category = Work["categories"][number];
export function categoryTree(items: Category[]) {
	const groups = new Map<string, Category[]>();
	for (const c of items) {
		const key = c.parent ?? "";
		const siblings = groups.get(key) ?? [];
		siblings.push(c);
		groups.set(key, siblings);
	}
	return groups;
}
export function categoryLabel(w: Work, key: string) {
	const names = [];
	for (let depth = 0; depth < categoryDepth; depth++) {
		const item = w.categories.find((c) => c.id === key);
		if (!item) return "未分類";
		names.unshift(item.name);
		if (!item.parent) return names.join(" / ");
		key = item.parent;
	}
	return "未分類";
}
export function expressionKey(person: string, category: string, name: string) {
	return JSON.stringify([person, category, name.trim()]);
}
export function conflict(w: Work, x: Pick<Face, "name" | "category">) {
	return `同名の表情があります：「${x.name.trim()}」（${categoryLabel(w, x.category)}）`;
}
function uniqueName(w: Work, names: Set<string>, x: PresetSlot | Face) {
	const key = expressionKey("person" in x ? x.person : "", x.category, x.name);
	if (names.has(key)) throw Error(conflict(w, x));
	names.add(key);
}
export function validate(w: Work, blocks: Block[]) {
	ensure(w.title.trim() && w.chapters.length);
	if (w.publication) {
		const { title, author, mode, initial } = w.publication;
		ensure(
			title.trim() &&
				typeof author === "string" &&
				["page", "scroll", "both"].includes(mode) &&
				["page", "scroll"].includes(initial),
			"公開用作品情報を確認してください",
		);
	}
	if (w.cover) ensure(w.cover.cols === 1 && w.cover.rows === 1);
	if (w.reading !== undefined) {
		const { font, size } = w.reading;
		ensure(
			(font === "mincho" || font === "gothic") &&
				Number.isInteger(size) &&
				size >= minSize &&
				size <= maxSize,
			"本文表示設定が正しくありません",
		);
	}
	const keys = new Set([w.id]);
	for (const e of [
		...w.chapters,
		...w.people,
		...originals(w),
		...w.categories,
		...w.faces,
		...w.presets,
	]) {
		ensure(
			e.workId === w.id && !keys.has(e.id) && e.name.trim(),
			"名前と作品の所属を確認してください",
		);
		keys.add(e.id);
	}
	w.chapters.forEach((c, i) => {
		ensure(c.sortOrder === i);
	});
	for (const preset of w.presets) checkPreset(w, preset);
	for (const a of originals(w)) region(a, 0, 0);
	// Validate every reference once per save without scanning the entire library per block.
	const categories = new Map(w.categories.map((c) => [c.id, c]));
	const siblings = new Set<string>();
	for (const c of w.categories) {
		// Bounded parent walks reject cycles even in imported data.
		let node = c;
		for (let depth = 1; node.parent !== undefined; depth++) {
			const parent = categories.get(node.parent);
			ensure(
				node.type === "表情" &&
					parent?.type === "表情" &&
					depth < categoryDepth,
				"表情カテゴリの親が不正です（循環または階層超過）",
			);
			node = parent;
		}
		const k = JSON.stringify([c.type, c.parent, c.name.trim()]);
		ensure(!siblings.has(k), "カテゴリが重複しています");
		siblings.add(k);
	}
	const images = new Map(w.images.map((a) => [a.id, a]));
	const people = new Set(w.people.map((p) => p.id));
	const owners = new Map<string, string>();
	const category = (key: string, type: string) =>
		!key || categories.get(key)?.type === type;
	for (const p of w.people) ensure(category(p.category, "人物"));
	const names = new Set<string>();
	const represented = w.faces.some((f) => f.secondary)
		? new Set<string>()
		: undefined;
	for (const f of w.faces) {
		const a = images.get(f.image),
			{ x, y, w: width, h } = f.rect;
		ensure(a && category(f.category, "表情") && people.has(f.person));
		ensure(
			[x, y, width, h].every(Number.isSafeInteger) &&
				x >= 0 &&
				y >= 0 &&
				width > 0 &&
				h > 0 &&
				x + width <= a.width &&
				y + h <= a.height,
			"画像の範囲外です",
		);
		if (represented) {
			const slot = faceCell(a, f);
			if (f.secondary)
				ensure(represented.has(slot), "画像のマスに対応する表情がありません");
			else represented.add(slot);
		}
		uniqueName(w, names, f);
		owners.set(f.id, f.person);
	}
	const counts = new Map(w.chapters.map((c) => [c.id, 0]));
	for (const b of blocks) {
		ensure(
			b.workId === w.id &&
				!keys.has(b.id) &&
				counts.get(b.chapter) === b.sortOrder,
		);
		keys.add(b.id);
		counts.set(b.chapter, b.sortOrder + 1);
		const d = b.dialogue;
		if (d)
			ensure(
				b.kind === "会話" &&
					owners.has(d.face) &&
					owners.get(d.face) === d.person,
			);
	}
}
export function assign(w: Work, all: Block[], b: Block, f: Face): Block {
	const p = w.people.find((x) => x.id === f.person),
		i = all.findIndex((x) => x.id === b.id);
	ensure(
		i >= 0 &&
			b.workId === w.id &&
			b.kind === "会話" &&
			p &&
			w.faces.some(
				(x) => x.id === f.id && x.person === p.id && x.workId === w.id,
			),
	);
	const last = all
		.slice(0, i)
		.findLast((x) => x.workId === w.id && x.dialogue?.person === p.id);
	return {
		...b,
		dialogue: {
			person: p.id,
			face: f.id,
			name:
				b.dialogue?.person === p.id
					? b.dialogue.name
					: (last?.dialogue?.name ?? p.standard),
		},
	};
}
export type Token = {
	start: number;
	end: number;
	text: string;
	reading?: string;
	dots?: boolean;
};
export function parse(raw: string) {
	const tokens: Token[] = [];
	let pos = 0;
	const plain = (end: number) => {
		if (end > pos) tokens.push({ start: pos, end, text: raw.slice(pos, end) });
	};
	for (const m of raw.matchAll(
		/《《([^《》]+)》》|(?:｜([^｜《》]+)|(?<![\p{Script=Han}々])([\p{Script=Han}々]+))《([^《》]+)》/gu,
	)) {
		const start = m.index ?? 0;
		// Keep nested or half-closed markup literal instead of interpreting its inner fragment.
		if (raw[start - 1] === "《" || raw[start + m[0].length] === "》") continue;
		plain(start);
		pos = start + m[0].length;
		tokens.push({
			start,
			end: pos,
			text: m[1] ?? m[2] ?? m[3],
			dots: !!m[1],
			reading: m[4],
		});
	}
	plain(raw.length);
	return tokens;
}
export const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
export function decorate(
	raw: string,
	t: Token,
	mode: "ルビ" | "傍点" | "削除",
	reading: string,
) {
	const before = raw.slice(t.start, t.end);
	ensure(
		before === t.text ||
			parse(raw).some(
				(x) =>
					x.start === t.start &&
					x.end === t.end &&
					x.text === t.text &&
					(x.reading || x.dots),
			),
		"既存の装飾と重なっています",
	);
	if (!t.reading && !t.dots) {
		ensure(
			!parse(raw).some(
				(x) => (x.reading || x.dots) && x.start < t.end && x.end > t.start,
			),
			"既存の装飾と重なっています",
		);
		const segments = segmenter.segment(raw);
		ensure(
			t.start < t.end &&
				segments.containing(t.start)?.index === t.start &&
				(t.end === raw.length || segments.containing(t.end)?.index === t.end),
			"文字の境界を選んでください",
		);
	}
	if (mode !== "削除")
		ensure(
			!/[｜《》\n]/.test(t.text),
			"改行や装飾記号を含まない範囲を選んでください",
		);
	if (mode === "ルビ")
		ensure(
			reading.trim() && !/[｜《》\n]/.test(reading),
			"読みを入力してください（装飾記号・改行は不可）",
		);
	const mark = t.reading && !before.startsWith("｜") ? "" : "｜";
	const value =
		mode === "削除"
			? t.text
			: mode === "傍点"
				? `《《${t.text}》》`
				: `${mark + t.text}《${reading}》`;
	return raw.slice(0, t.start) + value + raw.slice(t.end);
}
// Textarea selection offsets use LF even when restored source text contains CRLF.
export function sourceOffset(raw: string, offset: number) {
	if (!raw.includes("\r\n")) return offset;
	let index = 0;
	for (let n = 0; n < offset && index < raw.length; n++) {
		index += raw[index] === "\r" && raw[index + 1] === "\n" ? 2 : 1;
	}
	return index;
}
export function split(b: Block, start?: number, end = start) {
	const s = b.rawText;
	for (const t of parse(s))
		if (t.dots || t.reading)
			ensure(
				start === undefined
					? !s.slice(t.start, t.end).includes("\n")
					: start <= t.start || start >= t.end,
				"装飾の途中では分割できません",
			);
	if (start !== undefined) {
		ensure(start === end, "範囲選択を解除し、カーソルを置いてください");
		if (!start || start === s.length) return [b];
		ensure(
			segmenter.segment(s).containing(start)?.index === start,
			"文字の境界を選んでください",
		);
	}
	const lines =
		start === undefined
			? s.split("\n").filter((x) => x.trim())
			: [s.slice(0, start), s.slice(start)];
	return lines.length
		? lines.map((rawText, i): Block => {
				const kind =
					b.manual || start !== undefined
						? b.kind
						: rawText.trimStart().startsWith("「")
							? "会話"
							: "地の文";
				return {
					...b,
					id: i ? id() : b.id,
					rawText,
					kind,
					dialogue: !i && kind === "会話" ? b.dialogue : null,
				};
			})
		: [b];
}
export const merge = (a: Block, b: Block) => ({
	...a,
	rawText: [a.rawText, b.rawText].filter(Boolean).join("\n"),
});

export function checkPreset(w: Work, p: Preset) {
	ensure(p.workId === w.id && p.name.trim(), "プリセット名を入力してください");
	ensure(
		!w.presets.some((x) => x.id !== p.id && x.name === p.name.trim()),
		"同じプリセット名があります",
	);
	checkLayout(w, p);
}
export type Layout = Pick<Preset, "cols" | "rows" | "slots">;
function checkLayout(w: Work, p: Layout) {
	ensure(
		Number.isSafeInteger(p.cols) &&
			Number.isSafeInteger(p.rows) &&
			p.cols > 0 &&
			p.rows > 0 &&
			Number.isSafeInteger(p.cols * p.rows),
		"列・行に正の整数を指定してください",
	);
	ensure(p.slots.length, "表情名を1件以上入力してください");
	const cells = new Set<string>(),
		names = new Set<string>();
	for (const slot of p.slots) {
		const { column, row, name, category } = slot;
		const cell = `${column}:${row}`;
		ensure(
			Number.isInteger(column) &&
				Number.isInteger(row) &&
				column >= 0 &&
				row >= 0 &&
				column < p.cols &&
				row < p.rows &&
				!cells.has(cell),
			"マスの重複または範囲外です",
		);
		ensure(name.trim(), `表情名が空欄または重複しています：${name}`);
		ensure(
			!category ||
				w.categories.some((c) => c.type === "表情" && c.id === category),
			"表情カテゴリを確認してください",
		);
		cells.add(cell);
		uniqueName(w, names, slot);
	}
}
// Recover the grid cell from region()'s rounded-down top-left pixel.
export function cellOf(a: ImageInfo, rect: Rect) {
	return {
		column: Math.ceil((rect.x * a.cols) / a.width),
		row: Math.ceil((rect.y * a.rows) / a.height),
	};
}
export function occupiedCells(images: ImageInfo[], faces: Face[]) {
	const byId = new Map(images.map((a) => [a.id, a]));
	const used = new Map<string, Set<number>>();
	for (const f of faces) {
		const a = byId.get(f.image);
		if (!a) continue;
		const { column, row } = cellOf(a, f.rect);
		const slots = used.get(a.id) ?? new Set<number>();
		slots.add(row * a.cols + column);
		used.set(a.id, slots);
	}
	return used;
}
// Refill only visible slots. Hidden rows (including other people) never shift.
export function moveVisible<T extends Entry>(
	all: T[],
	visible: Entry[],
	from: number,
	to: number,
) {
	ensure(
		Number.isInteger(from) &&
			Number.isInteger(to) &&
			visible[from] &&
			visible[to],
	);
	const ids = new Set(visible.map((x) => x.id));
	const selected = all.filter((x) => ids.has(x.id));
	ensure(
		selected.length === visible.length &&
			selected.every((x, i) => x.id === visible[i].id),
	);
	const [moving] = selected.splice(from, 1);
	selected.splice(to, 0, moving);
	let i = 0;
	return all.map((x) => (ids.has(x.id) ? selected[i++] : x));
}
function faceCell(a: ImageInfo, f: Face) {
	const { column, row } = cellOf(a, f.rect);
	return `${f.person}:${a.id}:${row * a.cols + column}`;
}
export function moveFaces(w: Work, visible: Entry[], from: number, to: number) {
	const reordered = moveVisible(w.faces, visible, from, to);
	const owner = w.faces.find((f) => f.id === visible[from].id)?.person;
	const images = new Map(w.images.map((a) => [a.id, a]));
	const keys = new Map<string, string>();
	const representative = new Map<string, string>();
	for (const f of w.faces) {
		if (f.person !== owner) continue;
		const a = images.get(f.image);
		ensure(a);
		const key = faceCell(a, f);
		keys.set(f.id, key);
		if (!f.secondary) representative.set(key, f.id);
	}
	ensure(visible.every((f) => keys.has(f.id)));
	// Last registration wins on the grid even after a list drag. Mark only
	// older faces that now follow it; a new registration still wins naturally.
	const seen = new Set<string>();
	return reordered.map((f): Face => {
		const key = keys.get(f.id);
		if (!key) return f;
		const secondary = seen.has(key);
		if (representative.get(key) === f.id) seen.add(key);
		if (secondary === !!f.secondary) return f;
		const next = { ...f };
		if (secondary) next.secondary = true;
		else delete next.secondary;
		return next;
	});
}
export function registeredSlots(w: Work, a: ImageInfo, person: string) {
	const result = new Map<number, PresetSlot>();
	for (const f of w.faces) {
		if (f.image !== a.id || f.person !== person || f.secondary) continue;
		const { column, row } = cellOf(a, f.rect);
		result.set(row * a.cols + column, {
			column,
			row,
			name: f.name,
			category: f.category,
		});
	}
	return result;
}

export function categorize(
	w: Work,
	person: string,
	ids: Set<string>,
	category: string,
) {
	let count = 0;
	const faces = w.faces.map((f) => {
		if (!ids.has(f.id)) return f;
		ensure(f.person === person);
		count++;
		return { ...f, category };
	});
	ensure(count && count === ids.size);
	const next = { ...w, faces };
	validate(next, []);
	return next;
}
export function registerLayout(
	w: Work,
	p: Layout,
	image: string,
	person: string,
	targets = new Map<number, Face>(),
): Work {
	const a = w.images.find((x) => x.id === image);
	ensure(
		a && w.people.some((x) => x.id === person),
		"元画像・人物を選択してください",
	);
	checkLayout(w, p);
	ensure(
		p.cols === a.cols && p.rows === a.rows,
		"画像とプリセットの列・行が一致しません",
	);
	const changes = new Map<string, PresetSlot>();
	const added: Face[] = [];
	for (const x of p.slots) {
		const original = targets.get(x.row * a.cols + x.column);
		if (original) {
			ensure(!changes.has(original.id));
			changes.set(original.id, x);
		} else
			added.push({
				workId: w.id,
				id: id(),
				person,
				image,
				category: x.category,
				name: x.name.trim(),
				rect: region(a, x.column, x.row),
			});
	}
	ensure(changes.size === targets.size, "変更対象のマスが一致しません");
	// Apply the complete replacement set before checking names. This permits
	// swapping names and assigning a released name to a newly added face.
	const faces = w.faces.map((f) => {
		const x = changes.get(f.id);
		if (!x) return f;
		const original = targets.get(x.row * a.cols + x.column);
		const cell = cellOf(a, f.rect);
		ensure(
			f.person === person &&
				f.image === image &&
				cell.column === x.column &&
				cell.row === x.row &&
				original?.name === f.name &&
				original.category === f.category,
			"表情が別画面で変更されました。マスの変更を取り消して選び直してください。",
		);
		changes.delete(f.id);
		return { ...f, name: x.name.trim(), category: x.category };
	});
	ensure(!changes.size, "変更対象の表情がありません");
	const next = { ...w, faces: [...faces, ...added] };
	validate(next, []);
	return next;
}

// The category ID, not its path, owns all assignments.
type CategoryRecord = Work["categories"][number];
export function categoryInUse(w: Work, key: string) {
	if (w.categories.some((c) => c.parent === key)) return "子カテゴリがあります";
	if (w.people.some((p) => p.category === key)) return "人物が使用中です";
	if (w.faces.some((f) => f.category === key)) return "表情が使用中です";
	if (w.presets.some((p) => p.slots.some((x) => x.category === key)))
		return "プリセットが使用中です";
	return "";
}
// Walk in display order. A selected ancestor already carries its entire branch.
export function categoryMovePlan(w: Work, selected: ReadonlySet<string>) {
	const tree = categoryTree(w.categories.filter((c) => c.type === "表情"));
	const roots: Category[] = [];
	const covered = new Set<string>();
	const available = new Map<string, number>();
	let height = 0;
	function visit(key: string, depth: number, inside: number) {
		for (const c of tree.get(key) ?? []) {
			const moving = selected.has(c.id);
			if (!inside && moving) roots.push(c);
			const level = inside ? inside + 1 : moving ? 1 : 0;
			if (level) {
				covered.add(c.id);
				height = Math.max(height, level);
			} else available.set(c.id, depth);
			visit(c.id, depth + 1, level);
		}
	}
	visit("", 1, 0);
	const targets = new Set(
		[...available]
			.filter(([, depth]) => depth + height <= categoryDepth)
			.map(([key]) => key),
	);
	return { roots, covered, targets };
}

function withParent(item: Category, parent: string) {
	const result = { ...item };
	if (parent) result.parent = parent;
	else delete result.parent;
	return result;
}

export function moveFaceCategories(
	w: Work,
	selected: ReadonlySet<string>,
	parent: string,
) {
	const { roots, covered, targets } = categoryMovePlan(w, selected);
	ensure(
		roots.length && [...selected].every((key) => covered.has(key)),
		"移動する表情カテゴリを選び直してください",
	);
	ensure(
		parent === "" || targets.has(parent),
		"移動先が不正です。循環または階層超過になる親は選べません",
	);
	const keys = new Set(roots.map((c) => c.id));
	const categories = w.categories.filter((c) => !keys.has(c.id));
	const names = new Set(
		categories
			.filter((c) => c.type === "表情" && (c.parent ?? "") === parent)
			.map((c) => c.name.trim()),
	);
	for (const c of roots) {
		ensure(
			!names.has(c.name.trim()),
			`移動先でカテゴリ「${c.name}」が重複します`,
		);
		names.add(c.name.trim());
		categories.push(withParent(c, parent));
	}
	const next = { ...w, categories };
	validate(next, []);
	return next;
}

export function changeCategory(
	w: Work,
	original: CategoryRecord,
	edit?: { name: string; parent: string },
) {
	const current = w.categories.find((c) => c.id === original.id);
	ensure(
		current &&
			current.type === original.type &&
			current.name === original.name &&
			current.parent === original.parent,
		"カテゴリが変更されています。選び直してください",
	);
	const categories = w.categories.filter((c) => c.id !== original.id);
	if (edit) {
		const name = edit.name.trim();
		ensure(name, "カテゴリ名を入力してください");
		const item = withParent({ ...current, name }, edit.parent);
		if (item.parent === current.parent)
			categories.splice(w.categories.indexOf(current), 0, item);
		else categories.push(item);
	} else {
		const reason = categoryInUse(w, current.id);
		ensure(!reason, reason);
	}
	const next = { ...w, categories };
	validate(next, []);
	return next;
}

export function duplicateFaceCategory(w: Work, key: string): Work {
	const tree = categoryTree(w.categories.filter((c) => c.type === "表情"));
	const source = w.categories.find((c) => c.id === key && c.type === "表情");
	ensure(source && tree.has(key), "子を持つ表情カテゴリを選び直してください");
	const siblings = tree.get(source.parent ?? "") ?? [];
	const names = new Set(siblings.map((c) => c.name.trim()));
	let name = `${source.name}（コピー）`;
	for (let n = 2; names.has(name.trim()); n++)
		name = `${source.name}（コピー${n}）`;
	const parent = { ...source, id: id(), name };
	const children: Category[] = [];
	function copyDescendants(from: string, to: string) {
		for (const child of tree.get(from) ?? []) {
			const copy = { ...child, id: id(), parent: to };
			children.push(copy);
			copyDescendants(child.id, copy.id);
		}
	}
	validate(w, []);
	copyDescendants(key, parent.id);
	const at = w.categories.indexOf(source) + 1;
	return {
		...w,
		categories: [
			...w.categories.slice(0, at),
			parent,
			...children,
			...w.categories.slice(at),
		],
	};
}
