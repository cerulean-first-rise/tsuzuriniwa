import { useState } from "react";
import {
	applyChoices,
	choicesFor,
	itemIndex,
	type Choices,
	type Work,
} from "./domain";
export type Category = Work["categories"][number];
export function AxisFields({
	w,
	values,
	set,
	mode,
}: {
	w: Work;
	values: Choices;
	set: (next: Choices) => void;
	mode: "絞り込み" | "一括設定" | "分類";
}) {
	const choice = mode !== "分類";
	return (
		<div className="axis-fields">
			{w.axes?.map((a) => (
				<label key={a.id}>
					{a.name}
					<select
						aria-label={`${mode}：${a.name}`}
						value={values[a.id] ?? (choice ? "*" : "")}
						onChange={(e) => {
							const next = { ...values };
							if (e.target.value === "*") delete next[a.id];
							else next[a.id] = e.target.value;
							set(next);
						}}
					>
						{choice && (
							<option value="*">
								{mode === "絞り込み" ? "すべて" : "変更しない"}
							</option>
						)}
						<option value="">未設定</option>
						{w.categories
							.filter((c) => c.axis === a.id)
							.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
					</select>
				</label>
			))}
		</div>
	);
}
export function Assign({
	w,
	value,
	set,
}: {
	w: Work;
	value: string;
	set: (v: string) => void;
}) {
	return (
		<AxisFields
			w={w}
			mode="分類"
			values={choicesFor(itemIndex(w), value)}
			set={(next) => set(applyChoices(w, value, next))}
		/>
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
	w,
	apply,
	save = false,
}: {
	batch: ReturnType<typeof useBatch<T>>;
	ids: T[];
	w: Work;
	apply: (selected: Set<T>, category: Choices) => void;
	save?: boolean;
}) {
	const [value, choose] = useState<Choices>({});
	const { selected, set } = batch;
	if (!selected)
		return (
			<button
				type="button"
				className="wide"
				disabled={!ids.length}
				onClick={() => {
					choose({});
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
			<AxisFields w={w} mode="一括設定" values={value} set={choose} />{" "}
			<div className="row">
				<button type="button" onClick={() => set(undefined)}>
					キャンセル
				</button>
				<button
					className="primary"
					type="button"
					disabled={!visible.size || !Object.keys(value).length}
					onClick={() => apply(visible, value)}
				>
					{visible.size}件に{save ? "一括保存" : "適用"}
				</button>
			</div>
		</div>
	);
}
