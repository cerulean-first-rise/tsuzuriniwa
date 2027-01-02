import { useState } from "react";
import { categoryTree, type Work } from "./domain";

export type Category = Work["categories"][number];
export function categories(w: Work, type: Category["type"]) {
	const tree = categoryTree(w.categories.filter((c) => c.type === type));
	const result: (Category & { path: string[]; short: string })[] = [];
	function walk(key: string, path: string[], names: string[]) {
		for (const item of tree.get(key) ?? []) {
			const ids = [...path, item.id],
				labels = [...names, item.name];
			result.push({
				...item,
				path: ids,
				short: item.name,
				name: labels.join(" / "),
			});
			walk(item.id, ids, labels);
		}
	}
	walk("", [], []);
	return result;
}

export function FaceFilter({
	cats,
	value,
	select,
}: {
	cats: ReturnType<typeof categories>;
	value: string;
	select: (id: string) => void;
}) {
	const path = cats.find((c) => c.id === value)?.path ?? [];
	return (
		<div className="face-levels">
			<select
				aria-label="表情絞り込み"
				value={path[0] ?? value}
				onChange={(e) => select(e.target.value)}
			>
				<option value="*">全カテゴリ</option>
				<option value="">未分類</option>
				{cats
					.filter((c) => !c.parent)
					.map((c) => (
						<option key={c.id} value={c.id}>
							{c.short}
						</option>
					))}
			</select>
			{path.map((parent, i) => {
				const children = cats.filter((c) => c.parent === parent);
				return (
					children.length > 0 && (
						<select
							key={parent}
							aria-label={i === 0 ? "子カテゴリ絞り込み" : "孫カテゴリ絞り込み"}
							value={path[i + 1] ?? parent}
							onChange={(e) => select(e.target.value)}
						>
							<option value={parent}>
								{i === 0 ? "全ての子" : "全ての孫"}
							</option>
							{children.map((c) => (
								<option key={c.id} value={c.id}>
									{c.short}
								</option>
							))}
						</select>
					)
				);
			})}
		</div>
	);
}
export function useBatch<T>() {
	const [selected, set] = useState<Set<T>>();
	function toggle(id: T) {
		const next = new Set(selected);
		if (!next.delete(id)) next.add(id);
		set(next);
	}
	return { selected, set, toggle };
}
export function Batch<T>({
	batch,
	ids,
	cats,
	apply,
	save = false,
}: {
	batch: ReturnType<typeof useBatch<T>>;
	ids: T[];
	cats: Category[];
	apply: (selected: Set<T>, category: string) => void;
	save?: boolean;
}) {
	const [value, choose] = useState("");
	const { selected, set } = batch;
	if (!selected)
		return (
			<button
				type="button"
				className="wide"
				disabled={!ids.length}
				onClick={() => {
					choose("");
					set(new Set());
				}}
			>
				カテゴリ一括設定
			</button>
		);
	const visible = new Set(ids.filter((id) => selected.has(id)));
	return (
		<div className="category-batch">
			<div className="row">
				<button type="button" onClick={() => set(new Set(ids))}>
					全選択
				</button>
				<button type="button" onClick={() => set(new Set())}>
					選択解除
				</button>
			</div>
			<select
				aria-label="一括設定するカテゴリ"
				value={value}
				onChange={(e) => choose(e.target.value)}
			>
				<option value="">未分類</option>
				{cats.map((c) => (
					<option value={c.id} key={c.id}>
						{c.name}
					</option>
				))}
			</select>
			<div className="row">
				<button type="button" onClick={() => set(undefined)}>
					キャンセル
				</button>
				<button
					className="primary"
					type="button"
					disabled={!visible.size}
					onClick={() => apply(visible, value)}
				>
					{visible.size}件に{save ? "一括保存" : "適用"}
				</button>
			</div>
		</div>
	);
}
