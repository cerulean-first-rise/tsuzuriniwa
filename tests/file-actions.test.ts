import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { exportFile } from "../src/file-actions";

it("AT-SHARE04 32 MiB の合成Blobのファイル化と名前の保全", async () => {
	const block = new Uint8Array(1024 * 1024);
	block[block.length - 1] = 71;
	const blob = new Blob(Array(32).fill(block));
	const file = exportFile(blob, "庭/星", "zip");
	expect(file.name).toBe("庭_星.zip");
	expect(file.type).toBe("application/zip");
	expect(file.size).toBe(32 * 1024 * 1024);
	expect(await file.slice(-1).text()).toBe("G");
	expect(exportFile(blob, "  ", "html").name).toBe("tsuzuriniwa.html");
	expect(exportFile(blob, "🌙".repeat(61), "html").name).toBe(
		`${"🌙".repeat(60)}.html`,
	);
});
