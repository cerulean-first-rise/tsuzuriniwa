import { originals as allImages } from "./domain";
import { checked, reissue } from "./archive-data";
import { migrateAxes, create, ensure } from "./domain";
import { measure, blockBytes, type Capacity } from "./capacity";
import { db, assets, works, rows, sizes, order } from "./store";

export async function copyWork(
	source: string,
	title: string,
	materialsOnly: boolean,
	progress?: (done: number, total: number) => void,
) {
	ensure(title.trim(), "コピー先の作品名を入力してください。");
	try {
		return await db.transaction("rw", works, rows, assets, sizes, async () => {
			const original = await works.get(source);
			ensure(
				original,
				"コピー元が見つかりません。作品一覧を再読み込みしてください。",
			);
			// Reset navigation in both modes. Do not fetch manuscript rows for a sequel.
			const chapters = materialsOnly
				? create(title).chapters.map((c) => ({ ...c, workId: source }))
				: original.chapters;
			const payload = checked(
				{
					work: {
						...original,
						chapters,
						title,
						position: undefined,
						checks: materialsOnly ? undefined : original.checks,
					},
					blocks: materialsOnly
						? []
						: order(
								original,
								await rows.where("workId").equals(source).toArray(),
							),
				},
				new Set(),
			);
			const remap = reissue(payload);
			const { blocks } = payload;
			const work = migrateAxes(payload.work);
			await works.add(work);
			if (blocks.length) await rows.bulkAdd(blocks);
			const info: Capacity["originals"] = [];
			const total = allImages(original).length;
			progress?.(0, total);
			for (const meta of allImages(original)) {
				const asset = await assets.get(meta.id);
				ensure(
					asset?.workId === source && asset.bytes.byteLength > 0,
					`元画像「${meta.name}」を読み込めません。`,
				);
				const id = remap(meta.id);
				await assets.add({ ...asset, id, workId: work.id });
				info.push({ id, mime: asset.mime, size: asset.bytes.byteLength });
				progress?.(info.length, total);
			}
			await sizes.add(measure(work, blocks.length, blockBytes(blocks), info));
			return work;
		});
	} catch (e) {
		if (e instanceof Error && e.name === "QuotaExceededError")
			throw Error(
				"端末の空き容量が不足しています。空き容量を確保してください。",
			);
		if (e instanceof Error && e.name === "Error") throw e;
		throw Error("保存できませんでした。端末の空き容量を確認してください。");
	}
}
