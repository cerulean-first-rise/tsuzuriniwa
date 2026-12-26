import { ensure, id, type Work, type Block } from "./domain";
import type { Session } from "./store";

export const checkers = [
	{ type: "displayName", label: "表示名チェック", version: 1 },
] as const;
export type Checker = (typeof checkers)[number];
type Appearance = { block: string; person: string; name: string };
type Finding = { ids: [string, string, string]; approved: number | null };
type Summary = {
	id: string;
	version: number;
	ran: number;
	total: number;
	accepted: number;
	completed: number | null;
};
export type Inspection = {
	workId: string;
	chapter: string;
	type: Checker["type"];
	inputs: Appearance[];
	results: Finding[];
	history: Summary[];
	stale: boolean;
};
export function lookup(w: Work, chapter: string, type: Checker["type"]) {
	return w.checks?.find((c) => c.chapter === chapter && c.type === type);
}
export function status(c?: Inspection) {
	if (!c) return "未実行";
	if (c.stale) return "再チェック推奨";
	return c.history[0].completed === null ? "確認中" : "完了";
}
function snapshot(all: Block[], chapter: string) {
	const inputs: Appearance[] = [];
	for (const b of all)
		if (b.chapter === chapter && b.dialogue)
			inputs.push({
				block: b.id,
				person: b.dialogue.person,
				name: b.dialogue.name,
			});
	return inputs;
}
export function detect(inputs: Appearance[]) {
	const seen = new Map<string, Appearance[]>(),
		results: Finding[] = [];
	const order = new Map(inputs.map((a, i) => [a.block, i]));
	for (const a of inputs) {
		const prev = seen.get(a.person) ?? [];
		if (prev.length === 2) {
			if (prev[0].name === a.name && prev[1].name !== a.name)
				results.push({
					ids: [prev[0].block, prev[1].block, a.block],
					approved: null,
				});
			prev.shift();
		}
		prev.push(a);
		seen.set(a.person, prev);
	}
	return results.sort(
		(a, b) => (order.get(a.ids[1]) ?? 0) - (order.get(b.ids[1]) ?? 0),
	);
}
// Ignore interleaving of different people. Compare exact per-person sequences, not text or faces.
function matches(c: Inspection, all: Block[]) {
	const queues = new Map<string, Appearance[]>();
	for (const a of c.inputs) {
		const q = queues.get(a.person) ?? [];
		q.push(a);
		queues.set(a.person, q);
	}
	const counts = new Map<string, number>();
	let remaining = c.inputs.length;
	for (let i = all.length - 1; i >= 0; i--) {
		const b = all[i],
			d = b.dialogue;
		if (b.chapter !== c.chapter || !d) continue;
		const q = queues.get(d.person);
		const count = (counts.get(d.person) ?? 0) + 1;
		counts.set(d.person, count);
		const a = q?.at(-1);
		if (a?.block !== b.id) {
			// Extra appearances below the first possible three-row window are immaterial.
			if (count + (q?.length ?? 0) >= 3) return false;
			continue;
		}
		if (a.name !== d.name) return false;
		q?.pop();
		remaining--;
	}
	return remaining === 0;
}
export function refreshChecks(
	previous: Work,
	w: Work,
	all: Block[],
	removed: Block[],
	put: Block[],
) {
	if (!w.checks?.length) return w;
	const affected = new Set<string>();
	if (w.chapters !== previous.chapters) {
		const existing = new Set(previous.chapters.map((x) => x.id));
		for (const c of w.checks)
			if (!existing.has(c.chapter)) affected.add(c.chapter);
	}
	const old = new Map(removed.map((b) => [b.id, b]));
	for (const b of put) {
		const prev = old.get(b.id);
		old.delete(b.id);
		if (!prev?.dialogue && !b.dialogue) continue;
		if (
			prev?.chapter === b.chapter &&
			prev.sortOrder === b.sortOrder &&
			prev.dialogue?.person === b.dialogue?.person &&
			prev.dialogue?.name === b.dialogue?.name
		)
			continue;
		if (prev) affected.add(prev.chapter);
		affected.add(b.chapter);
	}
	for (const b of old.values()) if (b.dialogue) affected.add(b.chapter);
	if (!affected.size) return w;
	return {
		...w,
		checks: w.checks.map((c) =>
			affected.has(c.chapter) ? { ...c, stale: !matches(c, all) } : c,
		),
	};
}
function signature(c: Inspection) {
	const rows = new Map(c.inputs.map((a) => [a.block, a]));
	return (r: Finding) =>
		JSON.stringify([
			c.type,
			c.history[0].version,
			c.workId,
			c.chapter,
			r.ids.map((k) => rows.get(k)),
		]);
}
async function save(s: Session, c: Inspection) {
	const w = s.work;
	const checks = (w.checks ?? []).filter(
		(x) => x.type !== c.type || x.chapter !== c.chapter,
	);
	await s.write({ ...w, checks: [...checks, c] });
}
export async function execute(s: Session, chapter: string, checker: Checker) {
	await s.flush();
	const w = s.work;
	ensure(w.chapters.some((x) => x.id === chapter));
	const prev = lookup(w, chapter, checker.type);
	const inputs = snapshot(s.all, chapter);
	const results = detect(inputs);
	const ran = Date.now();
	const summary: Summary = {
		id: id(),
		version: checker.version,
		ran,
		total: results.length,
		accepted: 0,
		completed: null,
	};
	const c: Inspection = {
		type: checker.type,
		workId: w.id,
		chapter,
		inputs,
		results,
		history: [summary, ...(prev?.history ?? [])],
		stale: false,
	};
	if (prev) {
		const before = signature(prev),
			after = signature(c);
		const approvals = new Map(prev.results.map((r) => [before(r), r.approved]));
		for (const r of results) r.approved = approvals.get(after(r)) ?? null;
	}
	summary.accepted = results.filter((r) => r.approved !== null).length;
	if (summary.accepted === summary.total) summary.completed = ran;
	await save(s, c);
}
export async function approve(
	s: Session,
	c: Inspection,
	r: Finding,
	accept: boolean,
) {
	await s.flush();
	ensure(
		lookup(s.work, c.chapter, c.type) === c &&
			!c.stale &&
			c.results.includes(r) &&
			matches(c, s.all),
		"結果が古いため再チェックしてください。",
	);
	ensure((r.approved === null) === accept);
	const now = Date.now();
	const [latest, ...past] = c.history;
	const accepted = latest.accepted + (accept ? 1 : -1);
	await save(s, {
		...c,
		results: c.results.map((item) =>
			item === r ? { ...r, approved: accept ? now : null } : item,
		),
		history: [
			{
				...latest,
				accepted,
				completed: accepted === latest.total ? now : null,
			},
			...past,
		],
	});
}
export function validateInspections(
	w: Work,
	blocks: Block[],
	keys: Set<string>,
) {
	const chapters = new Set(w.chapters.map((c) => c.id)),
		people = new Set(w.people.map((p) => p.id));
	const unique = new Set<string>();
	for (const c of w.checks ?? []) {
		const key = c.type + c.chapter;
		ensure(!unique.has(key) && c.workId === w.id && chapters.has(c.chapter));
		unique.add(key);
		for (const h of c.history) {
			ensure(
				!keys.has(h.id) &&
					h.accepted <= h.total &&
					(h.completed !== null) === (h.accepted === h.total),
			);
			keys.add(h.id);
		}
		ensure(
			new Set(c.inputs.map((a) => a.block)).size === c.inputs.length &&
				c.inputs.every((a) => people.has(a.person)),
		);
		ensure(c.stale === !matches(c, blocks));
		const expected = detect(c.inputs);
		ensure(
			expected.length === c.results.length &&
				c.results.every((r, i) =>
					r.ids.every((v, j) => v === expected[i].ids[j]),
				),
		);
		ensure(
			c.history[0].total === expected.length &&
				c.history[0].accepted ===
					c.results.filter((r) => r.approved !== null).length,
		);
	}
}
export function remapInspections(
	w: Work,
	keys: Map<string, string>,
	ref: (k: string) => string,
) {
	for (const c of w.checks ?? []) {
		c.workId = w.id;
		c.chapter = ref(c.chapter);
		for (const h of c.history) h.id = id();
		// Deleted rows in stale snapshots have no live counterpart. Allocate new historical IDs too.
		for (const a of c.inputs) {
			if (!keys.has(a.block)) keys.set(a.block, id());
			a.block = ref(a.block);
			a.person = ref(a.person);
		}
		for (const r of c.results)
			r.ids = [ref(r.ids[0]), ref(r.ids[1]), ref(r.ids[2])];
	}
}
