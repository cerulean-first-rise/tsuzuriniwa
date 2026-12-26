import { expect, test } from "vitest";
import { detect } from "../src/checks";
test.each([
	["AAA", 0],
	["AAB", 0],
	["ABB", 0],
	["ABA", 1],
	["ABAB", 2],
	["ABABAB", 4],
	["ABBA", 0],
	["A A", 1],
])("AT-CK02 %s の連続窓", (names, count) => {
	const hits = detect(
		[...names].map((name, i) => ({ block: String(i), name, person: "レオン" })),
	);
	expect(hits).toHaveLength(count);
	for (const [i, hit] of hits.entries())
		expect(hit.ids).toEqual([i, i + 1, i + 2].map(String));
});
test("AT-CK02 別人物を挟んでも内部IDごとに判定、空欄と空白・正規化差を区別し中央順", () => {
	const hits = detect(
		[
			["p", ""],
			["p", " "],
			["q", "が"],
			["q", "が"],
			["q", "が"],
			["p", ""],
		].map(([person, name], i) => ({ block: String(i), person, name })),
	);
	expect(hits.map((r) => r.ids)).toEqual([
		["0", "1", "5"],
		["2", "3", "4"],
	]);
});
