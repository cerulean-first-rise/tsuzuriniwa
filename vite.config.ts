import { defineConfig } from "vitest/config";
export default defineConfig({
	build: {
		rolldownOptions: { input: ["index.html", "probe.html", "preview.html"] },
	},
	test: {
		include: ["**/*.test.{ts,tsx}"],
		exclude: ["**/node_modules/**", "**/dist/**"],
	},
});
