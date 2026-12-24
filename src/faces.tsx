import { Presets } from "./presets";
import { useMemo, useState, useRef, useEffect, type ReactNode } from "react";
import { type Session, assets } from "./store";
import {
	id,
	assign,
	region,
	ensure,
	type Block,
	type ImageInfo,
	type Rect,
	type Work,
	type Entry,
	type Face,
	type PresetSlot,
	occupiedCells,
	registeredSlots,
	registerLayout,
} from "./domain";

function Picture({ a, rect }: { a: ImageInfo; rect?: Rect }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [failed, fail] = useState(false);
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		let live = true;
		const observer = new IntersectionObserver(
			(events) => {
				if (!events.some((x) => x.isIntersecting)) return;
				observer.disconnect();
				async function load(node: HTMLCanvasElement) {
					const file = await assets.get(a.id);
					ensure(file && file.workId === a.workId);
					const url = URL.createObjectURL(
						new Blob([file.bytes], { type: file.mime }),
					);
					try {
						const img = new Image();
						img.src = url;
						await img.decode();
						if (!live) return;
						const { x, y, w, h } = rect ?? {
							x: 0,
							y: 0,
							w: a.width,
							h: a.height,
						};
						const scale = Math.min(1, (rect ? 192 : 1200) / Math.max(w, h));
						node.width = Math.max(1, Math.round(w * scale));
						node.height = Math.max(1, Math.round(h * scale));
						const ctx = node.getContext("2d");
						ensure(ctx);
						ctx.drawImage(img, x, y, w, h, 0, 0, node.width, node.height);
					} finally {
						URL.revokeObjectURL(url);
					}
				}
				load(el).catch(() => {
					if (live) fail(true);
				});
			},
			{ rootMargin: "200px" },
		);
		observer.observe(el);
		return () => {
			live = false;
			observer.disconnect();
		};
	}, [a, rect]);
	return failed ? (
		<small className="danger">画像読込失敗</small>
	) : (
		<canvas
			aria-label={a.name}
			ref={canvas}
			style={{ aspectRatio: `${rect?.w ?? a.width}/${rect?.h ?? a.height}` }}
		/>
	);
}
export function Portrait({ s, face }: { s: Session; face: string }) {
	const f = s.work.faces.find((x) => x.id === face),
		a = s.work.images.find((x) => x.id === f?.image);
	return f && a ? (
		<span className="portrait" title={f.name}>
			<Picture a={a} rect={f.rect} />
		</span>
	) : null;
}
function Options({ items }: { items: Entry[] }) {
	return items.map((x) => (
		<option value={x.id} key={x.id}>
			{x.name}
		</option>
	));
}
function Filter({
	items,
	cats,
	label,
	children,
}: {
	items: (Entry & { category: string })[];
	cats: Entry[];
	label: string;
	children: (x: Entry) => ReactNode;
}) {
	const [query, search] = useState(""),
		[category, filter] = useState("*");
	const results = items.filter(
		(x) =>
			x.name.includes(query) && (category === "*" || category === x.category),
	);
	return (
		<>
			<div className="row">
				<input
					placeholder={`${label}検索`}
					aria-label={`${label}検索`}
					value={query}
					onChange={(e) => search(e.target.value)}
				/>
				<select
					aria-label={`${label}絞り込み`}
					value={category}
					onChange={(e) => filter(e.target.value)}
				>
					<option value="*">全カテゴリ</option>
					<option value="">未分類</option>
					<Options items={cats} />
				</select>
			</div>
			<div className="strip">
				{results.length ? (
					results.map(children)
				) : (
					<small>{items.length ? "該当なし" : `${label}がありません`}</small>
				)}
			</div>
		</>
	);
}
function categories(w: Work, type: string) {
	return w.categories.filter((c) => c.type === type);
}
function CategoryManager({ s, group }: { s: Session; group: "人物" | "表情" }) {
	const [value, setValue] = useState("");
	const w = s.work;
	const name = value.trim();
	return (
		<details className="category-manager">
			<summary>{group}カテゴリを作成</summary>
			<div className="row">
				<input
					placeholder={`${group}カテゴリ名`}
					aria-label={`${group}カテゴリ名`}
					value={value}
					onChange={(e) => setValue(e.target.value)}
				/>
				<button
					className="primary"
					type="button"
					disabled={!name}
					onClick={() =>
						s.run(async () => {
							ensure(
								!categories(w, group).some((x) => x.name === name),
								"未登録のカテゴリ名を入力してください",
							);
							await s.write({
								...w,
								categories: [
									...w.categories,
									{ workId: w.id, id: id(), name, type: group },
								],
							});
							setValue("");
						})
					}
				>
					カテゴリ追加
				</button>
			</div>
		</details>
	);
}

function FaceEditor({
	s,
	face,
	close,
}: {
	s: Session;
	face: Face;
	close: () => void;
}) {
	const [name, setName] = useState(face.name),
		[category, setCategory] = useState(face.category);
	const panel = useRef<HTMLElement>(null);
	useEffect(() => {
		panel.current?.scrollIntoView({ block: "center" });
	}, []);
	const w = s.work;
	const trimmed = name.trim();
	const error = !trimmed
		? "表情名を入力してください"
		: w.faces.some(
					(x) =>
						x.person === face.person &&
						x.id !== face.id &&
						x.name.trim() === trimmed,
				)
			? "同じ人物に同名の表情があります"
			: "";
	function save() {
		return s.run(async () => {
			ensure(!error, error);
			await s.write({
				...w,
				faces: w.faces.map((x) =>
					x.id === face.id ? { ...x, name: trimmed, category } : x,
				),
			});
			close();
		});
	}
	return (
		<section
			ref={panel}
			className="face-settings"
			aria-label="登録済み表情の編集"
		>
			<div className="story">
				<Portrait s={s} face={face.id} />
				<h3>表情を編集</h3>
			</div>
			<label>
				表情名
				<input
					aria-label="登録済みの表情名"
					value={name}
					onChange={(e) => {
						s.clearError();
						setName(e.target.value);
					}}
				/>
			</label>
			<label>
				表情カテゴリ
				<select
					aria-label="登録済みの表情カテゴリ"
					value={category}
					onChange={(e) => {
						s.clearError();
						setCategory(e.target.value);
					}}
				>
					<option value="">未分類</option>
					<Options items={categories(w, "表情")} />
				</select>
			</label>
			{error && (
				<small role="alert" className="danger">
					{error}
				</small>
			)}
			<div className="row">
				<button
					type="button"
					onClick={() => {
						s.clearError();
						close();
					}}
				>
					キャンセル
				</button>
				<button
					type="button"
					className="primary"
					disabled={!!error}
					onClick={save}
				>
					保存
				</button>
			</div>
		</section>
	);
}

function FaceList({ s, person }: { s: Session; person: string }) {
	const w = s.work;
	const [editing, setEditing] = useState("");
	const faces = w.faces.filter((x) => x.person === person);
	const face = faces.find((x) => x.id === editing);
	return (
		<>
			<Filter label="表情" items={faces} cats={categories(w, "表情")}>
				{(f) => (
					<button
						type="button"
						key={f.id}
						aria-label={`${f.name}を編集`}
						aria-pressed={editing === f.id}
						onClick={() => {
							s.clearError();
							setEditing(f.id);
						}}
					>
						<Portrait s={s} face={f.id} />
						{f.name}
					</button>
				)}
			</Filter>
			{face && (
				<FaceEditor
					key={face.id}
					s={s}
					face={face}
					close={() => setEditing("")}
				/>
			)}
		</>
	);
}

function ImageSelector({
	s,
	current,
	select,
	removed,
}: {
	s: Session;
	current: ImageInfo;
	select: (id: string) => void;
	removed: (image: string, next: string) => void;
}) {
	const [query, search] = useState("");
	const { images, faces } = s.work;
	const options = useMemo(() => {
		const used = occupiedCells(images, faces);
		return images.map((a, i) => ({
			id: a.id,
			key: a.name.toLowerCase(),
			label: `${i + 1}. ${a.name}（${a.cols}×${a.rows}）${used.get(a.id)?.size ?? 0}/${a.cols * a.rows}`,
		}));
	}, [images, faces]);
	const term = query.toLowerCase();
	const matches = options.filter((x) => x.key.includes(term));
	const visible = matches.some((x) => x.id === current.id);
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
			const index = matches.findIndex((x) => x.id === current.id);
			const next = matches[index + 1] ?? matches[index - 1];
			if (!next) search("");
			removed(current.id, next?.id ?? s.work.images[0]?.id ?? "");
		});
	}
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
				{!matches.length && "　該当する画像がありません"}
			</small>
			<select
				aria-label="元画像"
				value={visible ? current.id : ""}
				disabled={!matches.length}
				onChange={(e) => select(e.target.value)}
			>
				{!visible && (
					<option disabled value="">
						検索結果から選択
					</option>
				)}
				{matches.map((x) => (
					<option key={x.id} value={x.id}>
						{x.label}
					</option>
				))}
			</select>
			<small>
				編集中　{options.find((x) => x.id === current.id)?.label}
				{!visible && "（検索対象外）"}
			</small>
			<small>登録済みマス数 / 全マス数。空きマスがあっても使えます。</small>
			<button
				type="button"
				className="danger image-delete"
				disabled={!visible}
				onClick={remove}
			>
				この画像を削除
			</button>
		</>
	);
}

export function Library({ s }: { s: Session }) {
	const w = s.work;
	const [key, select] = useState(""),
		[name, type] = useState(""),
		[standard, change] = useState<string>(),
		[aliases, rename] = useState(""),
		[cat, tag] = useState("");

	const [person, choose] = useState(w.people[0]?.id ?? ""),
		[image, show] = useState(w.images[0]?.id ?? "");
	const [drafts, setDrafts] = useState<
		Record<
			string,
			{
				cells: Map<number, PresetSlot>;
				loaded: boolean;
				sourceId?: string;
				registered?: Map<number, PresetSlot>;
			}
		>
	>({});
	const fileInput = useRef<HTMLInputElement>(null);
	const lastUpload = useRef("");
	const [files, upload] = useState<File[]>([]),
		[cols, columns] = useState("4"),
		[rows, lines] = useState("2");
	const [cell, point] = useState([0, 0]);
	const a = w.images.find((x) => x.id === image);
	const target = `${image}:${person}`;
	const { cells, loaded, sourceId, registered } = drafts[target] ?? {
		cells: new Map<number, PresetSlot>(),
		loaded: false,
	};
	const index = cell[1] * (a?.cols ?? 1) + cell[0];

	const pending = [...cells.values()].filter((x) => x.name.trim());
	const layout =
		a && !loaded ? registeredSlots(w, a, person) : new Map(registered);
	for (const [key, slot] of cells) {
		if (slot.name.trim()) layout.set(key, slot);
		else layout.delete(key);
	}
	const current = cells.get(index) ?? layout.get(index);
	function stage(
		next: Map<number, PresetSlot>,
		source = sourceId,
		fromPreset = loaded,
		base = registered,
	) {
		setDrafts((old) => ({
			...old,
			[target]: {
				cells: next,
				loaded: fromPreset,
				sourceId: source,
				registered: base,
			},
		}));
		s.clearError();
	}
	function changeCell(patch: Partial<Pick<PresetSlot, "name" | "category">>) {
		if (!a) return;
		const slot = {
			column: cell[0],
			row: cell[1],
			name: "",
			category: "",
			...current,
			...patch,
		};
		stage(new Map(cells).set(index, slot));
	}
	function register(all: boolean) {
		if (!a) return;
		const slots = all ? pending : current ? [current] : [];
		return s.run(async () => {
			ensure(
				slots.length && slots.every((x) => x.name.trim()),
				"表情名を入力してください",
			);
			await s.write(
				registerLayout(w, { cols: a.cols, rows: a.rows, slots }, a.id, person),
			);
			const rest = new Map(cells);
			for (const slot of slots) rest.delete(slot.row * a.cols + slot.column);
			const base = new Map(registered);
			if (loaded)
				for (const slot of slots)
					base.set(slot.row * a.cols + slot.column, slot);
			stage(rest, sourceId, loaded, base);
		});
	}
	function entry(name: string) {
		return { workId: w.id, id: id(), name: name.trim() };
	}
	function reset() {
		select("");
		type("");
		change(undefined);
		rename("");
		tag("");
	}
	return (
		<>
			<h1>人物・顔グラ管理</h1>

			<section className="card">
				<h2>人物</h2>
				<CategoryManager s={s} group="人物" />

				<Filter label="人物" items={w.people} cats={categories(w, "人物")}>
					{(x) => (
						<button
							type="button"
							key={x.id}
							aria-pressed={key === x.id}
							onClick={() => {
								const p = w.people.find((v) => v.id === x.id);
								if (!p) return;
								choose(p.id);
								select(p.id);
								type(p.name);
								change(p.standard);
								rename(p.aliases.join("\n"));
								tag(p.category);
							}}
						>
							{x.name}
						</button>
					)}
				</Filter>
				<label>
					人物カテゴリ
					<select
						aria-label="人物カテゴリ"
						value={cat}
						onChange={(e) => tag(e.target.value)}
					>
						<option value="">未分類</option>
						<Options items={categories(w, "人物")} />
					</select>
				</label>
				<label>
					内部管理名
					<input value={name} onChange={(e) => type(e.target.value)} />
				</label>
				<label>
					標準表示名
					<input
						value={standard ?? name}
						onChange={(e) => change(e.target.value)}
					/>
				</label>
				<label>
					別名（1行に1つ）
					<textarea
						rows={2}
						value={aliases}
						onChange={(e) => rename(e.target.value)}
					/>
				</label>

				<button
					className="primary"
					type="button"
					onClick={() =>
						s.run(async () => {
							ensure(name.trim(), "内部管理名を入力してください");
							const p = {
								...entry(name),
								id: key || id(),
								standard: standard ?? name,
								aliases: aliases.split("\n").filter(Boolean),
								category: cat,
							};
							await s.write({
								...w,
								people: key
									? w.people.map((x) => (x.id === key ? p : x))
									: [...w.people, p],
							});
							if (!person && a && cells.size) {
								setDrafts((old) => ({
									...old,
									[`${image}:${p.id}`]: { cells, loaded, sourceId, registered },
								}));
							}
							choose(p.id);
							reset();
						})
					}
				>
					{key ? "人物を更新" : "人物を登録"}
				</button>
				{key && (
					<button type="button" onClick={reset}>
						新規入力へ
					</button>
				)}
			</section>
			<section className="card">
				<h2>表情（顔グラ）</h2>
				<CategoryManager s={s} group="表情" />

				<label>
					人物を選択
					<select value={person} onChange={(e) => choose(e.target.value)}>
						<Options items={w.people} />
					</select>
				</label>
				<FaceList key={person} person={person} s={s} />
				<h3>元画像</h3>
				<small>複数選択できます。すべて同じ列数・行数で登録します。</small>
				<input
					type="file"
					ref={fileInput}
					aria-label="画像ファイル"
					accept="image/*"
					multiple
					onChange={(e) => {
						lastUpload.current = "";
						upload(Array.from(e.target.files ?? []));
					}}
				/>
				<button
					aria-pressed={cols === "1" && rows === "1"}
					type="button"
					onClick={() => {
						columns("1");
						lines("1");
					}}
				>
					1 × 1
				</button>
				<button
					aria-pressed={cols === "4" && rows === "2"}
					type="button"
					onClick={() => {
						columns("4");
						lines("2");
					}}
				>
					4 × 2
				</button>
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
				<button
					type="button"
					disabled={!files.length}
					className="primary"
					onClick={() =>
						s.run(async () => {
							const items: ImageInfo[] = [];
							for (const file of files) {
								const img = new Image(),
									url = URL.createObjectURL(file);
								try {
									img.src = url;
									await img.decode();
								} catch {
									throw Error(
										`「${file.name}」を読み込めません。今回の画像は登録されていません。`,
									);
								} finally {
									URL.revokeObjectURL(url);
								}
								const item = {
									...entry(file.name),
									width: img.naturalWidth,
									height: img.naturalHeight,
									cols: Number(cols),
									rows: Number(rows),
								};
								region(item, 0, 0);
								items.push(item);
							}
							await s.write(
								{ ...w, images: [...w.images, ...items] },
								[],
								[],
								files,
							);
							lastUpload.current = items[0].id;
							if (files.length > 1) {
								upload([]);
								if (fileInput.current) fileInput.current.value = "";
							}
							show(items[0].id);
							point([0, 0]);
						})
					}
				>
					画像を登録
				</button>
				{files.length > 1 && (
					<small>{files.length}件をまとめて登録します。</small>
				)}
				<h3>画像のマス設定</h3>
				{a ? (
					<>
						<ImageSelector
							s={s}
							current={a}
							select={(id) => {
								show(id);
								point([0, 0]);
							}}
							removed={(id, next) => {
								if (lastUpload.current === id) {
									upload([]);
									if (fileInput.current) fileInput.current.value = "";
								}
								setDrafts((old) =>
									Object.fromEntries(
										Object.entries(old).filter(
											([key]) => !key.startsWith(`${id}:`),
										),
									),
								);
								show(next);
								point([0, 0]);
							}}
						/>
						<button
							type="button"
							className="grid"
							aria-label="画像のマスを選択"
							onClick={(e) => {
								const r = e.currentTarget.getBoundingClientRect();
								point([
									Math.max(
										0,
										Math.min(
											a.cols - 1,
											Math.floor(((e.clientX - r.left) / r.width) * a.cols),
										),
									),
									Math.max(
										0,
										Math.min(
											a.rows - 1,
											Math.floor(((e.clientY - r.top) / r.height) * a.rows),
										),
									),
								]);
							}}
						>
							<Picture a={a} />
							{[...layout].map(([n, x]) => (
								<b
									key={n}
									className="cell-label"
									style={{
										left: `${(100 * x.column) / a.cols}%`,
										top: `${(100 * (x.row + 1)) / a.rows}%`,
										width: `${100 / a.cols}%`,
									}}
								>
									{x.name}
								</b>
							))}
							<span
								style={{ backgroundSize: `${100 / a.cols}% ${100 / a.rows}%` }}
							/>
							<i
								style={{
									width: `${100 / a.cols}%`,
									height: `${100 / a.rows}%`,
									left: `${(100 * cell[0]) / a.cols}%`,
									top: `${(100 * cell[1]) / a.rows}%`,
								}}
							/>
						</button>
						<div className="row">
							{[a.cols, a.rows].map((n, i) => (
								<label key={i === 0 ? "col" : "row"}>
									{i ? "選択行" : "選択列"}
									<input
										type="number"
										min={1}
										max={n}
										value={cell[i] + 1}
										onChange={(e) => {
											const v = Number(e.target.value);
											if (Number.isInteger(v) && v >= 1 && v <= n)
												point(i ? [cell[0], v - 1] : [v - 1, cell[1]]);
										}}
									/>
								</label>
							))}
						</div>
					</>
				) : (
					<small>画像がありません</small>
				)}

				{a && (
					<>
						<div className="row">
							<label>
								表情カテゴリ
								<select
									aria-label="表情カテゴリ"
									value={current?.category ?? ""}
									onChange={(e) => changeCell({ category: e.target.value })}
								>
									<option value="">未分類</option>
									<Options items={categories(w, "表情")} />
								</select>
							</label>
							<label>
								表情名
								<input
									placeholder="表情名"
									value={current?.name ?? ""}
									onChange={(e) => changeCell({ name: e.target.value })}
								/>
							</label>
						</div>
						<small>
							{loaded
								? "読み込み済み。各マスを修正できます。空欄は登録しません。"
								: "画像のマスをタップして入力。別のマスに移っても入力は残ります。"}
						</small>
						<div className="row">
							<button
								className="primary"
								type="button"
								disabled={!person || !cells.get(index)?.name.trim()}
								onClick={() => register(false)}
							>
								表情を登録
							</button>
							{(pending.length > 1 ||
								(pending.length === 1 && !cells.get(index)?.name.trim())) && (
								<button
									type="button"
									className="primary"
									disabled={!person}
									onClick={() => register(true)}
								>
									{pending.length}件を一括登録
								</button>
							)}
						</div>
						{cells.size > 0 && (
							<small>未確定の入力は管理画面を離れると消えます。</small>
						)}
					</>
				)}
				{a && (
					<Presets
						key={target}
						s={s}
						source={w.presets.find((p) => p.id === sourceId)}
						onSaved={(key) => stage(cells, key)}
						layout={{
							cols: a.cols,
							rows: a.rows,
							slots: [...layout.values()]
								.sort((x, y) => x.row - y.row || x.column - y.column)
								.map((x) => ({ ...x, name: x.name.trim() })),
						}}
						load={(preset) => {
							if (!a || preset.cols !== a.cols || preset.rows !== a.rows)
								return false;
							if (
								cells.size &&
								!window.confirm(
									"入力中のマスをプリセットの内容に置き換えますか？ 登録済みの表情は変わりません。",
								)
							)
								return false;
							stage(
								new Map(
									preset.slots.map((x) => [
										x.row * a.cols + x.column,
										{ ...x },
									]),
								),
								preset.id,
								true,
								new Map(),
							);
							const first = preset.slots[0];
							point([first.column, first.row]);
							document
								.querySelector(".grid")
								?.scrollIntoView({ block: "center" });
							return true;
						}}
					/>
				)}
			</section>
		</>
	);
}
export function Picker({
	preview,
	s,
	close,
	save,
}: {
	s: Session;
	close: () => void;
	save: (b: Block) => void;
	preview: (block: Block) => ReactNode;
}) {
	const b = s.current,
		w = s.work;
	const [person, choose] = useState(b.dialogue?.person ?? w.people[0]?.id),
		[key, select] = useState(b.dialogue?.face);
	const f = w.faces.find((x) => x.id === key && x.person === person);
	const next = f ? assign(w, s.all, b, f) : undefined;
	useEffect(() => {
		document.body.style.overflow = "hidden";
		return () => {
			document.body.style.overflow = "";
		};
	}, []);
	return (
		<div className="shade">
			<button
				type="button"
				aria-label="閉じる"
				className="backdrop"
				onClick={close}
			/>
			<section className="sheet" aria-label="顔グラ選択">
				{preview(next ?? { ...b, dialogue: null })}
				{!w.faces.some((x) => x.person === person) && (
					<small>
						章一覧の「人物・顔グラ管理」で人物と表情を登録してください。
					</small>
				)}
				<Filter items={w.people} cats={categories(w, "人物")} label="人物">
					{(x) => (
						<button
							key={x.id}
							type="button"
							aria-pressed={person === x.id}
							onClick={() => {
								choose(x.id);
								select(w.faces.find((v) => v.person === x.id)?.id);
							}}
						>
							{x.name}
						</button>
					)}
				</Filter>
				<Filter
					items={w.faces.filter((x) => x.person === person)}
					cats={categories(w, "表情")}
					label="表情"
				>
					{(x) => (
						<button
							key={x.id}
							type="button"
							aria-label={x.name}
							aria-pressed={x.id === key}
							onClick={() => select(x.id)}
						>
							<Portrait s={s} face={x.id} />
							{x.name}
						</button>
					)}
				</Filter>
				<div className="row">
					<button type="button" onClick={close}>
						キャンセル
					</button>
					{b.dialogue && (
						<button
							className="danger"
							type="button"
							onClick={() => save({ ...b, dialogue: null })}
						>
							設定解除
						</button>
					)}
					<button
						className="primary"
						type="button"
						disabled={!next}
						onClick={() => next && save(next)}
					>
						完了
					</button>
				</div>
			</section>
		</div>
	);
}
