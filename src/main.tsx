import { standalone } from "./local-files";
import { type PersonDraft, personChanged } from "./person-editor";
import { OutputPanel } from "./output-panel";
import { Settings, useReadingFont, readingStyle } from "./reading";
import type { CSSProperties } from "react";
import { Review, CheckStatus, type Target } from "./review";
import { checkers, lookup } from "./checks";
import { ChapterGrip } from "./chapter-grip";
import { Removal, ChapterMenu } from "./management";
import type { Capacity } from "./capacity";
import { CopyDialog } from "./copy-dialog";
import { Meter, useCapacity } from "./capacity-view";
import { BackupPanel } from "./backup-panel";
import {
	useEffect,
	useReducer,
	useState,
	useRef,
	useLayoutEffect,
} from "react";
import { createRoot } from "react-dom/client";
import { Axes } from "./axes";
import { create, id, ensure, type Work } from "./domain";
import { addWork, list, openWork, rows, type Session } from "./store";
import { Editor, Reader, jump } from "./pages";
import { Library, type LibraryScreen } from "./faces";

function App() {
	const [, render] = useReducer((n) => n + 1, 0);
	const [s, set] = useState<Session>();
	const fontState = useReadingFont(s?.work);
	const [deletion, ask] = useState<{
		work: Work;
		count: number;
		capacity: Capacity;
	}>();
	const [shelfRevision, refresh] = useReducer((n) => n + 1, 0);
	const [source, copy] = useState<Work>();
	const [created, highlight] = useState<string>();
	const [items, itemsSet] = useState<Work[]>();
	const cache = useCapacity(s ? undefined : items);
	const [title, type] = useState("");
	const [error, fail] = useState("");
	const [loading, wait] = useState(false);
	const [target, inspect] = useState<Target>();
	const [statuses, toggle] = useState(false);
	const returning =
		target && s?.work.chapters.some((c) => c.id === target.chapter);
	const [page, go] = useState("章一覧");
	const [locked, lock] = useState(false);
	const [screen, setScreen] = useState<LibraryScreen>("管理メニュー");
	const libraryDirty = useRef(false);
	const [sheetDirty, reportSheet] = useState(false);
	const scroll = useRef<Partial<Record<LibraryScreen, number>>>({});
	function navigate(next: LibraryScreen) {
		scroll.current[screen] = window.scrollY;
		s?.clearError();
		setScreen(next);
	}
	useLayoutEffect(() => {
		if (page === "素材")
			window.scrollTo(
				0,
				screen === "表情設定" || screen === "画像を追加"
					? 0
					: (scroll.current[screen] ?? 0),
			);
		else scroll.current = {};
	}, [screen, page]);
	const parent =
		screen === "画像を追加" || screen === "表情設定"
			? "元画像"
			: "管理メニュー";
	const [personForm, editPerson] = useState<PersonDraft>();
	const personDirty = personForm && personChanged(personForm);
	function closePerson() {
		editPerson(undefined);
		s?.clearError();
		window.scrollTo(0, scroll.current.人物 ?? 0);
	}
	function cancelPerson() {
		if (
			!personDirty ||
			window.confirm("人物の未保存の変更を破棄して一覧に戻りますか？")
		)
			closePerson();
	}
	const [editing, edit] = useState(false);
	async function request(action: () => Promise<void>) {
		wait(true);
		fail("");
		try {
			await action();
		} catch (e) {
			fail(e instanceof Error ? e.message : "データベースを開けません");
		} finally {
			wait(false);
		}
	}
	function home() {
		return request(async () => {
			highlight(undefined);
			itemsSet(await list());
			set(undefined);
			inspect(undefined);
			toggle(false);
			go("章一覧");
			edit(false);
			window.scrollTo(0, 0);
		});
	}
	useEffect(() => {
		list()
			.then(itemsSet)
			.catch((e) => fail(String(e)));
	}, []);
	useEffect(() => {
		if (!s) return;
		const save = () => s.autosave();
		const visibility = () => {
			if (document.hidden) save();
		};
		const warn = (event: BeforeUnloadEvent) => {
			if (!s.draft && !s.manuscript) return;
			event.preventDefault();
			event.returnValue = true;
		};
		document.addEventListener("visibilitychange", visibility);
		window.addEventListener("pagehide", save);
		window.addEventListener("beforeunload", warn);
		return () => {
			document.removeEventListener("visibilitychange", visibility);
			window.removeEventListener("pagehide", save);
			window.removeEventListener("beforeunload", warn);
		};
	}, [s]);
	async function enter(key: string, resume = false) {
		const session = await openWork(key, render);
		if (resume) {
			const chapter =
				session.work.chapters.find((c) => c.id === session.chapter) ??
				session.work.chapters[0];
			const target =
				session.all.find((b) => b.id === session.work.position?.block) ??
				session.current;
			await session.select(target?.chapter ?? chapter.id, target?.id);
			go("編集");
			edit(!!target);
			jump(target?.id);
		}
		set(session);
		if (!resume) window.scrollTo(0, 0);
	}
	return (
		<main
			data-reading={
				(s && ["作品設定", "作品出力", "編集", "読者"].includes(page)) ||
				undefined
			}
			style={readingStyle(s?.work.reading, fontState) as CSSProperties}
		>
			{s &&
				(fontState === "failed" || fontState === "timeout") &&
				page !== "章一覧" &&
				page !== "素材" && (
					<small role="alert">
						{fontState === "timeout"
							? "本文フォントの読み込みが時間切れになりました。"
							: "本文フォントを読み込めません。"}
						代替表示のため折り返しが変わることがあります。保存後に再読み込みすると再試行できます。
					</small>
				)}
			{error && (
				<aside role="alert">
					読み込み・保存失敗　{error}
					<button
						className="primary"
						type="button"
						onClick={() => {
							fail("");
							if (!items) void home();
						}}
					>
						再試行
					</button>
				</aside>
			)}
			{!s ? (
				<>
					<header className="brand">
						<i>綴</i>綴り庭<small>ノベル制作室</small>
					</header>
					<div className="hero">
						<small>{standalone ? "ローカル版" : "MY LIBRARY"}</small>
						<h1>作品棚</h1>
						<span>{items?.length ?? 0} 作品</span>
					</div>
					<section className="privacy-notice" aria-label="データの保存について">
						<strong>あなたの創作は、あなただけのもの。</strong>
						<p>
							作成したデータは運営者に送信されず、お使いの端末に保存されます。大切なデータは、こまめにバックアップしましょう。
						</p>
						<a
							href="https://cerulean-first-rise.github.io/privacy/"
							target="_blank"
							rel="noopener noreferrer"
						>
							データの保存について詳しく知る <span aria-hidden="true">↗</span>
						</a>
					</section>
					{!standalone && (
						<div className="feedback-link">
							<a
								href="https://docs.google.com/forms/d/e/1FAIpQLSepanCoNitjNaMBDu56_hMZrhSgz9aLWMiPzvffem5buDIIKw/viewform?usp=header"
								target="_blank"
								rel="noopener noreferrer"
							>
								ご意見・ご要望（目安箱） <span aria-hidden="true">↗</span>
							</a>
						</div>
					)}
					{deletion && (
						<Removal
							{...deletion}
							close={(removed) => {
								if (removed) {
									itemsSet((prev) =>
										prev?.filter((w) => w.id !== deletion.work.id),
									);
									refresh();
								}
								ask(undefined);
							}}
						/>
					)}
					{source && (
						<CopyDialog
							source={source}
							close={(result) => {
								copy(undefined);
								if (result) {
									itemsSet((prev) => [result, ...(prev ?? [])]);
									highlight(result.id);
									refresh();
									requestAnimationFrame(() =>
										document
											.getElementById(`work-${result.id}`)
											?.scrollIntoView({ block: "center" }),
									);
								}
							}}
						/>
					)}
					{items && (
						<fieldset disabled={loading}>
							<form
								className="card"
								onSubmit={(e) => {
									e.preventDefault();
									void request(async () => {
										const w = create(title);
										await addWork(w);
										type("");
										itemsSet([w, ...items]);
										await enter(w.id);
										go("編集");
									});
								}}
							>
								<label>
									新しい作品
									<input
										value={title}
										placeholder="作品タイトル"
										onChange={(e) => type(e.target.value)}
									/>
								</label>
								<button className="primary wide" type="submit">
									＋ 作品を作成
								</button>
							</form>
							{!!items.length && <Meter items={items} cache={cache} />}
							<BackupPanel
								key={shelfRevision}
								items={items}
								wait={wait}
								add={(added) => itemsSet([...added, ...items])}
							/>
							{items.map((w) => (
								<article className="card book" key={w.id} id={`work-${w.id}`}>
									{created === w.id && (
										<strong role="status">コピーを作成しました</strong>
									)}
									<button
										type="button"
										className="link"
										onClick={() => request(() => enter(w.id))}
									>
										<b>{w.title}</b>
										<span aria-hidden="true" className="book-arrow" />
									</button>
									<small className="book-meta">
										<span>全{w.chapters.length}章</span>
										<time dateTime={new Date(w.updated).toISOString()}>
											最終更新{" "}
											{new Date(w.updated).toLocaleString("ja-JP", {
												year: "numeric",
												month: "numeric",
												day: "numeric",
												hour: "2-digit",
												minute: "2-digit",
											})}
										</time>
									</small>
									<Meter items={items} cache={cache} work={w} />
									<button
										type="button"
										className="primary wide"
										onClick={() => request(() => enter(w.id, true))}
									>
										続きから編集
									</button>
									<button
										type="button"
										className="wide"
										onClick={() => {
											highlight(undefined);
											copy(w);
										}}
									>
										作品をコピー
									</button>
									<button
										type="button"
										className="danger wide"
										disabled={!cache?.has(w.id)}
										onClick={() =>
											request(async () => {
												const capacity = cache?.get(w.id);
												ensure(capacity);
												const count = await rows
													.where("workId")
													.equals(w.id)
													.count();
												ask({ work: w, count, capacity });
											})
										}
									>
										作品を削除
									</button>
								</article>
							))}
							{!items.length && (
								<p className="empty">
									まだ作品がありません。
									<br />
									タイトルをつけて、最初の章を始めましょう。
								</p>
							)}
							<small>
								{standalone
									? "作品はビューアの保存領域に保存されます。HTMLファイルには書き込まれません。"
									: "検証版 · このブラウザ内に保存します。"}
								<br />
								大切な作品は定期的にZIPで保存してください。
							</small>
						</fieldset>
					)}
				</>
			) : (
				<>
					{page !== "読者" && (
						<nav>
							<button
								disabled={s.busy || loading || locked}
								type="button"
								onClick={
									personForm
										? cancelPerson
										: page === "素材" && screen !== "管理メニュー"
											? () => navigate(parent)
											: page === "素材"
												? () => {
														if (
															!libraryDirty.current ||
															window.confirm(
																"管理画面の未確定入力を破棄して章一覧へ戻りますか？",
															)
														)
															s.run(() => {
																go("章一覧");
																window.scrollTo(0, 0);
															});
													}
												: () =>
														s.run(() => {
															if (page === "章一覧") return home();
															if (page === "編集" && returning) go("チェック");
															else {
																inspect(undefined);
																go("章一覧");
															}
															window.scrollTo(0, 0);
														})
								}
							>
								‹{" "}
								{personForm
									? "人物一覧"
									: page === "素材" && screen !== "管理メニュー"
										? parent
										: page === "章一覧"
											? "作品棚"
											: page === "編集" && returning
												? target.checker.label
												: "章一覧"}
							</button>
							<b>
								{page === "編集"
									? s.work.chapters.find((c) => c.id === s.chapter)?.name
									: s.work.title}
							</b>
							<small
								className={s.status === "保存失敗" ? "danger" : undefined}
								role="status"
							>
								{((page === "作品設定" && locked) ||
									personDirty ||
									(page === "素材" && screen === "表情設定" && sheetDirty)) &&
								s.status === "保存済み"
									? "未保存"
									: s.status}
							</small>
						</nav>
					)}
					{s.error && (
						<aside
							role="alert"
							className={page === "章一覧" ? "chapter-alert" : undefined}
						>
							{s.status}　{s.error}
							<button
								className="primary"
								type="button"
								onClick={s.retry ?? (() => s.run(() => {}))}
							>
								再試行
							</button>
							<button type="button" onClick={() => s.clearError()}>
								閉じる
							</button>
						</aside>
					)}
					<fieldset
						disabled={s.busy || loading}
						// A failed command captures its form values. Never replay it after
						// the user edits a field, switches targets or cancels the form.
						onChangeCapture={() => s.clearError()}
						onClickCapture={(event) => {
							if (
								!s.draft &&
								event.target instanceof Element &&
								event.target.closest("button")
							)
								s.clearError();
						}}
					>
						{page === "章一覧" ? (
							<Chapters
								statuses={statuses}
								toggle={toggle}
								check={(t) => {
									inspect(t);
									go("チェック");
									window.scrollTo(0, 0);
								}}
								s={s}
								go={(p) => {
									edit(false);
									go(p);
									window.scrollTo(0, 0);
								}}
							/>
						) : page === "表情分類管理" ? (
							<Axes s={s} />
						) : page === "作品設定" ? (
							<Settings lock={lock} s={s} loading={fontState === "loading"} />
						) : page === "作品出力" ? (
							<OutputPanel
								s={s}
								lock={lock}
								settings={() => {
									go("作品設定");
									window.scrollTo(0, 0);
								}}
							/>
						) : page === "チェック" && target ? (
							<Review
								s={s}
								target={target}
								edit={(key) =>
									s.run(async () => {
										await s.select(target.chapter, key);
										edit(true);
										go("編集");
										jump(key);
									})
								}
							/>
						) : page === "素材" ? (
							<Library
								s={s}
								form={personForm}
								screen={screen}
								navigate={navigate}
								dirty={libraryDirty}
								reportSheet={reportSheet}
								remember={() => {
									scroll.current.人物 = window.scrollY;
								}}
								edit={editPerson}
								cancel={cancelPerson}
								close={closePerson}
							/>
						) : page === "編集" ? (
							<Editor
								lock={lock}
								s={s}
								editing={editing}
								edit={edit}
								read={() => go("読者")}
							/>
						) : (
							<Reader
								s={s}
								back={() => {
									go("編集");
									jump(s.current?.id);
								}}
							/>
						)}
					</fieldset>
				</>
			)}
		</main>
	);
}
function Chapters({
	s,
	go,
	check,
	statuses,
	toggle,
}: {
	check: (t: Target) => void;
	statuses: boolean;
	toggle: (v: boolean) => void;
	s: Session;
	go: (p: string) => void;
}) {
	const [key, choose] = useState(""),
		[name, type] = useState("");
	const w = s.work;
	const locked = !!key || !!name;
	const counts = new Map<string, number>();
	for (const b of s.all)
		counts.set(b.chapter, (counts.get(b.chapter) ?? 0) + 1);
	function history(redo: boolean) {
		void s.run(async () => {
			await s.history(redo);
			if (s.manuscript) go("編集");
		});
	}
	return (
		<>
			<h1>章一覧</h1>
			<div className="row">
				<button type="button" onClick={() => go("素材")}>
					人物・顔グラ管理
				</button>
				<button
					type="button"
					disabled={locked}
					onClick={() => go("表情分類管理")}
				>
					表情分類管理
				</button>
				<button type="button" disabled={locked} onClick={() => go("作品設定")}>
					<span aria-hidden="true">⚙ </span>作品設定
				</button>
				<button type="button" disabled={locked} onClick={() => go("作品出力")}>
					作品出力
				</button>
				<label>
					<input
						type="checkbox"
						checked={statuses}
						onChange={(e) => toggle(e.target.checked)}
					/>
					チェック状況を表示
				</label>
			</div>
			<div className="row">
				<button
					type="button"
					disabled={locked || !s.past.length}
					onClick={() => history(false)}
				>
					元に戻す
				</button>
				<button
					type="button"
					disabled={locked || !s.future.length}
					onClick={() => history(true)}
				>
					やり直す
				</button>
			</div>
			<small>
				{locked
					? "章タイトルの入力を完了すると管理・履歴操作ができます。"
					: "履歴はこの作品を開いている間のみ・最大50件"}
			</small>
			{w.chapters.map((c, index) => (
				<div
					key={c.id}
					className="card chapter-card"
					data-renaming={key === c.id || undefined}
				>
					<ChapterGrip s={s} index={index} locked={locked} />
					<button
						type="button"
						className="link"
						onClick={() =>
							s.run(async () => {
								await s.select(c.id);
								go("編集");
								window.scrollTo(0, 0);
							})
						}
					>
						<span>
							<b>{c.name}</b>
							<small>{counts.get(c.id) ?? 0} ブロック</small>
						</span>
						<span aria-hidden="true" className="book-arrow" />
					</button>
					{statuses && (
						<div className="chapter-checks">
							{checkers.map((checker) => (
								<button
									key={checker.type}
									type="button"
									className="wide"
									disabled={locked}
									onClick={() => check({ checker, chapter: c.id })}
								>
									<span>{checker.label}</span>
									<CheckStatus record={lookup(w, c.id, checker.type)} />
									<span className="book-arrow" aria-hidden="true" />
								</button>
							))}
						</div>
					)}
					<ChapterMenu
						check={(checker) => check({ checker, chapter: c.id })}
						rename={() => {
							choose(c.id);
							type(c.name);
							jump("chapter");
						}}
						s={s}
						index={index}
						count={counts.get(c.id) ?? 0}
						locked={locked}
					/>
				</div>
			))}
			<form
				className="card"
				onSubmit={(e) => {
					e.preventDefault();
					s.run(async () => {
						ensure(name.trim(), "章タイトルを入力してください");
						const chapters = key
							? w.chapters.map((c) => (c.id === key ? { ...c, name } : c))
							: [
									...w.chapters,
									{
										name,
										id: id(),
										workId: w.id,
										sortOrder: w.chapters.length,
									},
								];
						await s.write({ ...w, chapters });
						s.future = [];
						choose("");
						type("");
					});
				}}
			>
				<label>
					章タイトル
					<input
						id="chapter"
						value={name}
						onChange={(e) => type(e.target.value)}
					/>
				</label>
				<button type="submit" className="primary">
					{key ? "名前を保存" : "章を作成"}
				</button>
				{key && (
					<button
						type="button"
						onClick={() => {
							choose("");
							type("");
						}}
					>
						取消
					</button>
				)}
			</form>
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
