import { ensure, publication, type Work } from "./domain";
import { db, works, outputs, outputFiles } from "./store";

export async function replaceHtml(w: Work, file: Blob, previous?: string) {
	// WebKit can reject Blob writes. Read bytes before opening the transaction.
	const bytes = await file.arrayBuffer();
	const item = {
		id: w.id,
		token: crypto.randomUUID(),
		title: publication(w).title,
		updated: w.updated,
		created: Date.now(),
		size: bytes.byteLength,
	};
	await db.transaction("rw", works, outputs, outputFiles, async () => {
		ensure(
			(await works.get(w.id))?.revision === w.revision,
			"作品が変更されました。作品棚から開き直して再出力してください。",
		);
		ensure(
			(await outputs.get(w.id))?.token === previous,
			"別の画面で生成済みHTMLが変更されました。もう一度確認してください。",
		);
		await outputs.put(item);
		await outputFiles.put({ id: w.id, bytes });
	});
	return item;
}
export async function discardHtml(id: string, token: string) {
	await db.transaction("rw", outputs, outputFiles, async () => {
		ensure(
			(await outputs.get(id))?.token === token,
			"生成済みHTMLが変更されました。もう一度確認してください。",
		);
		await outputs.delete(id);
		await outputFiles.delete(id);
	});
}

export async function loadHtml(token: string) {
	return db.transaction("r", outputs, outputFiles, async () => {
		const item = await outputs.where("token").equals(token).first();
		ensure(
			item,
			"生成済みHTMLが変更または削除されました。作品出力画面から開き直してください。",
		);
		const data = await outputFiles.get(item.id);
		ensure(
			data && data.bytes.byteLength === item.size,
			"HTMLを読み込めません。再生成してください。",
		);
		return {
			...item,
			file: new Blob([data.bytes], { type: "text/html;charset=utf-8" }),
		};
	});
}
