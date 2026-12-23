export function valid(value: unknown): value is string {
	return typeof value === "string" && /^テスト [0-9a-f]{8}$/.test(value);
}
