import { useRef, useState, useLayoutEffect } from "react";
import { id, region, type ImageInfo } from "./domain";
import type { Session } from "./store";

type PendingImage = { key: string; file: File };
export async function describeImage(
	{ key, file }: PendingImage,
	workId: string,
	cols: number,
	rows: number,
): Promise<ImageInfo> {
	const img = new Image();
	const url = URL.createObjectURL(file);
	try {
		img.src = url;
		await img.decode();
	} catch {
		throw Error("画像を読み込めません。形式や破損を確認してください。");
	} finally {
		URL.revokeObjectURL(url);
	}
	const item = {
		id: key,
		workId,
		name: file.name,
		width: img.naturalWidth,
		height: img.naturalHeight,
		cols,
		rows,
	};
	img.removeAttribute("src");
	region(item, 0, 0);
	return item;
}

export function ImageImport({
	s,
	onList,
	pendingChanged,
	active,
}: {
	s: Session;
	onList: () => void;
	pendingChanged: (dirty: boolean) => void;
	active: boolean;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [files, setFiles] = useState<PendingImage[]>([]);
	const [custom, customize] = useState(false);
	useLayoutEffect(
		() => pendingChanged(files.length > 0),
		[files, pendingChanged],
	);
	const [cols, columns] = useState("4"),
		[rows, lines] = useState("2");
	const [progress, setProgress] = useState(0);
	const [result, setResult] = useState<{ saved: number; errors: string[] }>();
	useLayoutEffect(() => {
		if (!active && !files.length) setResult(undefined);
	}, [active, files]);
	function clear() {
		if (input.current) input.current.value = "";
		setFiles([]);
		setResult(undefined);
	}
	function register() {
		if (!files.length || progress || s.busy) return;
		return s.run(async () => {
			const failed: PendingImage[] = [];
			const errors: string[] = [];
			let saved = 0;
			for (const [i, pending] of files.entries()) {
				const { file } = pending;
				setProgress(i + 1);
				try {
					const item = await describeImage(
						pending,
						s.work.id,
						Number(cols),
						Number(rows),
					);
					// Each successful transaction advances the revision used by the next file.
					await s.write(
						{ ...s.work, images: [...s.work.images, item] },
						[],
						[],
						file,
					);
					saved++;
				} catch (error) {
					failed.push(pending);
					const reason =
						error instanceof Error && error.name === "QuotaExceededError"
							? "端末の保存容量が不足しています。"
							: error instanceof Error && error.message
								? error.message
								: "端末に保存できませんでした。";
					errors.push(`${i + 1}. ${file.name}　${reason}`);
				}
			}
			if (input.current) input.current.value = "";
			setFiles(failed);
			setResult({ saved, errors });
			setProgress(0);
		});
	}
	const retry = !!result?.errors.length;
	return (
		<section aria-label="元画像の登録">
			<h1>画像を追加</h1>
			<small>
				複数選択できます。登録前に追加で選んだ画像も、同じ列数・行数で登録します。
			</small>
			<input
				type="file"
				ref={input}
				aria-label="画像ファイル"
				accept="image/*"
				multiple
				onChange={(e) => {
					const picked = Array.from(e.currentTarget.files ?? [], (file) => ({
						key: id(),
						file,
					}));
					if (!picked.length) return;
					setFiles((prev) => [...prev, ...picked]);
					setResult(undefined);
				}}
			/>
			{!!files.length && !progress && (
				<>
					<details>
						<summary>
							{retry ? "再試行対象" : "選択中"}（{files.length}件）
						</summary>
						<ol className="image-names">
							{files.map(({ file, key }) => (
								<li key={key}>{file.name}</li>
							))}
						</ol>
					</details>
					{!retry && (
						<button type="button" onClick={clear}>
							選択をクリア
						</button>
					)}
				</>
			)}
			<div>
				<button
					aria-pressed={!custom && cols === "1" && rows === "1"}
					type="button"
					onClick={() => {
						customize(false);
						columns("1");
						lines("1");
					}}
				>
					1 × 1
				</button>
				<button
					aria-pressed={!custom && cols === "4" && rows === "2"}
					type="button"
					onClick={() => {
						customize(false);
						columns("4");
						lines("2");
					}}
				>
					4 × 2
				</button>
				<button
					type="button"
					aria-pressed={custom}
					onClick={() => customize(true)}
				>
					その他
				</button>
				{custom && (
					<div className="row">
						<label>
							列
							<input
								type="number"
								value={cols}
								onChange={(e) => columns(e.target.value)}
							/>
						</label>
						<label>
							行
							<input
								type="number"
								value={rows}
								onChange={(e) => lines(e.target.value)}
							/>
						</label>
					</div>
				)}
			</div>
			<button
				className="primary"
				type="button"
				disabled={!files.length || !!progress || s.busy}
				onClick={register}
			>
				{retry ? "失敗した画像を再試行" : "画像を登録"}
			</button>
			<div aria-live="polite">
				{progress > 0 ? (
					<>
						画像を登録中（{progress}/{files.length}件）
						<progress
							className="wide"
							max={files.length}
							value={progress - 1}
						/>
					</>
				) : (
					result &&
					(retry ? (
						<div role="alert">
							登録成功 {result.saved}件・失敗 {result.errors.length}件
							<ul className="image-names">
								{result.errors.map((error) => (
									<li key={error}>{error}</li>
								))}
							</ul>
							<small>
								失敗した画像だけが残っています。選び直す場合は閉じてください。
							</small>
							<button type="button" onClick={clear}>
								閉じる
							</button>
						</div>
					) : (
						<>
							<strong>✓ {result.saved}件の画像を登録しました。</strong>
							<button className="wide" type="button" onClick={onList}>
								元画像一覧へ
							</button>
						</>
					))
				)}
			</div>
		</section>
	);
}
