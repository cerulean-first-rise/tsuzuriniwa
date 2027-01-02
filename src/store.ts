import { migrateAxes, originals as allImages } from "./domain";
import { refreshChecks } from "./checks";
import {
	chapterChange,
	chapterWork,
	type Action,
	type Structure,
} from "./chapter-actions";
import { type Capacity, measure, blockBytes } from "./capacity";
import Dexie from "dexie";
import {
	type Block,
	type Work,
	id,
	blank,
	split,
	ensure,
	validate,
} from "./domain";
export const db = new Dexie("tsuzuriniwa");
db.version(1).stores({ works: "id", blocks: "id,workId", assets: "id,workId" });
db.version(2)
	.stores({ works: "id" })
	.upgrade((tx) =>
		tx
			.table("works")
			.toCollection()
			.modify((w) => {
				w.presets ??= [];
			}),
	);
db.version(3).stores({ capacity: "id" });
db.version(4).stores({ outputs: "id,&token", outputFiles: "id" });
db.version(5)
	.stores({ works: "id" })
	.upgrade(async (tx) => {
		await tx
			.table("works")
			.toCollection()
			.modify((w: Work) => {
				Object.assign(w, migrateAxes(w));
			});
		// Only derived sizes are invalid. Original files, blocks and published snapshots stay intact.
		await tx.table("capacity").clear();
	});
export type Artifact = {
	id: string;
	token: string;
	title: string;
	updated: number;
	created: number;
	size: number;
};
export const outputFiles = db.table<{ id: string; bytes: ArrayBuffer }, string>(
	"outputFiles",
);
export const outputs = db.table<Artifact, string>("outputs");
export const sizes = db.table<Capacity, string>("capacity");
export const works = db.table<Work, string>("works"),
	rows = db.table<Block, string>("blocks");
export const assets = db.table<
	{ id: string; workId: string; bytes: ArrayBuffer; mime: string },
	string
>("assets");
// Repair missing or stale cache entries only. Stream legacy images one at a time.
export async function recalculate(id: string) {
	return db.transaction("rw", works, rows, assets, sizes, async () => {
		const work = await works.get(id);
		ensure(work);
		const originals: Capacity["originals"] = [];
		for (const meta of allImages(work)) {
			const asset = await assets.get(meta.id);
			ensure(asset?.workId === work.id, "元画像を確認できません");
			originals.push({
				id: meta.id,
				size: asset.bytes.byteLength,
				mime: asset.mime,
			});
		}
		let bytes = 0,
			count = 0;
		await rows
			.where("workId")
			.equals(id)
			.each((b) => {
				bytes += blockBytes([b]);
				count++;
			});
		const result = measure(work, count, bytes, originals);
		await sizes.put(result);
		return result;
	});
}
export async function capacities(items: Work[]) {
	const cached = await sizes.bulkGet(items.map((w) => w.id));
	const result = new Map<string, Capacity>();
	for (const [i, w] of items.entries()) {
		const c = cached[i];
		if (c && c.revision === w.revision) result.set(w.id, c);
		else
			try {
				result.set(w.id, await recalculate(w.id));
			} catch {
				// Missing originals or insufficient space must not prevent opening a work.
			}
	}
	return result;
}
export const list = () =>
	works
		.orderBy(":id")
		.toArray()
		.then((items) => items.sort((a, b) => b.updated - a.updated));
type Change = {
	importedText?: string;
	before: Block[];
	after: Block[];
} & (
	| { previous: number; chapter: string; index: number }
	| { structure: Structure }
);
export const order = (w: Work, all: Block[]) => {
	const seq = new Map(w.chapters.map((c) => [c.id, c.sortOrder]));
	return all.sort(
		(a, b) =>
			(seq.get(a.chapter) ?? -1) - (seq.get(b.chapter) ?? -1) ||
			a.sortOrder - b.sortOrder,
	);
};
export async function openWork(key: string, render: () => void) {
	return db.transaction("r", works, rows, async () => {
		const w = await works.get(key);
		ensure(w);
		const all = order(w, await rows.where("workId").equals(key).toArray());
		validate(w, all);
		return new Session(w, all, render);
	});
}
export async function addWork(w: Work) {
	validate(w, []);
	await db.transaction("rw", works, sizes, async () => {
		await works.add(w);
		await sizes.put(measure(w, 0, 0, []));
	});
}
export class Session {
	copied?: string;
	manuscript = "";
	get idleStatus() {
		return this.draft || this.manuscript ? "未保存" : "保存済み";
	}
	setManuscript(value: string) {
		this.manuscript = value;
		// A retry belongs to the submitted text, never to a later revision.
		this.retry = undefined;
		this.error = "";
		this.status = this.idleStatus;
		this.render();
	}
	async importManuscript(index: number) {
		const list = this.blocks,
			text = this.manuscript;
		ensure(text && (list.length || text.trim()), "原稿を入力してください");
		const block = blank(this.work.id, this.chapter, text);
		if (list.length) {
			list.splice(index, 0, block);
			await this.edit(list, index);
		} else {
			await this.edit(split(block), 0, text);
		}
		this.manuscript = "";
	}
	past: Change[] = [];
	future: Change[] = [];
	draft?: Block;
	pending?: Promise<void>;
	timer?: ReturnType<typeof setTimeout>;
	busy = false;
	error = "";
	status = "保存済み";
	retry?: () => void;
	constructor(
		public work: Work,
		public all: Block[],
		public render: () => void,
	) {}
	get chapter() {
		return this.work.position?.chapter ?? this.work.chapters[0].id;
	}
	get blocks() {
		return this.all.filter((b) => b.chapter === this.chapter);
	}
	get current() {
		return (
			this.blocks.find((b) => b.id === this.work.position?.block) ??
			this.blocks[
				Math.min(this.work.position?.index ?? 0, this.blocks.length - 1)
			]
		);
	}
	imageUsage(image: string) {
		const faces = new Set(
			this.work.faces.filter((f) => f.image === image).map((f) => f.id),
		);
		const blocks = this.all.filter(
			(b) => b.dialogue && faces.has(b.dialogue.face),
		);
		return { faces, blocks };
	}
	async deleteImage(image: string) {
		await this.flush();
		const w = this.work;
		ensure(
			w.images.some((a) => a.id === image),
			"元画像が見つかりません",
		);
		const { faces, blocks } = this.imageUsage(image);
		// History uses object identity. Share each replacement across every snapshot.
		const replacements = new Map<Block, Block>();
		function detach(b: Block) {
			if (!b.dialogue || !faces.has(b.dialogue.face)) return b;
			const next = replacements.get(b) ?? { ...b, dialogue: null };
			replacements.set(b, next);
			return next;
		}
		await this.commit(
			{
				...w,
				images: w.images.filter((a) => a.id !== image),
				faces: w.faces.filter((f) => !faces.has(f.id)),
			},
			blocks,
			blocks.map(detach),
			[],
			true,
			image,
		);
		if (this.copied && faces.has(this.copied)) this.copied = undefined;
		for (const change of [...this.past, ...this.future]) {
			change.before = change.before.map(detach);
			change.after = change.after.map(detach);
		}
	}
	async write(
		w: Work,
		remove: Block[] = [],
		put: Block[] = [],
		blob?: Blob | Blob[],
		content = true,
	) {
		return this.commit(
			w,
			remove,
			put,
			blob ? (Array.isArray(blob) ? blob : [blob]) : [],
			content,
		);
	}
	async setCover(cover?: Work["cover"], file?: Blob) {
		ensure(!!cover === !!file);
		await this.commit(
			{ ...this.work, cover },
			[],
			[],
			file ? [file] : [],
			true,
			this.work.cover?.id,
		);
	}
	private async commit(
		w: Work,
		remove: Block[],
		put: Block[],
		files: Blob[],
		content: boolean,
		deleted?: string,
	) {
		ensure(w.id === this.work.id && w.revision === this.work.revision);
		ensure(
			allImages(w).length ===
				allImages(this.work).length + files.length - (deleted ? 1 : 0),
		);
		const removed = new Set(remove.map((x) => x.id));
		const all = order(w, [
			...this.all.filter((x) => !removed.has(x.id)),
			...put,
		]);
		validate(w, all);
		w = refreshChecks(this.work, w, all, remove, put);
		// File access may be deferred by the iOS document provider. Read before opening IndexedDB.
		const single =
			files.length === 1 ? await files[0].arrayBuffer() : undefined;
		const next = {
			...w,
			revision: w.revision + 1,
			updated: content ? Date.now() : w.updated,
		};
		await db.transaction("rw", works, rows, assets, sizes, async () => {
			const old = await works.get(w.id);
			ensure(
				old && old.revision === w.revision && old.id === w.id,
				"作品が別画面で変更されました。入力を控えて再読み込みしてください",
			);
			const saved = await rows.bulkGet(remove.map((b) => b.id));
			ensure(
				saved.every(
					(b, i) => b && JSON.stringify(b) === JSON.stringify(remove[i]),
				),
				"履歴と保存内容が一致しません",
			);
			if (deleted) {
				const ids = await assets.where("workId").equals(w.id).primaryKeys();
				ensure(ids.includes(deleted), "元画像の所属を確認できません");
				await assets.delete(deleted);
			}
			const added: Capacity["originals"] = [];
			for (const [i, file] of files.entries()) {
				const image =
					w.cover?.id !== this.work.cover?.id
						? w.cover
						: w.images[this.work.images.length + i];
				ensure(image && file.size);
				// Keep just one original in JS memory while writing the batch.
				const bytes = single ?? (await Dexie.waitFor(file.arrayBuffer()));
				ensure(
					bytes.byteLength === file.size,
					"元画像を最後まで読み込めませんでした。",
				);
				await assets.add({
					id: image.id,
					workId: w.id,
					bytes,
					mime: file.type,
				});
				added.push({ id: image.id, size: file.size, mime: file.type });
			}
			// Only replace keys whose complete previous value was checked above.
			// New keys still use add, so a collision cannot overwrite another work.
			const replace: Block[] = [],
				insert: Block[] = [];
			for (const b of put) {
				if (removed.delete(b.id)) replace.push(b);
				else insert.push(b);
			}
			if (removed.size) await rows.bulkDelete([...removed]);
			if (replace.length) await rows.bulkPut(replace);
			if (insert.length) await rows.bulkAdd(insert);
			await works.put(next);
			const cache = await sizes.get(w.id);
			if (cache?.revision === w.revision) {
				if (deleted)
					cache.originals = cache.originals.filter((x) => x.id !== deleted);
				// A cover is always last in the archive manifest, even when portraits are added later.
				if (w.cover && w.cover.id === this.work.cover?.id && added.length)
					cache.originals.splice(cache.originals.length - 1, 0, ...added);
				else cache.originals.push(...added);
				const changed = cache.blockBytes - blockBytes(remove) + blockBytes(put);
				await sizes.put(measure(next, all.length, changed, cache.originals));
			} else await recalculate(w.id);
		});
		this.work = next;
		this.all = all;
	}
	async select(chapter: string, block?: string) {
		ensure(this.work.chapters.some((c) => c.id === chapter));
		const index =
			this.all.find((b) => b.chapter === chapter && b.id === block)
				?.sortOrder ?? 0;
		await this.write(
			{ ...this.work, position: { chapter, block, index } },
			[],
			[],
			undefined,
			false,
		);
	}
	async manage(key: string, action: Action) {
		await this.flush();
		ensure(!this.manuscript, "原稿を確定またはキャンセルしてください。");
		await this.structure(chapterChange(this.work, this.all, key, action));
	}
	async reorder(key: string, to: number) {
		await this.flush();
		ensure(!this.manuscript);
		const from = this.work.chapters.findIndex((c) => c.id === key);
		ensure(from >= 0);
		if (from === to) return;
		const previous = this.work.position ?? { chapter: this.chapter, index: 0 };
		await this.structure({
			before: [],
			after: [],
			structure: {
				move: { key, from, to },
				previous: this.work.position,
				next: previous,
			},
		});
	}
	async splitChapter(key: string, name: string) {
		await this.flush();
		ensure(!this.manuscript && this.current?.id === key);
		ensure(name.trim(), "章タイトルを入力してください");
		const parent = this.work.chapters.find((c) => c.id === this.chapter);
		ensure(parent);
		const added = {
			id: id(),
			name,
			workId: this.work.id,
			sortOrder: parent.sortOrder + 1,
		};
		const before = this.blocks.slice(this.current.sortOrder);
		const after = before.map((b, sortOrder) => ({
			...b,
			chapter: added.id,
			sortOrder,
		}));
		await this.structure({
			before,
			after,
			structure: {
				added,
				previous: this.work.position,
				next: { chapter: added.id, block: key, index: 0 },
			},
		});
	}
	private async structure(change: Change) {
		await this.apply(change);
		this.record(change);
	}
	async apply(change: Change, reverse = false) {
		if ("structure" in change) {
			const work = chapterWork(this.work, change.structure, reverse);
			const { removed, added: created, savedChecks } = change.structure;
			const deleting = reverse ? created : removed;
			const saved = deleting
				? this.work.checks?.filter((c) => c.chapter === deleting.id)
				: undefined;
			if (saved?.length)
				work.checks = work.checks?.filter((c) => c.chapter !== deleting?.id);
			if (!deleting && savedChecks?.length)
				work.checks = [...(work.checks ?? []), ...savedChecks];
			const added = change.structure.added;
			const renamed = reverse && added && this.work.chapters[added.sortOrder];
			await this.write(
				work,
				reverse ? change.after : change.before,
				reverse ? change.before : change.after,
			);
			if (deleting) change.structure.savedChecks = saved;
			if (renamed) change.structure.added = renamed;
			return;
		}
		const index = reverse ? change.previous : change.index;
		const { chapter } = change,
			remove = reverse ? change.after : change.before,
			put = reverse ? change.before : change.after;
		const excluded = new Set(remove);
		const next = [
			...this.all.filter((b) => b.chapter === chapter && !excluded.has(b)),
			...put,
		].sort((a, b) => a.sortOrder - b.sortOrder);
		const block = next[Math.min(index, next.length - 1)]?.id;
		await this.write(
			{ ...this.work, position: { chapter, index, block } },
			remove,
			put,
		);
	}
	async edit(next: Block[], index: number, importedText?: string) {
		const prev = this.blocks;
		const sorted = next.map((b, i) =>
			b.sortOrder === i ? b : { ...b, sortOrder: i },
		);
		const now = new Set(sorted),
			was = new Set(prev);
		const change = {
			importedText,
			previous: this.current?.sortOrder ?? index,
			chapter: this.chapter,
			index,
			before: prev.filter((b) => !now.has(b)),
			after: sorted.filter((b) => !was.has(b)),
		};
		if (!change.before.length && !change.after.length) return;
		await this.apply(change);
		this.record(change);
	}
	private record(change: Change) {
		this.past.push(change);
		if (this.past.length > 50) this.past.shift();
		this.future = [];
	}
	async history(redo: boolean) {
		await this.flush();
		const [from, to] = redo
			? [this.future, this.past]
			: [this.past, this.future];
		const change = from.at(-1);
		if (!change) return;
		await this.apply(change, !redo);
		from.pop();
		to.push(change);
		this.manuscript = redo ? "" : (change.importedText ?? "");
	}
	replace(b: Block) {
		const next = this.blocks,
			i = next.findIndex((x) => x.id === b.id);
		ensure(i >= 0);
		next[i] = b;
		return this.edit(next, i);
	}
	input(b: Block) {
		this.error = "";
		this.retry = undefined;
		this.draft = b;
		this.status = "未保存";
		this.render();
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.autosave(), 500);
	}
	autosave() {
		if (!this.draft || this.pending || this.busy || this.error) return;
		this.flush().catch(() => {
			this.retry = () => this.run(() => {});
			this.render();
		});
	}
	clearError() {
		if (!this.error) return;
		this.error = "";
		this.retry = undefined;
		this.status = this.idleStatus;
		this.render();
	}
	fail(e: unknown) {
		this.error = e instanceof Error ? e.message : "保存できませんでした";
		this.status = "保存失敗";
		this.render();
	}
	flush(): Promise<void> {
		clearTimeout(this.timer);
		if (this.pending) return this.pending;
		if (!this.draft) return Promise.resolve();
		this.pending = (async () => {
			try {
				while (this.draft) {
					const b = this.draft;
					this.status = "保存中";
					this.render();
					await this.replace(b);
					if (this.draft === b) this.draft = undefined;
				}
				this.status = this.idleStatus;
			} catch (e) {
				this.fail(e);
				throw e;
			} finally {
				this.pending = undefined;
				this.render();
			}
		})();
		return this.pending;
	}
	async run(action: () => unknown) {
		if (this.busy) return;
		this.busy = true;
		this.error = "";
		this.retry = undefined;
		this.status = "保存中";
		this.render();
		try {
			await this.flush();
			this.status = "保存中";
			await action();
			this.status = this.idleStatus;
		} catch (e) {
			this.retry = () => this.run(this.draft ? () => {} : action);
			this.fail(e);
		} finally {
			this.busy = false;
			this.render();
		}
	}
}
