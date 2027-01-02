import { useState } from "react";
import { DragGrip } from "./chapter-grip";
import { changeClassification, moveVisible, type Entry } from "./domain";
import type { Session } from "./store";

export function Axes({ s }: { s: Session }) {
	const w = s.work,
		axes = w.axes ?? [];
	const [edit, set] = useState<{ id: string; axis: string; name: string }>();
	function form() {
		if (!edit) return null;
		const d = edit;
		return (
			<form
				className="axis-form"
				onSubmit={(e) => {
					e.preventDefault();
					void s.run(async () => {
						await s.write(changeClassification(w, d.axis, d.id, d.name));
						set(undefined);
					});
				}}
			>
				<label>
					{d.axis ? "項目名" : "分類軸名"}
					<input
						value={d.name}
						onChange={(e) => set({ ...d, name: e.target.value })}
					/>
				</label>
				{d.axis && d.id && (
					<label>
						所属する分類軸
						<select
							value={d.axis}
							onChange={(e) => set({ ...d, axis: e.target.value })}
						>
							{axes.map((a) => (
								<option key={a.id} value={a.id}>
									{a.name}
								</option>
							))}
						</select>
					</label>
				)}
				<div className="row">
					<button type="button" onClick={() => set(undefined)}>
						キャンセル
					</button>
					<button type="submit" className="primary" disabled={!d.name.trim()}>
						保存
					</button>
				</div>
			</form>
		);
	}
	function row(items: Entry[], i: number, axis = "") {
		const item = items[i];
		const nested = axis ? [] : w.categories.filter((c) => c.axis === item.id);
		return (
			<div key={item.id} className={axis ? "order-row" : "order-row card"}>
				<DragGrip
					items={items}
					label={axis ? "項目" : "分類軸"}
					index={i}
					locked={s.busy || !!edit}
					move={(to) =>
						s.run(() =>
							s.write(
								axis
									? {
											...w,
											categories: moveVisible(w.categories, items, i, to),
										}
									: { ...w, axes: moveVisible(axes, axes, i, to) },
							),
						)
					}
				/>
				{edit?.id === item.id ? (
					form()
				) : (
					<button
						className="category-entry"
						type="button"
						disabled={!!edit}
						aria-label={`${axis ? "項目" : "分類軸"}「${item.name}」を編集`}
						onClick={() => set({ axis, name: item.name, id: item.id })}
					>
						<span>{item.name}</span>
						<span>編集</span>
					</button>
				)}
				{!axis && (
					<details className="axis-items">
						<summary>
							{item.name}の項目（{nested.length}）
						</summary>
						{edit?.axis === item.id && !edit.id ? (
							form()
						) : (
							<button
								className="wide primary"
								type="button"
								disabled={!!edit}
								onClick={() => set({ axis: item.id, id: "", name: "" })}
							>
								＋ 項目を追加
							</button>
						)}
						{nested.map((_, j) => row(nested, j, item.id))}
					</details>
				)}
			</div>
		);
	}
	return (
		<section className="category-manager axis-manager">
			<h1>表情分類管理</h1>
			{edit && !edit.id && !edit.axis ? (
				form()
			) : (
				<button
					type="button"
					className="primary wide"
					disabled={!!edit}
					onClick={() => set({ id: "", name: "", axis: "" })}
				>
					＋ 分類軸を追加
				</button>
			)}
			{axes.map((_, i) => row(axes, i))}
		</section>
	);
}
