import { defineConfig } from "@playwright/test";
export default defineConfig({
	timeout: 60000,
	workers: 2,
	testMatch: "**/*.spec.ts",
	webServer: {
		command: "python3 -m http.server 4174 --directory dist --bind 127.0.0.1",
		url: "http://127.0.0.1:4174",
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
	use: { hasTouch: true, actionTimeout: 5000 },
});
