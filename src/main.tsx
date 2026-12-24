import { CopyDialog } from "./copy-dialog";
import { Meter, useCapacity } from "./capacity-view";
import { BackupPanel } from "./backup-panel";
import { useEffect, useReducer, useState } from "react";
import { createRoot } from "react-dom/client";
import { create, id, ensure, type Work } from "./domain";
import { addWork, list, openWork, type Session } from "./store";
import { Editor, Reader, jump } from "./pages";
import { Library } from "./faces";

function App() {
	const [, render] = useReducer((n) => n + 1, 0);
	const [s, set] = useState<Session>();
	const [source, copy] = useState<Work>();
	const [created, highlight] = useState<string>();
	const [items, itemsSet] = useState<Work[]>();
	const cache = useCapacity(s ? undefined : items);
	const [title, type] = useState("");
	const [error, fail] = useState("");
	const [loading, wait] = useState(false);
	const [page, go] = useState("章一覧");
	const [locked, lock] = useState(false);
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
		<main>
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
						<small>MY LIBRARY</small>
						<h1>作品棚</h1>
						<span>{items?.length ?? 0} 作品</span>
					</div>
					{source && (
						<CopyDialog
							source={source}
							close={(result) => {
								copy(undefined);
								if (result) {
									itemsSet((prev) => [result, ...(prev ?? [])]);
									highlight(result.id);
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
								検証版 · このブラウザ内に保存します。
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
								onClick={() =>
									s.run(() => (page === "章一覧" ? home() : go("章一覧")))
								}
							>
								‹ {page === "章一覧" ? "作品棚" : "章一覧"}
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
								{s.status}
							</small>
						</nav>
					)}
					{s.error && (
						<aside role="alert">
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
								s={s}
								go={(p) => {
									edit(false);
									go(p);
									window.scrollTo(0, 0);
								}}
							/>
						) : page === "素材" ? (
							<Library s={s} />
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
function Chapters({ s, go }: { s: Session; go: (p: string) => void }) {
	const [key, choose] = useState(""),
		[name, type] = useState("");
	const w = s.work;
	return (
		<>
			<h1>章一覧</h1>
			<div className="row">
				<button type="button" onClick={() => go("素材")}>
					人物・顔グラ管理
				</button>
				<label>
					<input
						type="checkbox"
						checked={w.show}
						onChange={() => s.run(() => s.write({ ...w, show: !w.show }))}
					/>
					読者に名前を表示
				</label>
			</div>
			{w.chapters.map((c) => (
				<div key={c.id} className="card chapter-card">
					<button
						aria-pressed={key === c.id}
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
						<small>
							{s.all.filter((b) => b.chapter === c.id).length} ブロック
						</small>
						<b>{c.name}</b>
					</button>
					<button
						type="button"
						onClick={() => {
							choose(c.id);
							type(c.name);
							jump("chapter");
						}}
					>
						改名
					</button>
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
