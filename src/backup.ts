import { originals as allImages } from "./domain";
import {
	archiveMime,
	measure,
	blockBytes,
	limits,
	dataPath,
	imagePath,
} from "./capacity";
import {
	BlobReader,
	BlobWriter,
	ZipReader,
	ZipWriter,
	Uint8ArrayReader,
	Uint8ArrayWriter,
	type FileEntry,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import {
	checked,
	manifestSchema,
	reissue,
	needsV6,
	needsV8,
	version,
	type Manifest,
	type Payload,
} from "./archive-data";
import { ensure, migrateAxes } from "./domain";
import { db, works, rows, assets, order, sizes } from "./store";

type Asset = Parameters<typeof assets.add>[0];
const limit = limits.zip;
const large =
	"容量上限を超えています。作品ごとに分けるか、画像や原稿のサイズを確認してください";
const unsupported = "このバックアップのバージョンには対応していません";
const imageError = "元画像が破損しているか、画像サイズが一致しません";
const invalid = "ZIPが破損しているか、綴り庭のバックアップ形式と一致しません";
const encode = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
async function verifyImage(a: Asset, meta: Payload["work"]["images"][number]) {
	ensure(
		a.bytes.byteLength <= limits.image &&
			meta.width * meta.height <= limits.pixels,
		large,
	);
	const url = URL.createObjectURL(new Blob([a.bytes], { type: a.mime }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		ensure(
			image.naturalWidth === meta.width && image.naturalHeight === meta.height,
		);
	} catch {
		throw Error(imageError);
	} finally {
		URL.revokeObjectURL(url);
	}
}
export async function backup(key = "") {
	const manifest: Manifest = {
		formatVersion: 1,
		exportedAt: new Date().toISOString(),
		works: [],
	};
	const files = new Map<string, Uint8Array>();
	const keys = new Set<string>();
	let size = 0,
		jsonSize = 0;
	const append = (path: string, bytes: Uint8Array) => {
		size += bytes.length;
		ensure(size <= limit && files.size < limits.files, large);
		files.set(path, bytes);
	};
	const originals = await db.transaction("r", works, rows, assets, async () => {
		const all = key ? [await works.get(key)] : await works.toArray();
		ensure(all.length, "作品がありません");
		const images = [];
		for (const w of all) {
			ensure(w, "作品がありません");
			const payload = checked(
				{
					work: w,
					blocks: order(w, await rows.where("workId").equals(w.id).toArray()),
				},
				keys,
			);
			if (w.axes) manifest.formatVersion = version;
			else if (needsV8(w) && manifest.formatVersion < 8)
				manifest.formatVersion = 8;
			else if (payload.work.reading?.theme && manifest.formatVersion < 7)
				manifest.formatVersion = 7;
			else if (needsV6(w) && manifest.formatVersion < 6)
				manifest.formatVersion = 6;
			else if (w.faces.some((f) => f.secondary) && manifest.formatVersion < 5)
				manifest.formatVersion = 5;
			else if ((w.publication || w.cover) && manifest.formatVersion < 4)
				manifest.formatVersion = 4;
			else if (w.reading && manifest.formatVersion < 3)
				manifest.formatVersion = 3;
			else if (w.checks && manifest.formatVersion === 1)
				manifest.formatVersion = 2;
			const bytes = encode(payload);
			jsonSize += bytes.length;
			ensure(bytes.length <= limits.json && jsonSize <= limits.combined, large);
			const path = dataPath(w.id);
			append(path, bytes);
			const entries = [];
			for (const meta of allImages(w)) {
				const asset = await assets.get(meta.id);
				ensure(
					asset?.workId === w.id && asset.bytes instanceof ArrayBuffer,
					"元画像が見つかりません",
				);
				const path = imagePath(w.id, meta.id);
				append(path, new Uint8Array(asset.bytes));
				const mime = archiveMime(asset.mime);
				entries.push({ id: meta.id, path, mime });
				images.push({ asset: { ...asset, mime }, meta });
			}
			manifest.works.push({ id: w.id, path, assets: entries });
		}
		return images;
	});
	const index = encode(manifest);
	ensure(index.length <= limits.index, large);
	ensure(manifestSchema.safeParse(manifest).success, invalid);
	append("manifest.json", index);
	for (const { asset, meta } of originals) await verifyImage(asset, meta);
	const writer = new ZipWriter(new BlobWriter("application/zip"), {
		level: 0,
		useWebWorkers: false,
	});
	for (const [path, bytes] of files)
		await writer.add(path, new Uint8ArrayReader(bytes));
	const blob = await writer.close();
	ensure(blob.size <= limit, large);
	return blob;
}

async function unpack(file: Blob) {
	ensure(file.size <= limit, large);
	ensure(file.size >= 22, invalid);
	const end = new DataView(await file.slice(-22).arrayBuffer());
	ensure(
		end.getUint32(0, true) === 0x06054b50 && end.getUint16(20, true) === 0,
		invalid,
	);
	const count = end.getUint16(10, true);
	ensure(
		end.getUint32(4, true) === 0 &&
			end.getUint16(8, true) === count &&
			end.getUint32(16, true) + end.getUint32(12, true) === file.size - 22,
		invalid,
	);
	ensure(
		count <= limits.files && end.getUint32(12, true) <= limits.index,
		large,
	);
	const reader = new ZipReader(new BlobReader(file), {
		useWebWorkers: false,
		checkCrc32: true,
		checkOverlappingEntry: true,
		strictness: "strict",
	});
	try {
		const files = new Map<string, FileEntry>();
		let total = 0,
			jsonSize = 0;
		for await (const entry of reader.getEntriesGenerator()) {
			total += entry.uncompressedSize;
			ensure(total <= limit && files.size < count, large);
			ensure(
				!entry.directory &&
					!entry.encrypted &&
					!entry.zip64 &&
					entry.compressionMethod === 0 &&
					entry.compressedSize === entry.uncompressedSize &&
					entry.uncompressedSize > 0 &&
					!files.has(entry.filename) &&
					new TextDecoder().decode(entry.rawFilename) === entry.filename,
				invalid,
			);
			files.set(entry.filename, entry);
		}
		ensure(files.size === count, invalid);
		async function take(path: string, max: number) {
			const entry = files.get(path);
			ensure(entry, invalid);
			files.delete(path);
			ensure(entry.uncompressedSize <= max, large);
			const bytes = await entry.getData(new Uint8ArrayWriter());
			ensure(bytes.length === entry.uncompressedSize, invalid);
			return bytes;
		}
		async function json(path: string, max: number) {
			const bytes = await take(path, max);
			if (path !== "manifest.json") jsonSize += bytes.length;
			ensure(jsonSize <= limits.combined, large);
			return JSON.parse(
				new TextDecoder("utf-8", { fatal: true }).decode(bytes),
			);
		}
		const raw = await json("manifest.json", limits.index);
		ensure(typeof raw?.formatVersion === "number", invalid);
		ensure(
			raw.formatVersion === 1 ||
				raw.formatVersion === 2 ||
				raw.formatVersion === 3 ||
				raw.formatVersion === 4 ||
				raw.formatVersion === 5 ||
				raw.formatVersion === 6 ||
				raw.formatVersion === 7 ||
				raw.formatVersion === 8 ||
				raw.formatVersion === version,
			unsupported,
		);
		const parsed = manifestSchema.safeParse(raw);
		ensure(parsed.success, invalid);
		const keys = new Set<string>(),
			payloads: Payload[] = [],
			images: Asset[] = [];
		for (const item of parsed.data.works) {
			ensure(item.path === dataPath(item.id), invalid);
			const payload = checked(await json(item.path, limits.json), keys);
			const w = payload.work;
			ensure(
				(raw.formatVersion >= 9 || !w.axes) &&
					(raw.formatVersion >= 8 || !needsV8(w)) &&
					(raw.formatVersion >= 6 || !needsV6(w)) &&
					(raw.formatVersion >= 7 || !w.reading?.theme) &&
					(raw.formatVersion >= 5 || !w.faces.some((f) => f.secondary)),
				invalid,
			);
			ensure(raw.formatVersion >= 2 || !w.checks, invalid);
			ensure(raw.formatVersion >= 3 || !w.reading, invalid);
			ensure(raw.formatVersion >= 4 || (!w.cover && !w.publication), invalid);
			ensure(
				w.id === item.id && item.assets.length === allImages(w).length,
				invalid,
			);
			const loaded: Asset[] = [];
			for (const [i, meta] of allImages(w).entries()) {
				const a = item.assets[i];
				ensure(a.id === meta.id && a.path === imagePath(w.id, a.id), invalid);
				const bytes = await take(a.path, limits.image);
				const asset = {
					id: a.id,
					workId: w.id,
					bytes: bytes.slice().buffer,
					mime: a.mime,
				};
				await verifyImage(asset, meta);
				loaded.push(asset);
			}
			const ref = reissue(payload);
			payload.work = migrateAxes(w);
			for (const a of loaded)
				images.push({ ...a, id: ref(a.id), workId: w.id });
			payloads.push(payload);
		}
		ensure(!files.size, invalid);
		return { payloads, images };
	} finally {
		await reader.close();
	}
}
export async function restore(file: Blob) {
	const { payloads, images } = await unpack(file).catch((e) => {
		if (
			e instanceof Error &&
			[large, unsupported, imageError].includes(e.message)
		)
			throw e;
		throw Error(invalid);
	});
	const added = payloads.map((p) => p.work);
	try {
		const originals = new Map(
			images.map((a) => [
				a.id,
				{ id: a.id, mime: a.mime, size: a.bytes.byteLength },
			]),
		);
		const cache = payloads.map(({ work, blocks }) =>
			measure(
				work,
				blocks.length,
				blockBytes(blocks),
				allImages(work).map((image) => {
					const info = originals.get(image.id);
					ensure(info);
					return info;
				}),
			),
		);
		await db.transaction("rw", works, rows, assets, sizes, async () => {
			await works.bulkAdd(added);
			await rows.bulkAdd(payloads.flatMap((p) => p.blocks));
			await assets.bulkAdd(images);
			await sizes.bulkPut(cache);
		});
	} catch {
		throw Error("保存に失敗しました。端末の空き容量を確認してください");
	}
	return added;
}
