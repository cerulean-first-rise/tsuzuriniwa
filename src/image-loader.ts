import { assets } from "./store";
import { ensure, type ImageInfo } from "./domain";
export async function decode(a: ImageInfo, current: () => boolean) {
	const file = await assets.get(a.id);
	if (!current()) return;
	ensure(file && file.workId === a.workId);
	const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mime }));
	try {
		const img = new Image();
		img.src = url;
		await img.decode();
		return img;
	} finally {
		URL.revokeObjectURL(url);
	}
}
