import { useState } from "react";
import type { Work } from "./domain";

export type Category = Work["categories"][number];
export function categories(w: Work, type: Category["type"]) {
	const members = w.categories.filter((c) => c.type === type);
	const children = new Map<string, Category[]>();
	for (const c of members)
		if (c.parent) {
			const siblings = children.get(c.parent) ?? [];
			siblings.push(c);
			children.set(c.parent, siblings);
		}
	return members
		.filter((c) => !c.parent)
		.flatMap((c) => [
			c,
			...(children.get(c.id) ?? []).map((x) => ({
				...x,
				name: `${c.name} / ${x.name}`,
			})),
		]);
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
