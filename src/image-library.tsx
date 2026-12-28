import { useEffect, useMemo, useRef, useState } from "react";
import {
	region,
	occupiedCells,
	type ImageInfo,
	type PresetSlot,
	type Work,
} from "./domain";
import type { Session } from "./store";
import { decode } from "./image-loader";

// A large original may take much more memory than the resulting thumbnail.
function thumbnailQueue() {
	let tail = Promise.resolve();
	return (task: () => Promise<void>) => {
		tail = tail.then(task, task);
	};
}

// Only keep visible thumbnails and a short lead-in. Cancel pending work when filtering.
function Thumbnail({
	image,
	enqueue,
}: {
	image: ImageInfo;
	enqueue: ReturnType<typeof thumbnailQueue>;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const [failed, fail] = useState(false);
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		let epoch = 0;
		let timer: number;
		const observer = new IntersectionObserver(
			(entries) => {
				const visible = entries.at(-1)?.isIntersecting;
				const ticket = ++epoch;
				clearTimeout(timer);
				if (!visible) {
					node.width = 0;
					return;
				}
				timer = window.setTimeout(
					() =>
						enqueue(async () => {
							const live = () => ticket === epoch;
							try {
								if (!live()) return;
								const img = await decode(image, live);
								if (!img || !live()) return;
								const scale = Math.min(
									1,
									128 / Math.max(image.width, image.height),
								);
								node.width = Math.max(1, Math.round(image.width * scale));
								node.height = Math.max(1, Math.round(image.height * scale));
								node
									.getContext("2d")
									?.drawImage(img, 0, 0, node.width, node.height);
							} catch {
								if (live()) fail(true);
							}
						}),
					100,
				);
			},
			{ rootMargin: "120px" },
		);
		observer.observe(node);
		return () => {
			observer.disconnect();
			epoch++;
			clearTimeout(timer);
		};
	}, [image, enqueue]);
	return failed ? (
		<small className="danger">読込失敗</small>
	) : (
		<canvas width={0} ref={ref} />
	);
}

export function ImageList({
	work,
	query,
	search,
	current,
	open,
}: {
	work: Work;
	query: string;
	search: (q: string) => void;
	current: string;
	open: (id: string) => void;
}) {
	const enqueue = useMemo(thumbnailQueue, []);
	const { images, faces } = work;
	const used = useMemo(() => occupiedCells(images, faces), [images, faces]);
	const term = query.toLowerCase();
	const matches = images.filter((x) => x.name.toLowerCase().includes(term));
	return (
		<>
			<label>
				ファイル名検索
				<input
					type="search"
					value={query}
					placeholder="ファイル名の一部"
					onChange={(e) => search(e.target.value)}
				/>
			</label>
			<small aria-live="polite">
				{matches.length}件 / 全{images.length}件
			</small>
			{!matches.length && (
				<p>{images.length ? "該当する画像がありません" : "画像がありません"}</p>
			)}
			<div className="image-list">
				{matches.map((a) => (
					<button
						key={a.id}
						type="button"
						className="choice image-row"
						aria-current={current === a.id}
						onClick={() => open(a.id)}
					>
						<Thumbnail enqueue={enqueue} image={a} />
						<span>
							{a.name}
							<small>
								{a.cols}列 × {a.rows}行　{used.get(a.id)?.size ?? 0}/
								{a.cols * a.rows}
							</small>
						</span>
						<span className="book-arrow" aria-hidden="true" />
					</button>
				))}
			</div>
		</>
	);
}

export function ImageManagement({
	s,
	current,
	removed,
}: {
	s: Session;
	current: ImageInfo;
	removed: () => void;
}) {
	function remove() {
		return s.run(async () => {
			const { faces, blocks } = s.imageUsage(current.id);
			if (
				!window.confirm(
					[
						`「${current.name}」を削除しますか？`,
						`登録済みの表情：${faces.size}件`,
						`使用中のブロック：全章で${blocks.length}件`,
						"元画像と紐づく表情、この画像の未確定入力を削除します。使用中のブロックは顔グラ未設定になります。本文・種別・人物・カテゴリ・プリセットは残ります。",
						"この削除は元に戻せません。",
					].join("\n"),
				)
			)
				return;
			await s.deleteImage(current.id);
			removed();
		});
	}
	return (
		<details>
			<summary>画像の管理</summary>
			<button type="button" className="danger image-delete" onClick={remove}>
				この画像を削除
			</button>
		</details>
	);
}

// A grid can be as large as the pixel dimensions. Bound both DOM and canvas usage.
export const batch = 48;
export function Cells({
	image,
	selected,
	select,
	slots,
	changes,
	multi,
	existing,
}: {
	image: ImageInfo;
	selected: number;
	select: (n: number) => void;
	slots: Map<number, PresetSlot>;
	changes: Map<number, PresetSlot>;
	multi?: {
		selected: Set<number>;
		eligible: Set<number>;
		toggle: (n: number) => void;
	};
	existing: Map<number, PresetSlot>;
}) {
	const { cols, rows } = image;
	const total = cols * rows;
	const start = Math.floor(selected / batch) * batch;
	const grid = useRef<HTMLDivElement>(null);
	const [failed, fail] = useState(false);
	useEffect(() => {
		let live = true;
		fail(false);
		decode(image, () => live)
			.then((img) => {
				if (!img || !live) return;
				grid.current?.querySelectorAll("canvas").forEach((node, i) => {
					const n = start + i;
					const { x, y, w, h } = region(image, n % cols, Math.floor(n / cols));
					const scale = Math.min(1, 192 / Math.max(w, h));
					node.width = Math.max(1, Math.round(w * scale));
					node.height = Math.max(1, Math.round(h * scale));
					node
						.getContext("2d")
						?.drawImage(img, x, y, w, h, 0, 0, node.width, node.height);
				});
			})
			.catch(() => {
				if (live) fail(true);
			});
		return () => {
			live = false;
		};
	}, [image, start, cols]);
	function jump(n: number) {
		select(n);
		requestAnimationFrame(() =>
			grid.current
				?.querySelector('[aria-pressed="true"]')
				?.scrollIntoView({ block: "center" }),
		);
	}
	const column = selected % cols,
		row = Math.floor(selected / cols);
	return (
		<>
			{failed && <small className="danger">画像読込失敗</small>}
			<div
				className="grid"
				ref={grid}
				style={{
					gridTemplateColumns: `repeat(${Math.min(cols, 4)}, minmax(0, 1fr))`,
				}}
			>
				{Array.from({ length: Math.min(batch, total - start) }, (_, i) => {
					const n = start + i,
						name = (changes.get(n) ?? slots.get(n) ?? existing.get(n))?.name;
					const state = changes.has(n)
						? "入力中"
						: existing.has(n)
							? "登録済み"
							: "未登録";
					const position = `${(n % cols) + 1}列目・${Math.floor(n / cols) + 1}行目`;
					return (
						<button
							type="button"
							key={n}
							disabled={multi && !multi.eligible.has(n)}
							aria-pressed={multi ? multi.selected.has(n) : selected === n}
							aria-label={[position, name, state].join(" ")}
							onClick={() => (multi ? multi.toggle(n) : select(n))}
						>
							<canvas />
							{multi?.eligible.has(n) && (
								<span className="batch-mark" aria-hidden="true">
									{multi.selected.has(n) ? "☑" : "☐"}
								</span>
							)}
							{cols > 4 && (
								<small>
									{(n % cols) + 1}列 {Math.floor(n / cols) + 1}行
								</small>
							)}
							{name && <span className="cell-label">{name}</span>}
							{state !== "未登録" && (
								<small aria-hidden="true" data-state={state}>
									{state === "登録済み" ? "✓" : "●"}
								</small>
							)}
						</button>
					);
				})}
			</div>
			{total > batch && (
				<div className="row">
					<button
						type="button"
						disabled={!start}
						onClick={() => jump(start - batch)}
					>
						前のマスへ
					</button>
					<button
						type="button"
						disabled={start + batch >= total}
						onClick={() => jump(start + batch)}
					>
						次のマスへ
					</button>
				</div>
			)}
			<details>
				<summary>
					{column + 1}列目・{row + 1}行目
				</summary>
				<form
					className="row"
					key={selected}
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(e.currentTarget);
						jump(
							(Number(data.get("row")) - 1) * cols +
								Number(data.get("col")) -
								1,
						);
					}}
				>
					<label>
						選択列
						<input
							required
							type="number"
							name="col"
							min={1}
							max={cols}
							defaultValue={column + 1}
						/>
					</label>
					<label>
						選択行
						<input
							required
							type="number"
							name="row"
							min={1}
							max={rows}
							defaultValue={row + 1}
						/>
					</label>
					<button type="submit">移動</button>
				</form>
			</details>
		</>
	);
}
