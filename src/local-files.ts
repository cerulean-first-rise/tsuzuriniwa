// Only the standalone build contains the resource table. Regular builds keep
// their normal URLs and fetch just the files needed by the selected book.
export const standalone = import.meta.env.MODE === "standalone";
const files: Record<string, string> = standalone
	? JSON.parse(document.getElementById("local-files")?.textContent ?? "{}")
	: {};

export function localFile(path: string): string {
	if (!standalone) return `${import.meta.env.BASE_URL}${path.slice(1)}`;
	if (!Object.hasOwn(files, path))
		throw Error(`同梱ファイルがありません。${path}`);
	return files[path];
}
