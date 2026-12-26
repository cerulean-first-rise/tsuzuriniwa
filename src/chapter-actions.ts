import { ensure, type Block, type Work } from "./domain";

export const actions = {
	up: "上の章と結合",
	down: "下の章と結合",
	remove: "章とブロックを削除",
	clear: "全ブロックを削除",
};
export type Action = keyof typeof actions;
type Chapter = Work["chapters"][number];
type Position = NonNullable<Work["position"]>;
export type Structure = {
	removed?: Chapter;
	savedChecks?: Work["checks"];
	added?: Chapter;
	move?: { key: string; from: number; to: number };
	previous?: Position;
	next?: Position;
};

export function allowed(
	action: Action,
	i: number,
	length: number,
	count: number,
) {
	if (i < 0 || i >= length) return false;
	switch (action) {
		case "up":
			return i > 0;
		case "down":
			return i + 1 < length;
		case "remove":
			return length > 1;
		case "clear":
			return count > 0;
		default:
			return false;
	}
}

export function chapterChange(
	w: Work,
	all: Block[],
	key: string,
	action: Action,
) {
	const chapters = w.chapters;
	const i = chapters.findIndex((c) => c.id === key);
	const source = all.filter((b) => b.chapter === key);
	ensure(
		allowed(action, i, chapters.length, source.length),
		"この章では実行できません。",
	);
	const dest =
		action === "up"
			? chapters[i - 1]
			: action === "down"
				? chapters[i + 1]
				: undefined;
	const before = source.slice(),
		after: Block[] = [];
	if (dest && source.length) {
		const other = all.filter((b) => b.chapter === dest.id);
		const offset = action === "up" ? other.length : 0;
		for (const b of source)
			after.push({ ...b, chapter: dest.id, sortOrder: b.sortOrder + offset });
		if (action === "down") {
			for (const b of other) {
				before.push(b);
				after.push({ ...b, sortOrder: b.sortOrder + source.length });
			}
		}
	}
	const current = w.position?.chapter ?? chapters[0].id;
	const old = all.find(
		(b) =>
			b.chapter === current &&
			(w.position?.block
				? b.id === w.position.block
				: b.sortOrder === (w.position?.index ?? 0)),
	);
	const moved = old && after.find((b) => b.id === old.id);
	let chapter = current;
	let target = moved ?? old;
	if (current === key && !moved) {
		const fallback =
			dest ??
			(action === "clear" ? chapters[i] : (chapters[i + 1] ?? chapters[i - 1]));
		chapter = fallback.id;
		const candidates = all.filter((b) => b.chapter === chapter);
		target =
			action === "clear"
				? undefined
				: fallback.sortOrder < i
					? candidates.at(-1)
					: candidates[0];
	}
	const structure: Structure = {
		removed: action === "clear" ? undefined : chapters[i],
		previous: w.position,
		next: {
			chapter: target?.chapter ?? chapter,
			block: target?.id,
			index: target?.sortOrder ?? 0,
		},
	};
	return { before, after, structure };
}

// Replay only the affected chapter. Preserve later additions, renames and library edits.
export function chapterWork(
	w: Work,
	{ removed, added, move, previous, next }: Structure,
	reverse: boolean,
): Work {
	const chapters = w.chapters.slice();
	const entry = removed ?? added;
	if (move) {
		const from = reverse ? move.to : move.from,
			to = reverse ? move.from : move.to;
		ensure(
			chapters[from]?.id === move.key &&
				Number.isInteger(to) &&
				to >= 0 &&
				to < chapters.length,
			"移動先を確認してください。",
		);
		chapters.splice(to, 0, ...chapters.splice(from, 1));
	} else if (entry) {
		const index = entry.sortOrder;
		if (added ? !reverse : reverse) {
			ensure(
				index <= chapters.length && !chapters.some((c) => c.id === entry.id),
			);
			chapters.splice(index, 0, entry);
		} else {
			ensure(chapters.length > 1 && chapters[index]?.id === entry.id);
			chapters.splice(index, 1);
		}
	}
	return {
		...w,
		chapters: chapters.map((c, i) =>
			c.sortOrder === i ? c : { ...c, sortOrder: i },
		),
		position: reverse ? previous : next,
	};
}
