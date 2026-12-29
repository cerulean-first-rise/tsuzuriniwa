export const themes = ["standard", "wine-night", "rose", "noir"] as const;
export type Theme = (typeof themes)[number];
export const themeNames: Record<Theme, string> = {
	standard: "標準",
	"wine-night": "ワインナイト",
	rose: "ロゼ",
	noir: "ノワール",
};
export function themeOf(value: unknown): Theme {
	return themes.find((t) => t === value) ?? "standard";
}
