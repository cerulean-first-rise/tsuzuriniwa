import { expect, test } from "vitest";
import { valid } from "../check";
test("ダミー番号だけを受け入れる", () => {
	expect(valid("テスト 0012abcd")).toBe(true);
	for (const value of [null, 123, "テスト 123", "自由入力"])
		expect(valid(value)).toBe(false);
});
