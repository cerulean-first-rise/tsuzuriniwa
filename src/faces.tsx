import { DragGrip } from "./chapter-grip";
import { PersonEditor, personDraft, type PersonDraft } from "./person-editor";
import { ImageImport } from "./image-import";
import {
	Batch,
	FaceFilter,
	useBatch,
	categories,
	type Category,
} from "./category-tools";
import { Sheet, type Draft } from "./sheet";
import {
	useLayoutEffect,
	type RefObject,
	useState,
	useRef,
	useEffect,
	type ReactNode,
} from "react";
import type { Session } from "./store";
import { decode } from "./image-loader";
import { ImageList, ImageManagement } from "./image-library";
import {
	id,
	moveVisible,
	moveFaces,
	assign,
	ensure,
	type Block,
	type ImageInfo,
	type Rect,
	type Entry,
	type Face,
	conflict,
	expressionKey,
	categoryLabel,
	categoryTree,
	categoryMovePlan,
	moveFaceCategories,
	categoryDepth,
	changeCategory,
	duplicateFaceCategory,
	categoryInUse,
	categorize,
} from "./domain";

// Share only in-flight work for the same immutable image in this session.
// No decoded images survive in the registry after success, failure or unmount.
type Request = { image: Promise<HTMLImageElement | undefined>; users: number };
const pending = new WeakMap<ImageInfo, Request>();
function acquire(a: ImageInfo) {
	let request = pending.get(a);
	if (!request) {
		const next: Request = {
			users: 0,
			image: decode(a, () => pending.get(a) === next).finally(() => {
				if (pending.get(a) === next) pending.delete(a);
			}),
		};
		pending.set(a, next);
		request = next;
	}
	request.users++;
	return request;
}

function Picture({ a, rect }: { a: ImageInfo; rect?: Rect }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [failed, fail] = useState(false);
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		let live = true;
		let request: Request | undefined;
		const observer = new IntersectionObserver(
			(events) => {
				if (!live || !events.some((x) => x.isIntersecting)) return;
				observer.disconnect();
				async function load(node: HTMLCanvasElement) {
					request = acquire(a);
					const img = await request.image;
					request = undefined;
					if (!live || !img) return;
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
			if (request && --request.users === 0 && pending.get(a) === request)
				pending.delete(a);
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
			<Picture key={f.id} a={a} rect={f.rect} />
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
type CategoryDraft = { original: Category; name: string; parent: string };
function useCategoryEditor() {
	const [draft, edit] = useState<CategoryDraft>();
	return { draft, edit };
}
type Management = ReturnType<typeof useCategoryEditor> & {
	pending?: (id: string) => boolean;
	s: Session;
	value: string;
	setValue: (name: string) => void;
};
function OrderedRows<T extends Entry>({
	s,
	label,
	items,
	locked,
	children,
}: {
	s: Session;
	label: "人物" | "表情" | "人物カテゴリ" | "表情カテゴリ";
	items: T[];
	locked: boolean;
	children: (x: T) => ReactNode;
}) {
	const work = s.work;
	function save(index: number, to: number) {
		if (locked || work !== s.work) return;
		void s.run(() => {
			const patch =
				label === "人物"
					? { people: moveVisible(work.people, items, index, to) }
					: label === "表情"
						? { faces: moveFaces(work, items, index, to) }
						: { categories: moveVisible(work.categories, items, index, to) };
			return s.write({ ...work, ...patch });
		});
	}
	return items.map((item, index) => (
		<div className="order-row" key={item.id}>
			<DragGrip
				items={items}
				label={label}
				locked={locked || s.busy}
				index={index}
				move={(to) => save(index, to)}
			/>
			{children(item)}
		</div>
	));
}
function Filter<T extends Entry & { category: string }>({
	bulkPerson,
	manage,
	items,
	cats,
	label,
	children,
}: {
	items: T[];
	manage?: Management;
	cats: ReturnType<typeof categories>;
	bulkPerson?: string;
	label: "人物" | "表情";
	children: (x: T) => ReactNode;
}) {
	const [query, search] = useState(""),
		[category, filter] = useState("*");
	const batch = useBatch<string>();
	const bulk = !!bulkPerson && !!manage && label === "表情";
	const childrenOf = new Set(
		cats.filter((c) => c.path.includes(category)).map((c) => c.id),
	);
	const results = items.filter(
		(x) =>
			x.name.includes(query) &&
			(category === "*" ||
				category === x.category ||
				childrenOf.has(x.category)),
	);
	return (
		<>
			{manage && (
				<CategoryManager
					{...manage}
					group={label}
					locked={!!query}
					removed={(id) => {
						if (category === id) filter("*");
						batch.set(undefined);
					}}
				/>
			)}
			<div className="row">
				<input
					placeholder={`${label}検索`}
					aria-label={`${label}検索`}
					value={query}
					onChange={(e) => {
						search(e.target.value);
						if (batch.selected) batch.set(new Set());
					}}
				/>
				{!manage && label === "表情" ? (
					<FaceFilter cats={cats} value={category} select={filter} />
				) : (
					<select
						aria-label={`${label}絞り込み`}
						value={category}
						onChange={(e) => {
							filter(e.target.value);
							if (batch.selected) batch.set(new Set());
						}}
					>
						<option value="*">全カテゴリ</option>
						<option value="">未分類</option>
						<Options items={cats} />
					</select>
				)}
			</div>
			{bulk && (
				<Batch
					save
					cats={cats}
					ids={results.map((x) => x.id)}
					batch={batch}
					apply={(ids, category) => {
						const s = manage.s;
						void s.run(async () => {
							await s.write(categorize(s.work, bulkPerson, ids, category));
							batch.set(undefined);
						});
					}}
				/>
			)}
			<div
				className={
					!manage ? "strip" : label === "人物" ? "person-list" : "face-list"
				}
			>
				{bulk && batch.selected ? (
					results.map((x) => (
						<button
							type="button"
							className="bulk-choice"
							key={x.id}
							aria-pressed={batch.selected?.has(x.id)}
							onClick={() => batch.toggle(x.id)}
						>
							<Portrait s={manage.s} face={x.id} />
							<span>
								{x.name}
								<small>{categoryLabel(manage.s.work, x.category)}</small>
							</span>
						</button>
					))
				) : results.length ? (
					manage ? (
						<OrderedRows
							s={manage.s}
							items={results}
							label={label}
							locked={!!query}
						>
							{children}
						</OrderedRows>
					) : (
						results.map(children)
					)
				) : (
					<small>{items.length ? "該当なし" : `${label}がありません`}</small>
				)}
			</div>
		</>
	);
}
function CategoryManager({
	locked,
	s,
	group,
	value,
	setValue,
	draft,
	edit,
	pending,
	removed,
}: Management & {
	group: "人物" | "表情";
	locked: boolean;
	removed: (id: string) => void;
}) {
	const w = s.work;
	const name = value.trim();
	const [parent, select] = useState("");
	const [folded, fold] = useState(new Set<string>());
	const tree = categoryTree(w.categories.filter((c) => c.type === group));
	const roots = tree.get("") ?? [];
	const paths = categories(w, group);
	const parents = paths.filter((c) => c.path.length < categoryDepth);
	const branch = parents.find((c) => c.id === parent);
	function reveal(path: string[]) {
		fold((prev) => new Set([...prev].filter((id) => !path.includes(id))));
	}
	const children = tree.get(parent) ?? [];
	const selection = useBatch<string>();
	const selected = selection.selected;
	const [destination, choose] = useState<string>();
	const plan = selected ? categoryMovePlan(w, selected) : undefined;
	function closeMove() {
		s.clearError();
		selection.set(undefined);
		choose(undefined);
	}
	function saveMove() {
		if (!selected || destination === undefined) return;
		void s.run(async () => {
			ensure(s.work === w, "カテゴリを選び直してください");
			await s.write(moveFaceCategories(w, selected, destination));
			if (branch?.path.some((key) => selected.has(key))) select("");
			reveal(parents.find((c) => c.id === destination)?.path ?? []);
			closeMove();
		});
	}
	function row(item: Category) {
		const label = categoryLabel(w, item.id);
		if (selected)
			return (
				<label className="move-choice">
					<input
						type="checkbox"
						aria-label={`${label}を選択`}
						checked={selected.has(item.id)}
						onChange={() => {
							s.clearError();
							choose(undefined);
							selection.toggle(item.id);
						}}
					/>
					<span>{item.name}</span>
				</label>
			);
		if (!draft || draft.original.id !== item.id)
			return (
				<button
					className="category-entry"
					type="button"
					disabled={!!draft}
					aria-label={`${group}カテゴリ「${label}」を編集`}
					onClick={() => {
						s.clearError();
						edit({
							original: item,
							name: item.name,
							parent: item.parent ?? "",
						});
					}}
				>
					<span>{item.name}</span>
					<span aria-hidden="true">編集</span>
				</button>
			);
		const targets = categoryMovePlan(w, new Set([item.id])).targets;
		const reason =
			categoryInUse(w, item.id) ||
			(pending?.(item.id) ? "未保存の表情が使用中です" : "");
		function update(next?: CategoryDraft) {
			if (
				!next &&
				!window.confirm(
					`「${label}」を削除しますか？ この操作は元に戻せません。`,
				)
			)
				return;
			void s.run(async () => {
				ensure(next || !pending?.(item.id), "未保存の表情が使用中です");
				const result = changeCategory(w, item, next);
				await s.write(result);
				if (!next || next.parent !== (item.parent ?? "")) {
					if (branch?.path.includes(item.id)) select("");
					reveal(parents.find((c) => c.id === next?.parent)?.path ?? []);
				}
				if (!next) removed(item.id);
				edit(undefined);
			});
		}
		return (
			<div className="category-edit">
				<label>
					カテゴリ名
					<input
						aria-label="変更後のカテゴリ名"
						value={draft.name}
						onChange={(e) => {
							s.clearError();
							edit({ ...draft, name: e.target.value });
						}}
					/>
				</label>
				{group === "表情" && (
					<label>
						所属
						<select
							aria-label="カテゴリの所属"
							disabled={!targets.size && !item.parent}
							value={draft.parent}
							onChange={(e) => {
								s.clearError();
								edit({ ...draft, parent: e.target.value });
							}}
						>
							<option value="">最上位（親カテゴリ）</option>
							{parents
								.filter((x) => targets.has(x.id))
								.map((x) => (
									<option value={x.id} key={x.id}>
										{x.name}の子
									</option>
								))}
						</select>
						{tree.has(item.id) && (
							<small>
								{!targets.size && !item.parent
									? "配下を含めて3階層以内に収まる移動先がありません。"
									: "配下のカテゴリも一緒に移動します。"}
							</small>
						)}
					</label>
				)}
				<button
					type="button"
					className="primary wide"
					disabled={
						!draft.name.trim() ||
						(draft.name.trim() === item.name &&
							draft.parent === (item.parent ?? ""))
					}
					onClick={() => update(draft)}
				>
					カテゴリを保存
				</button>
				<button
					type="button"
					onClick={() => {
						s.clearError();
						edit(undefined);
					}}
				>
					キャンセル
				</button>
				{group === "表情" && tree.has(item.id) && (
					<button
						type="button"
						className="primary"
						disabled={
							draft.name !== item.name || draft.parent !== (item.parent ?? "")
						}
						onClick={() =>
							s.run(async () => {
								await s.write(duplicateFaceCategory(w, item.id));
								edit(undefined);
							})
						}
					>
						複製
					</button>
				)}
				{reason ? (
					<small>{reason}。削除できません。</small>
				) : (
					<button className="danger" type="button" onClick={() => update()}>
						カテゴリを削除
					</button>
				)}
			</div>
		);
	}
	function branches(items: Category[]): ReactNode {
		function renderBranch(item: Category): ReactNode {
			const nested = tree.get(item.id);
			if (!nested) return row(item);
			const open = !folded.has(item.id);
			return (
				<>
					<div className="category-branch">
						<button
							type="button"
							className="branch-fold"
							aria-expanded={open}
							aria-label={`${categoryLabel(w, item.id)}を${open ? "折りたたむ" : "展開する"}`}
							disabled={!!draft}
							onClick={() => {
								const next = new Set(folded);
								if (open) next.add(item.id);
								else next.delete(item.id);
								fold(next);
							}}
						>
							{open ? "▾" : "▸"}
						</button>
						{row(item)}
					</div>
					{open && (
						<fieldset
							className="category-children"
							aria-label={`${categoryLabel(w, item.id)}の子カテゴリ`}
						>
							{branches(nested)}
						</fieldset>
					)}
				</>
			);
		}
		if (selected)
			return items.map((item) => (
				<div key={item.id} className="move-node">
					{renderBranch(item)}
				</div>
			));
		return (
			<OrderedRows
				s={s}
				label={`${group}カテゴリ`}
				items={items}
				locked={locked || !!draft}
			>
				{renderBranch}
			</OrderedRows>
		);
	}
	return (
		<details className="category-manager">
			<summary>{group}カテゴリの管理</summary>
			{selected && plan ? (
				<>
					<div className="row">
						<strong>一括移動</strong>
						<button type="button" onClick={closeMove}>
							キャンセル
						</button>
					</div>
					<small>選んだカテゴリとその配下をまとめて移動します。</small>
					{branches(roots)}
					<label>
						移動先
						<select
							aria-label="移動先"
							disabled={!selected.size}
							value={destination ?? "*"}
							onChange={(e) => {
								s.clearError();
								choose(e.target.value);
							}}
						>
							<option value="*" disabled>
								移動先を選択
							</option>
							<option value="">最上位（親カテゴリ）</option>
							{parents
								.filter((x) => plan.targets.has(x.id))
								.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
									</option>
								))}
						</select>
					</label>
					<button
						type="button"
						className="wide primary"
						disabled={!selected.size || destination === undefined}
						onClick={saveMove}
					>
						配下を含む{plan.covered.size}件を移動
					</button>
				</>
			) : (
				<>
					{group === "表情" && (
						<select
							aria-label="親カテゴリ"
							value={parent}
							onChange={(e) => select(e.target.value)}
						>
							<option value="">親カテゴリを管理</option>
							{parents.map((x) => (
								<option key={x.id} value={x.id}>
									{x.name}
								</option>
							))}
						</select>
					)}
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
							disabled={!name || !!draft}
							onClick={() =>
								s.run(async () => {
									ensure(
										!(parent ? children : roots).some(
											(x) => x.name.trim() === name,
										),
										"未登録のカテゴリ名を入力してください",
									);
									await s.write({
										...w,
										categories: [
											...w.categories,
											{
												workId: w.id,
												id: id(),
												name,
												type: group,
												...(parent ? { parent } : {}),
											},
										],
									});
									if (branch) reveal(branch.path);
									setValue("");
								})
							}
						>
							{branch?.parent
								? "孫カテゴリ追加"
								: parent
									? "子カテゴリ追加"
									: "カテゴリ追加"}
						</button>
					</div>
					{group === "表情" && roots.length > 0 && (
						<button
							type="button"
							className="wide"
							disabled={!!draft}
							onClick={() => selection.set(new Set())}
						>
							一括移動
						</button>
					)}
					{branches(roots)}
				</>
			)}
		</details>
	);
}

type FaceDraft = Pick<Face, "id" | "name" | "category"> & { original: Face };
function FaceEditor({
	draft,
	update,
	s,
	face,
	close,
}: {
	s: Session;
	face: Face;
	draft: FaceDraft;
	update: (draft: FaceDraft) => void;
	close: () => void;
}) {
	const { name, category } = draft;
	const panel = useRef<HTMLElement>(null);
	useEffect(() => {
		panel.current?.scrollIntoView({ block: "center" });
	}, []);
	const w = s.work;
	const trimmed = name.trim();
	const error =
		draft.original.name !== face.name ||
		draft.original.category !== face.category
			? "別画面で変更された表情です。入力を控えて編集し直してください。"
			: !trimmed
				? "表情名を入力してください"
				: w.faces.some(
							(x) =>
								x.person === face.person &&
								x.id !== face.id &&
								expressionKey(x.person, x.category, x.name) ===
									expressionKey(face.person, category, trimmed),
						)
					? conflict(w, draft)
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
						update({ ...draft, name: e.target.value });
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
						update({ ...draft, category: e.target.value });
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

type Edits = Record<string, FaceDraft | undefined>;
function FaceList({
	manage,
	active,
	s,
	person,
	edits,
	update,
}: {
	s: Session;
	person: string;
	active: boolean;
	edits: Edits;
	manage: Management;
	update: (value?: FaceDraft) => void;
}) {
	const w = s.work;
	const editing = edits[person];
	const setEditing = update;
	const faces = active ? w.faces.filter((x) => x.person === person) : [];
	const face = faces.find((x) => x.id === editing?.id);
	return (
		<>
			<Filter
				key={person}
				bulkPerson={editing ? undefined : person}
				manage={manage}
				label="表情"
				items={faces}
				cats={categories(w, "表情")}
			>
				{(f) => (
					<button
						type="button"
						key={f.id}
						aria-label={`${f.name}を編集`}
						aria-description={categoryLabel(w, f.category)}
						aria-pressed={editing?.id === f.id}
						onClick={() => {
							s.clearError();
							if (
								editing?.id !== f.id &&
								(!face ||
									!editing ||
									(face.name === editing.name &&
										face.category === editing.category) ||
									window.confirm("編集中の表情の変更を破棄しますか？"))
							)
								setEditing({
									original: f,
									id: f.id,
									name: f.name,
									category: f.category,
								});
						}}
					>
						<Portrait s={s} face={f.id} />
						<span>
							<span>{f.name}</span>
							<small>{categoryLabel(w, f.category)}</small>
						</span>
					</button>
				)}
			</Filter>
			{face && editing && (
				<FaceEditor
					draft={editing}
					update={setEditing}
					key={face.id}
					s={s}
					face={face}
					close={() => setEditing()}
				/>
			)}
		</>
	);
}

export type LibraryScreen =
	"人物" | "表情" | "元画像" | "管理メニュー" | "画像を追加" | "表情設定";
export function Library({
	screen,
	navigate,
	dirty,
	reportSheet,
	remember,
	s,
	form,
	edit,
	cancel,
	close,
}: {
	s: Session;
	form?: PersonDraft;
	screen: LibraryScreen;
	navigate: (screen: LibraryScreen) => void;
	dirty: RefObject<boolean>;
	reportSheet: (dirty: boolean) => void;
	remember: () => void;
	edit: (draft: PersonDraft) => void;
	cancel: () => void;
	close: () => void;
}) {
	const w = s.work;
	const cats = categories(w, "人物");
	const categoryNames = new Map(cats.map((c) => [c.id, c.name]));
	function open(draft: PersonDraft) {
		remember();
		edit(draft);
		window.scrollTo(0, 0);
	}
	const [presetNames, setPresetNames] = useState<Record<string, string>>({});
	const [person, choose] = useState(w.people[0]?.id ?? ""),
		[image, show] = useState("");
	const [drafts, setDrafts] = useState<Record<string, Draft>>({});
	const [query, search] = useState("");
	const [pendingFiles, setPendingFiles] = useState(false);

	const [positions, setPositions] = useState<Record<string, number>>({});
	const [edits, setEdits] = useState<Edits>({});
	const peopleEditor = useCategoryEditor(),
		faceEditor = useCategoryEditor();
	const [personCategory, setPersonCategory] = useState(""),
		[faceCategory, setFaceCategory] = useState("");
	useLayoutEffect(() => {
		dirty.current =
			pendingFiles ||
			Object.values(drafts).some((d) => d.cells.size > 0) ||
			Object.entries(presetNames).some(
				([key, name]) =>
					name &&
					name !== w.presets.find((p) => p.id === drafts[key]?.sourceId)?.name,
			) ||
			Object.values(edits).some((d) => {
				const f = d && w.faces.find((f) => f.id === d.id);
				return d && f && (f.name !== d.name || f.category !== d.category);
			}) ||
			!!peopleEditor.draft ||
			!!faceEditor.draft ||
			!!personCategory ||
			!!faceCategory;
	});
	useEffect(() => {
		function leave(event: BeforeUnloadEvent) {
			if (dirty.current) {
				event.preventDefault();
				event.returnValue = true;
			}
		}
		window.addEventListener("beforeunload", leave);
		return () => window.removeEventListener("beforeunload", leave);
	}, [dirty]);
	function openImage(id: string) {
		show(id);
		navigate("表情設定");
	}
	const selectPerson = (
		<label>
			人物を選択
			<select
				value={person}
				onChange={(e) => choose(e.target.value)}
				disabled={!w.people.length}
			>
				{!w.people.length && <option value="">人物がありません</option>}
				<Options items={w.people} />
			</select>
		</label>
	);

	const a = w.images.find((x) => x.id === image);
	const target = `${image}:${person}`;
	const unsaved = !!drafts[target]?.cells.size;
	useLayoutEffect(() => {
		reportSheet(unsaved);
	}, [reportSheet, unsaved]);

	return (
		<div>
			{screen === "管理メニュー" && (
				<>
					<h1>人物・顔グラ管理</h1>
					<div className="library-menu">
						{(["人物", "元画像", "表情"] as const).map((label) => (
							<button
								type="button"
								className="choice person-row"
								key={label}
								onClick={() => navigate(label)}
							>
								<strong>{label}</strong>
								<span aria-hidden="true" className="book-arrow" />
							</button>
						))}
					</div>
				</>
			)}
			{form && (
				<PersonEditor
					s={s}
					categories={cats}
					draft={form}
					change={edit}
					cancel={cancel}
					saved={(p) => {
						if (!form.original) {
							if (!person) {
								// Before the first person exists, every image's draft has an empty person key.
								function attach<T>(old: Record<string, T>) {
									return Object.fromEntries(
										Object.entries(old).map(([key, value]) => [
											key.endsWith(":") ? `${key}${p.id}` : key,
											value,
										]),
									);
								}
								setDrafts(attach);
								setPresetNames(attach);
								setPositions(attach);
							}
							choose(p.id);
						}
						close();
					}}
				/>
			)}
			<section hidden={!!form || screen !== "人物"} className="card">
				<div className="person-heading">
					<h2>人物</h2>
					<button
						type="button"
						className="primary"
						onClick={() => open(personDraft())}
					>
						＋ 人物を追加
					</button>
				</div>

				<Filter
					manage={{
						...peopleEditor,
						s,
						value: personCategory,
						setValue: setPersonCategory,
					}}
					label="人物"
					items={screen === "人物" ? w.people : []}
					cats={cats}
				>
					{(x) => (
						<button
							type="button"
							key={x.id}
							className="choice person-row"
							aria-label={x.name}
							aria-describedby={`person-${x.id}`}
							onClick={() => open(personDraft(x))}
						>
							<span>
								<strong>{x.name}</strong>
								<small id={`person-${x.id}`}>
									{x.standard !== x.name && (
										<>表示名：{x.standard || "なし"}　</>
									)}
									{categoryNames.get(x.category) ?? "未分類"}
								</small>
							</span>
							<span className="book-arrow" aria-hidden="true" />
						</button>
					)}
				</Filter>
			</section>
			<section hidden={screen !== "表情"} className="card">
				<h2>表情</h2>
				{screen === "表情" && selectPerson}

				<FaceList
					manage={{
						...faceEditor,
						pending: (key) =>
							Object.values(edits).some((x) => x?.category === key) ||
							Object.values(drafts).some((d) =>
								Array.from(d.cells.values()).some((x) => x.category === key),
							),
						s,
						value: faceCategory,
						setValue: setFaceCategory,
					}}
					active={screen === "表情"}
					s={s}
					person={person}
					edits={edits}
					update={(d) => setEdits((old) => ({ ...old, [person]: d }))}
				/>
			</section>
			{screen === "元画像" && (
				<section className="card">
					<div className="person-heading">
						<h2>元画像</h2>
						<button
							type="button"
							className="primary"
							onClick={() => {
								navigate("画像を追加");
							}}
						>
							＋ 画像を追加
						</button>
					</div>
					<ImageList
						work={w}
						query={query}
						search={search}
						current={image}
						open={openImage}
					/>
				</section>
			)}
			<div hidden={screen !== "画像を追加"} className="card">
				<ImageImport
					active={screen === "画像を追加"}
					s={s}
					pendingChanged={setPendingFiles}
					onList={() => {
						search("");
						navigate("元画像");
					}}
				/>
			</div>
			{screen === "表情設定" && a && (
				<section className="card sheet-editor" key={a.id}>
					<h2>表情設定</h2>
					<strong>
						{a.name}（{a.cols}列 × {a.rows}行）
					</strong>
					{selectPerson}
					<Sheet
						key={target}
						s={s}
						a={a}
						person={person}
						draft={drafts[target]}
						setDraft={(value) =>
							setDrafts((old) => ({ ...old, [target]: value }))
						}
						index={positions[target] ?? 0}
						point={(n) => setPositions((old) => ({ ...old, [target]: n }))}
						presetName={presetNames[target]}
						setName={(value) =>
							setPresetNames((old) => ({ ...old, [target]: value }))
						}
					/>
					<ImageManagement
						s={s}
						current={a}
						removed={() => {
							function exclude<T>(data: Record<string, T>) {
								return Object.fromEntries(
									Object.entries(data).filter(
										([key]) => !key.startsWith(`${image}:`),
									),
								);
							}
							setDrafts(exclude);
							setPresetNames(exclude);
							setPositions(exclude);
							setEdits((old) =>
								Object.fromEntries(
									Object.entries(old).filter(([, d]) =>
										s.work.faces.some((f) => f.id === d?.id),
									),
								),
							);
							show("");
							navigate("元画像");
						}}
					/>
				</section>
			)}
		</div>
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
							aria-description={categoryLabel(w, x.category)}
							aria-pressed={x.id === key}
							onClick={() => select(x.id)}
						>
							<Portrait s={s} face={x.id} />
							{x.name}
							<small>{categoryLabel(w, x.category)}</small>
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
