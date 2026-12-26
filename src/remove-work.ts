import { originals as allImages } from "./domain";
import { ensure, type Work } from "./domain";
import { works, assets, db, sizes, rows, outputFiles, outputs } from "./store";

export async function removeWork(work: Work, count: number) {
	await db.transaction(
		"rw",
		[works, assets, sizes, rows, outputFiles, outputs],
		async () => {
			const stored = await works.get(work.id);
			const blocks = rows.where("workId").equals(work.id);
			const originals = assets.where("workId").equals(work.id);
			ensure(
				stored &&
					stored.revision === work.revision &&
					stored.title === work.title &&
					(await blocks.count()) === count &&
					(await originals.count()) === allImages(work).length,
				"作品の内容が変わったか、保存内容が一致しません。再読み込みしてから確認してください。",
			);
			await blocks.delete();
			await originals.delete();
			await outputs.delete(work.id);
			await outputFiles.delete(work.id);
			await sizes.delete(work.id);
			await works.delete(work.id);
		},
	);
}
