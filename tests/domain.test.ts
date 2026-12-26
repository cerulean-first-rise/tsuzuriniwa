import { expect, test, vi } from "vitest";
import {
	blank,
	create,
	validate,
	sourceOffset,
	split,
	region,
	merge,
	assign,
	parse,
	decorate,
	type Kind,
	type Block,
} from "../src/domain";
import { Session } from "../src/store";
const w = create("星降る庭");
const block = (rawText: string) => blank(w.id, w.chapters[0].id, rawText);
const base = { workId: w.id, name: "美咲" };
const p = { ...base, id: "p", standard: "美咲", aliases: [], category: "" };
const image = { ...base, id: "a", width: 101, height: 53, cols: 3, rows: 2 };
const f = {
	...base,
	id: "f",
	person: p.id,
	category: "",
	image: image.id,
	rect: region(image, 2, 1),
};
w.people = [p];
w.faces = [f];
w.images = [image];
const talk: Block = {
	...block("前半後半"),
	kind: "会話",
	manual: true,
	dialogue: { face: "f", person: "p", name: "少女" },
};
test("AT-B08〜13 カーソルと文字境界", () => {
	const [a, b] = split(talk, 2);
	expect(a).toEqual({ ...talk, rawText: "前半" });
	expect(b).toMatchObject({
		rawText: "後半",
		kind: "会話",
		manual: true,
		dialogue: null,
	});
	expect(b.id).not.toBe(a.id);
	for (const i of [0, 4]) expect(split(talk, i)).toEqual([talk]);
	expect(split(block(""), 0)).toHaveLength(1);
	expect(split(block(" a"), 1)[0].rawText).toBe(" ");
	for (const s of ["😀", "か\u3099", "月《つき》", "👩‍💻"])
		expect(() => split(block(s), 1)).toThrow();
	expect(() => split(talk, 1, 2)).toThrow();
});
test("AT-B14〜19 改行・手動・元ID", () => {
	const rawText = "\n　\t\n  「朝」 \n文\n";
	const rows = split(block(rawText));
	expect(rows.map((x) => [x.kind, x.rawText])).toEqual([
		["会話", "  「朝」 "],
		["地の文", "文"],
	]);
	for (const kind of ["会話", "地の文", "未設定"] as Kind[]) {
		const [a, b] = split({ ...talk, kind, rawText });
		expect([a.kind, b.kind]).toEqual([kind, kind]);
		expect(a.dialogue).toEqual(kind === "会話" ? talk.dialogue : null);
		expect(b.dialogue).toBeNull();
	}
	expect(split(block(" \n\t"))[0].rawText).toBe(" \n\t");
	expect(() => split(block("｜あ\nい《よみ》"))).toThrow();
});
test("AT-B21/22 空と空白", () => {
	for (const [a, b, result] of [
		["A", "B", "A\nB"],
		["", " B", " B"],
		["A ", "", "A "],
		[" ", "\n", " \n\n"],
	])
		expect(merge(block(a), block(b)).rawText).toBe(result);
});
test("AT-F02〜05 グリッド", () => {
	expect(f.rect).toEqual({ x: 67, y: 26, w: 34, h: 27 });
	expect(
		region({ ...image, width: 151, height: 149, cols: 1, rows: 1 }, 0, 0),
	).toEqual({ x: 0, y: 0, w: 151, h: 149 });
	for (let i = 0; i < 8; i++)
		expect(
			region(
				{ ...image, width: 576, height: 288, cols: 4 },
				i % 4,
				Math.floor(i / 4),
			),
		).toEqual({ x: (i % 4) * 144, y: Math.floor(i / 4) * 144, w: 144, h: 144 });
	for (const cols of [0, -1, 1.2, 102])
		expect(() => region({ ...image, cols }, 0, 0)).toThrow();
});
test("AT-S10/F09/F13/A07 作品境界と参照", () => {
	validate(w, [talk]);
	for (const invalid of [
		{ workId: "foreign" },
		{ chapter: "missing" },
		{ sortOrder: 7 },
		{ dialogue: { person: "bad", face: "f", name: "" } },
	])
		expect(() => validate(w, [{ ...talk, ...invalid }])).toThrow();
	for (const invalid of [
		{ category: "bad" },
		{ person: "bad" },
		{ image: "bad" },
		{ rect: { ...f.rect, x: 101 } },
	])
		expect(() =>
			validate({ ...w, faces: [{ ...f, ...invalid }] }, []),
		).toThrow();
	expect(() =>
		validate({ ...w, images: [{ ...image, workId: "other" }] }, []),
	).toThrow();
	expect(() =>
		validate({ ...w, faces: [f, { ...f, id: "2", name: " 美咲 " }] }, []),
	).toThrow();
});
test("AT-N01〜07 既存名・空文字・前章", () => {
	const b = { ...talk, id: "b", chapter: "next", dialogue: null };
	expect(assign(w, [b, talk], b, f).dialogue?.name).toBe("美咲");
	expect(assign(w, [talk, b], b, f).dialogue?.name).toBe("少女");
	const empty = { ...talk, dialogue: { face: "f", person: "p", name: "" } };
	expect(assign(w, [empty, b], b, f).dialogue?.name).toBe("");
	expect(assign(w, [empty, talk], talk, f).dialogue?.name).toBe("少女");
});
test("AT-T01〜04/T07〜14 明示、省略、傍点、隣接と不完全な記法", () => {
	const raw = "月影《つきかげ》《《強調》》";
	const [t, u] = parse(raw);
	expect(t.reading).toBe("つきかげ");
	expect(u.dots).toBe(true);
	expect(decorate(raw, t, "ルビ", "げつえい")).toBe(
		"月影《げつえい》《《強調》》",
	);
	expect(decorate(raw, u, "削除", "")).toBe("月影《つきかげ》強調");
	expect(parse("｜月影《")[0].text).toBe("｜月影《");
	expect(decorate("雨", parse("雨")[0], "ルビ", "あめ")).toBe("｜雨《あめ》");
	expect(() => decorate("雨", parse("雨")[0], "ルビ", "")).toThrow();
});
test("AT-S02/S03 入力の集約と書込中の更新", async () => {
	vi.useFakeTimers();
	try {
		const s = new Session(w, [talk], () => {});
		let release = () => {};
		const delay = new Promise<void>((resolve) => {
			release = resolve;
		});
		const save = vi.spyOn(s, "replace").mockImplementation(() => delay);
		for (const rawText of ["a", "A"]) s.input({ ...talk, rawText });
		await vi.advanceTimersByTimeAsync(499);
		expect(save).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		for (const rawText of ["B", "C"]) s.input({ ...talk, rawText });
		release();
		await s.flush();
		expect(save.mock.calls.map(([b]) => b.rawText)).toEqual(["A", "C"]);
		expect(s.status).toBe("保存済み");
	} finally {
		vi.useRealTimers();
	}
});
test("AT-N02/N05/C03 コピー先で先行表示名を解決する", () => {
	const other = { ...p, id: "other", name: "拓也", standard: "拓也" };
	const f2 = { ...f, person: other.id, id: "f2" };
	const work = { ...w, people: [p, other], faces: [f, f2] };
	const a = {
		...talk,
		id: "a",
		dialogue: { person: other.id, face: f2.id, name: "旅人" },
	};
	const b = { ...talk, id: "next", dialogue: null };
	expect(assign(work, [talk, a, b], b, f).dialogue?.name).toBe("少女");
	expect(assign(work, [a, talk], talk, f2).dialogue?.name).toBe("旅人");
	expect(assign(work, [talk, a], a, f2).dialogue?.name).toBe("旅人");
});
test("AT-T13/14 装飾済み範囲と結合文字の途中を拒否", () => {
	const raw = "月《つき》";
	expect(() =>
		decorate(raw, { start: 0, end: 1, text: "月" }, "傍点", ""),
	).toThrow();
	expect(() =>
		decorate("か\u3099", { start: 0, end: 1, text: "か" }, "傍点", ""),
	).toThrow();
	expect(parse("《《月《つき》》》")).toEqual([
		{ start: 0, end: 9, text: "《《月《つき》》》" },
	]);
});

test("AT-QA02 混在したCRLFでも原文を正規化せず分割", () => {
	const raw = "朝\r\n\r\n夜🌸\n続き";
	const pos = sourceOffset(raw, "朝\n\n夜🌸".length);
	const pieces = split(block(raw), pos);
	expect(pieces.map((b) => b.rawText)).toEqual(["朝\r\n\r\n夜🌸", "\n続き"]);
	expect(sourceOffset(raw, 0)).toBe(0);
	expect(sourceOffset(raw, raw.replaceAll("\r\n", "\n").length)).toBe(
		raw.length,
	);
});
