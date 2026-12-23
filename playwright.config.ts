import { defineConfig } from "@playwright/test";
export default defineConfig({
	testMatch: "**/probe.spec.ts",
	webServer: {
		command: "python3 -m http.server 4173 --directory dist --bind 127.0.0.1",
		url: "http://127.0.0.1:4173",
	},
	projects: [
		{
			name: "chromium",
			use: { browserName: "chromium", viewport: { width: 375, height: 812 } },
		},
		{
			name: "webkit",
			use: { browserName: "webkit", viewport: { width: 390, height: 844 } },
		},
	],
	use: { hasTouch: true },
});
