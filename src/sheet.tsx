import { useState } from "react";
import { Batch, categories, useBatch } from "./category-tools";
import {
	categoryLabel,
	cellOf,
	ensure,
	registeredSlots,
	registerLayout,
	type Face,
	type ImageInfo,
	type PresetSlot,
} from "./domain";
import { Cells, batch as pageSize } from "./image-library";
import { Presets } from "./presets";
import type { Session } from "./store";

// Only the editor holds the original target. Presets never carry a face ID.
type Cell = PresetSlot & { original?: Face };
export type Draft = {
	cells: Map<number, Cell>;
	sourceId?: string;
	// Loading a preset replaces its layout, not registrations on the sheet.
	applied?: Set<number>;
};
export function Sheet({
	s,
	a,
	person,
	index,
	point,
	draft = { cells: new Map() },
	setDraft,
	presetName,
	setName,
}: {
	s: Session;
	a: ImageInfo;
	person: string;
	index: number;
	point: (n: number) => void;
	draft?: Draft;
	setDraft: (d: Draft) => void;
	presetName?: string;
	setName: (value: string) => void;
}) {
	const w = s.work;
	const { cells, sourceId, applied } = draft;
	const [last, remember] = useState("");
	const batch = useBatch<number>();
	const [chosen, selectFace] = useState("");
	const cats = categories(w, "表情");
	const existing = registeredSlots(w, a, person);
	const representatives = new Map<number, Face>();
	const options: Face[] = [];
	for (const f of w.faces) {
		if (f.image !== a.id || f.person !== person) continue;
		const { row, column } = cellOf(a, f.rect);
		const n = row * a.cols + column;
		if (n === index) options.push(f);
		if (!f.secondary) representatives.set(n, f);
	}
	const layout = new Map(existing);
	if (applied)
		for (const n of layout.keys()) if (!applied.has(n)) layout.delete(n);
	for (const [n, slot] of cells) {
		if (slot.name.trim()) layout.set(n, slot);
		else layout.delete(n);
	}
	function read(n: number): Cell {
		const original =
			(!batch.selected &&
				n === index &&
				options.find((x) => x.id === chosen)) ||
			representatives.get(n);
		return (
			cells.get(n) ?? {
				row: Math.floor(n / a.cols),
				column: n % a.cols,
				name: original?.name ?? "",
				category: original?.category ?? last,
				original,
			}
		);
	}
	const current = read(index);
	const changed = cells.get(index);
	const pending = [...cells.values()].filter(
		(x) =>
			x.name.trim() &&
			(!x.original ||
				x.name.trim() !== x.original.name ||
				x.category !== x.original.category),
	);
	const cleared = [...cells.values()].some((x) => x.original && !x.name.trim());
	function stage(next: Map<number, Cell>) {
		setDraft({ ...draft, cells: next });
		s.clearError();
	}
	function put(next: Map<number, Cell>, n: number, x: Cell) {
		if (
			x.original &&
			x.original.name === x.name &&
			x.original.category === x.category
		)
			next.delete(n);
		else next.set(n, x);
	}
	function change(patch: Partial<Pick<Cell, "name" | "category">>) {
		const next = new Map(cells);
		if (patch.category !== undefined) remember(patch.category);
		put(next, index, { ...current, ...patch });
		stage(next);
	}
	function cancel() {
		selectFace("");
		const next = new Map(cells);
		next.delete(index);
		stage(next);
	}
	function choose(original?: Face) {
		if (
			changed?.name.trim() &&
			!window.confirm("このマスの入力を破棄して編集対象を切り替えますか？")
		)
			return;
		if (original) {
			selectFace(original.id);
			const next = new Map(cells);
			next.delete(index);
			return stage(next);
		}
		stage(
			new Map(cells).set(index, {
				row: current.row,
				column: current.column,
				name: "",
				category: last,
			}),
		);
	}
	function save(slots: Cell[]) {
		void s.run(async () => {
			ensure(
				slots.length && slots.every((x) => x.name.trim()),
				"表情名を入力してください",
			);
			const targets = new Map<number, Face>();
			const rest = new Map(cells);
			const saved = applied && new Set(applied);
			for (const x of slots) {
				const n = x.row * a.cols + x.column;
				if (x.original) targets.set(n, x.original);
				rest.delete(n);
				saved?.add(n);
			}
			await s.write(
				registerLayout(
					w,
					{ cols: a.cols, rows: a.rows, slots },
					a.id,
					person,
					targets,
				),
			);
			selectFace(targets.get(index)?.id ?? "");
			setDraft({ ...draft, cells: rest, applied: saved });
		});
	}
	const start = Math.floor(index / pageSize) * pageSize;
	const eligible = [...new Set([...existing.keys(), ...cells.keys()])].filter(
		(n) => n >= start && n < start + pageSize && read(n).name.trim(),
	);
	const adding = pending.every((x) => !x.original);
	return (
		<>
			<details>
				<summary>表情配置プリセット</summary>
				<Presets
					s={s}
					draftName={presetName}
					rememberName={setName}
					source={w.presets.find((p) => p.id === sourceId)}
					onSaved={(key) => setDraft({ ...draft, sourceId: key })}
					layout={{
						cols: a.cols,
						rows: a.rows,
						slots: [...layout.values()]
							.sort((x, y) => x.row - y.row || x.column - y.column)
							.map(({ column, row, name, category }) => ({
								column,
								row,
								name: name.trim(),
								category,
							})),
					}}
					load={(p) => {
						if (a.cols !== p.cols || a.rows !== p.rows) return false;
						if (
							cells.size &&
							!window.confirm(
								"入力中のマスをプリセットの内容に置き換えますか？ 登録済みの表情は変わりません。",
							)
						)
							return false;
						setDraft({
							cells: new Map(
								p.slots.map((x) => [x.row * a.cols + x.column, { ...x }]),
							),
							sourceId: p.id,
							applied: new Set(),
						});
						batch.set(undefined);
						s.clearError();
						point(p.slots[0].row * a.cols + p.slots[0].column);
						document
							.querySelector(".grid")
							?.scrollIntoView({ block: "center" });
						return true;
					}}
				/>
			</details>
			<Batch
				batch={batch}
				ids={eligible}
				cats={cats}
				apply={(ids, category) => {
					const next = new Map(cells);
					for (const n of ids) put(next, n, { ...read(n), category });
					stage(next);
					batch.set(undefined);
				}}
			/>
			<small>
				選択人物　登録済み {existing.size}/{a.cols * a.rows}マス ・ 未保存{" "}
				{cells.size}件
			</small>
			<Cells
				image={a}
				selected={index}
				select={(n) => {
					point(n);
					selectFace("");
					if (batch.selected) batch.set(new Set());
				}}
				slots={layout}
				changes={cells}
				existing={existing}
				multi={
					batch.selected
						? {
								selected: batch.selected,
								eligible: new Set(eligible),
								toggle: batch.toggle,
							}
						: undefined
				}
			/>
			{!batch.selected && (
				<>
					{options.length > 1 && current.original && (
						<label>
							編集対象
							<select
								value={current.original?.id ?? ""}
								onChange={(e) =>
									choose(options.find((f) => f.id === e.target.value))
								}
							>
								{options.map((f) => (
									<option key={f.id} value={f.id}>
										{f.name}（{categoryLabel(w, f.category)}）
									</option>
								))}
							</select>
						</label>
					)}
					{options.length > 0 && !current.original && (
						<small>別表情として追加します</small>
					)}
					<label>
						表情名
						<input
							placeholder="表情名"
							value={current.name}
							onChange={(e) => change({ name: e.target.value })}
						/>
					</label>
					<label>
						表情カテゴリ
						<select
							aria-label="表情カテゴリ"
							value={current.category}
							onChange={(e) => change({ category: e.target.value })}
						>
							<option value="">未分類</option>
							{cats.map((c) => (
								<option value={c.id} key={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
					{cleared && (
						<small className="danger">
							登録済み表情の名前を入力するか、マスの変更を取り消してください。
						</small>
					)}
					<button
						className="primary wide"
						type="button"
						disabled={!person || !pending.length || cleared}
						onClick={() => save(pending)}
					>
						{adding && pending.length === 1
							? "表情を登録"
							: adding && pending.length > 1
								? `${pending.length}件を一括登録`
								: pending.length
									? `${pending.length}件を保存する`
									: "変更を保存する"}
					</button>
					{changed && (
						<button type="button" onClick={cancel}>
							このマスの変更を取消
						</button>
					)}
					{current.original && options.length >= 1 && (
						<button type="button" onClick={() => choose()}>
							別表情を追加
						</button>
					)}
					{changed && !current.original && options.length > 1 && (
						<select
							aria-label="入力を反映する表情"
							value=""
							onChange={(e) => {
								const original = options.find((x) => x.id === e.target.value);
								if (!original) return;
								const next = new Map(cells);
								put(next, index, { ...changed, original });
								selectFace(original.id);
								stage(next);
							}}
						>
							<option value="">この入力で既存表情を更新…</option>
							{options.map((f) => (
								<option key={f.id} value={f.id}>
									{f.name}（{categoryLabel(w, f.category)}）
								</option>
							))}
						</select>
					)}
					{changed && !current.original && options.length === 1 && (
						<button
							type="button"
							onClick={() => {
								const next = new Map(cells);
								put(next, index, { ...changed, original: options[0] });
								stage(next);
							}}
						>
							「{options[0].name}」の更新に切替
						</button>
					)}
					{person && changed && pending.includes(changed) && cells.size > 1 && (
						<button type="button" onClick={() => save([changed])}>
							このマスだけ保存
						</button>
					)}
				</>
			)}
		</>
	);
}
