import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

test.each(["/", "./", "/novel-game-engine/"])(
	"Web配信の素材パスはベースURL %s を使用する",
	async (base) => {
		vi.stubEnv("BASE_URL", base);
		vi.stubEnv("MODE", "production");
		const { localFile } = await import("../src/local-files");
		expect(localFile("/fonts/NOTICE.txt")).toBe(`${base}fonts/NOTICE.txt`);
		expect(localFile("/sample-portrait.webp")).toBe(
			`${base}sample-portrait.webp`,
		);
	},
);
