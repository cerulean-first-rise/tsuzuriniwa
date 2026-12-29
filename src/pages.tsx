import { themeOf } from "./themes";
import { Text, StoryBody } from "./story";
import { BlockNav, type BlockNavHandle } from "./block-nav";
import {
	memo,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import {
	initialChapterName,
	type Block,
	type Face,
	assign,
	blank,
	split,
	sourceOffset,
	merge,
	parse,
	segmenter,
	decorate,
	type Token,
	type Kind,
} from "./domain";
import type { Session } from "./store";
import { Portrait, Picker } from "./faces";

export function jump(key?: string, focus = false) {
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			if (!key) {
				window.scrollTo(0, 0);
				return;
			}
			const el = document.getElementById(key);
			el?.scrollIntoView({ block: "center" });
			if (focus) el?.querySelector("textarea")?.focus();
		}),
	);
}
// Saved blocks are immutable. Library and name-setting changes remount the editor.
export const Story = memo(function Story({
	s,
	b,
	children,
}: {
	s: Session;
	b: Pick<Block, "rawText" | "dialogue">;
	children?: ReactNode;
}) {
	const d = b.dialogue;
	return (
		<StoryBody
			portrait={d && <Portrait s={s} face={d.face} />}
			name={s.work.show ? d?.name : undefined}
		>
			{children ?? <Text raw={b.rawText} />}
		</StoryBody>
	);
});

function Mark({
	b,
	save,
	close,
}: {
	b: Block;
	save: (raw: string) => void;
	close: () => void;
}) {
	const [first, start] = useState<Token>(),
		[chosen, choose] = useState<Token>(),
		[reading, type] = useState(""),
		[error, warn] = useState("");
	const raw = b.rawText,
		tokens = parse(raw);
	function tap(t: Token) {
		warn("");
		type(t.reading ?? "");
		choose(undefined);
		if (t.reading || t.dots) {
			start(undefined);
			choose(t);
			return;
		}
		if (!first) {
			start(t);
			return;
		}
		const a = Math.min(first.start, t.start),
			z = Math.max(first.end, t.end);
		start(undefined);
		if (
			tokens.some((x) => (x.dots || x.reading) && x.start < z && x.end > a) ||
			raw.slice(a, z).includes("\n")
		)
			return warn("装飾や改行をまたげません。既存の装飾はタップで編集できます");
		choose({ start: a, end: z, text: raw.slice(a, z) });
	}
	function apply(mode: "ルビ" | "傍点" | "削除") {
		if (chosen)
			try {
				save(decorate(raw, chosen, mode, reading));
			} catch (e) {
				warn(String(e));
			}
	}
	function letter(t: Token) {
		return (
			<button
				type="button"
				key={t.start}
				className={
					first === t ||
					first?.start === t.start ||
					(chosen && chosen.start <= t.start && chosen.end >= t.end)
						? "active"
						: t.reading || t.dots
							? "choice marked"
							: "choice"
				}
				onClick={() => tap(t)}
			>
				{t.text}
			</button>
		);
	}
	return (
		<section>
			<p>範囲の最初と最後をタップ。1文字なら同じ文字を2回。</p>
			<div className="letters">
				{tokens.map((t) =>
					t.dots || t.reading
						? letter(t)
						: Array.from(segmenter.segment(t.text), ({ index, segment }) =>
								segment === "\n" ? (
									<br key={t.start + index} />
								) : (
									letter({
										start: t.start + index,
										end: t.start + index + segment.length,
										text: segment,
									})
								),
							),
				)}
			</div>
			{chosen && (
				<>
					<b>{chosen.text}</b>
					{!chosen.dots && (
						<>
							<input
								aria-label="読み"
								placeholder="読み"
								value={reading}
								onChange={(e) => type(e.target.value)}
							/>
							<button
								className="primary"
								type="button"
								onClick={() => apply("ルビ")}
							>
								{chosen.reading ? "読み変更" : "ルビ"}
							</button>
						</>
					)}
					{!chosen.dots && !chosen.reading && (
						<button
							className="primary"
							type="button"
							onClick={() => apply("傍点")}
						>
							傍点
						</button>
					)}
					{(chosen.dots || chosen.reading) && (
						<button
							className="danger"
							type="button"
							onClick={() => apply("削除")}
						>
							装飾削除
						</button>
					)}
				</>
			)}
			{error && <p role="alert">{error}</p>}
			<button type="button" onClick={close}>
				キャンセル
			</button>
		</section>
	);
}
type Props = {
	lock: (value: boolean) => void;
	s: Session;
	editing: boolean;
	edit: (v: boolean) => void;
	read: () => void;
};
type CardProps = Pick<Props, "s" | "edit"> & { b: Block; copied?: Face };
function FaceActions({
	s,
	b,
	copied,
	edit,
	active,
}: CardProps & { active: boolean }) {
	const d = b.dialogue;
	return (
		<div className="row">
			{d && (
				<button
					type="button"
					onClick={() => {
						s.copied = d.face;
						s.render();
					}}
				>
					顔グラをコピー
				</button>
			)}
			{copied && (
				<button
					className="primary"
					type="button"
					onClick={() =>
						s.run(async () => {
							const target = s.blocks[b.sortOrder];
							await s.replace(assign(s.work, s.all, target, copied));
							edit(active);
						})
					}
				>
					貼り付け
				</button>
			)}
		</div>
	);
}
// Session is mutable. Pass the block, clipboard and modal state explicitly.
// Library/name settings are changed outside the editor and remount it.
const PreviewCard = memo(function PreviewCard({
	s,
	b,
	modal,
	copied,
	edit,
}: CardProps & { modal: boolean }) {
	const d = b.dialogue;
	return (
		<article data-kind={b.kind} id={b.id} className="card">
			<div className="kind-heading">
				<small>
					{b.sortOrder + 1}　{b.kind}
				</small>
				{b.kind === "会話" && !d && <span>顔グラ未設定</span>}
			</div>

			<button
				type="button"
				className="link wide"
				disabled={modal}
				onClick={() =>
					s.run(async () => {
						await s.select(b.chapter, b.id);
						edit(true);
						jump(b.id);
					})
				}
			>
				<Story b={b} s={s} />
				{!b.rawText && "空のブロック"}
			</button>

			{!modal && b.kind === "会話" && (
				<FaceActions s={s} b={b} copied={copied} edit={edit} active={false} />
			)}
		</article>
	);
});
function ChapterSplit({
	s,
	close,
	save,
}: {
	s: Session;
	close: () => void;
	save: (title: string) => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [title, setTitle] = useState(initialChapterName);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	const count = s.current.sortOrder;
	return (
		<dialog
			className="work-copy"
			ref={ref}
			onCancel={close}
			aria-labelledby="split-title"
		>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (title.trim()) save(title);
				}}
			>
				<h2 id="split-title">ここから新しい章にする</h2>
				<strong>
					分割元「{s.work.chapters.find((c) => c.id === s.chapter)?.name}」
				</strong>
				<p>
					元の章に残る：{count}ブロック
					<br />
					新しい章へ移動：{s.blocks.length - count}ブロック
				</p>
				<label>
					新しい章のタイトル
					<input value={title} onChange={(e) => setTitle(e.target.value)} />
				</label>
				<button className="wide" type="button" onClick={close}>
					キャンセル
				</button>
				<button className="primary wide" type="submit" disabled={!title.trim()}>
					章を分割
				</button>
			</form>
		</dialog>
	);
}
// Measure the collapsed preview, not the much taller editing controls.
function revealPreview(card: HTMLElement) {
	const tools = document.querySelector(".tools");
	const dock = document.querySelector(".editor-dock");
	const body = card.querySelector(".link");
	if (!tools || !dock || !body) return;
	const top = tools.getBoundingClientRect().bottom;
	const bottom = Math.min(innerHeight, dock.getBoundingClientRect().top);
	const start = card.getBoundingClientRect().top;
	const end = body.getBoundingClientRect().bottom;
	if (start >= top && end <= bottom) return;
	// Keep the beginning and portrait visible even when the text spans screens.
	const gap = 8;
	if (start < top) {
		window.scrollBy(0, start - top - gap);
	} else {
		const overflow = end - bottom + gap;
		const available = Math.max(0, start - top - gap);
		window.scrollBy(0, Math.min(overflow, available));
	}
}

export function Editor({ lock, s, editing, edit, read }: Props) {
	const [insert, show] = useState<number>(),
		[picker, pick] = useState(false),
		[mark, setMark] = useState(false);
	const [splitting, setSplitting] = useState(false);
	const [restored, setRestored] = useState(!!s.manuscript);
	const area = useRef<HTMLTextAreaElement>(null);
	const raw = s.manuscript;
	const blocks = s.blocks,
		current = s.current;
	const nav = useRef<BlockNavHandle>(null);
	const closing = useRef<string | null>(null);

	useLayoutEffect(() => {
		if (editing || !closing.current || closing.current !== current?.id) return;
		const id = closing.current;
		const frame = requestAnimationFrame(() => {
			closing.current = null;
			const card = document.getElementById(id);
			if (!card || card.classList.contains("selected")) return;
			revealPreview(card);
			nav.current?.mark(current.sortOrder + 1);
		});
		return () => cancelAnimationFrame(frame);
	}, [editing, current]);
	const copied = s.work.faces.find((f) => f.id === s.copied);
	function clearCopy() {
		s.copied = undefined;
		s.render();
	}
	function change(
		action: (list: Block[]) => number,
		editing = true,
		focus = false,
	) {
		s.run(async () => {
			const list = s.blocks,
				index = action(list);
			await s.edit(list, index);
			setRestored(false);
			edit(editing);
			show(undefined);
			setMark(false);
			jump(s.current?.id, focus);
		});
	}
	function addBlank(index: number) {
		change(
			(list) => {
				list.splice(index, 0, blank(s.work.id, s.chapter));
				return index;
			},
			true,
			true,
		);
	}
	function submit() {
		s.run(async () => {
			await s.importManuscript(insert ?? blocks.length);
			show(undefined);
			setRestored(false);
			edit(false);
			jump(s.current?.id);
		});
	}
	function history(redo: boolean) {
		s.run(async () => {
			await s.history(redo);
			setRestored(!!s.manuscript);
			edit(!!s.current);
			jump(s.current?.id);
		});
	}
	function update(fn: (b: Block) => Block) {
		s.run(async () => {
			await s.replace(fn(s.current));
			pick(false);
			setMark(false);
		});
	}
	const empty = !blocks.length;
	const panel = (
		<section className="card">
			<label>
				原稿
				<textarea
					aria-label="原稿"
					value={raw}
					placeholder="ここに原稿を貼り付け"
					onChange={(e) => {
						setRestored(false);
						s.setManuscript(e.target.value);
					}}
				/>
			</label>
			<button
				type="button"
				className="primary"
				disabled={empty ? !raw.trim() : !raw}
				onClick={submit}
			>
				ブロック化
			</button>
			{(!empty || raw) && (
				<button
					type="button"
					onClick={() => {
						setRestored(false);
						show(undefined);
						s.setManuscript("");
					}}
				>
					キャンセル
				</button>
			)}
		</section>
	);
	const modal =
		splitting || insert !== undefined || mark || picker || (empty && !!raw);
	useEffect(() => {
		lock(modal);
		return () => lock(false);
	}, [lock, modal]);
	return (
		<>
			<div className="tools row">
				<button
					type="button"
					disabled={modal || (!s.past.length && !s.draft)}
					onClick={() => history(false)}
				>
					元に戻す
				</button>
				<button
					type="button"
					disabled={(modal && !restored) || !!s.draft || !s.future.length}
					onClick={() => history(true)}
				>
					やり直す
				</button>
				<button type="button" disabled={modal} onClick={() => s.run(read)}>
					読者画面
				</button>
			</div>
			<small>履歴はこの作品を開いている間のみ・最大50件</small>
			{empty && (
				<>
					<small>
						空の章では改行ごとに分割し、会話と地の文を自動判定します。空白だけの行は除きます。
					</small>
					{panel}
				</>
			)}
			{blocks.map((saved, i) => {
				const active = editing && saved.id === current?.id;
				if (!active)
					return (
						<div key={saved.id}>
							<PreviewCard
								b={saved}
								s={s}
								modal={modal}
								copied={copied}
								edit={edit}
							/>
							{insert === i + 1 && <div id="insert">{panel}</div>}
						</div>
					);
				const b = s.draft ?? saved,
					d = b.dialogue;
				const p = d ? s.work.people.find((x) => x.id === d.person) : undefined;
				function move(delta: number) {
					change((list) => {
						const [moved] = list.splice(i, 1);
						list.splice(i + delta, 0, moved);
						return i + delta;
					});
				}
				function divide(byLine: boolean) {
					const field = area.current;
					if (!field) return;
					const a = byLine
							? undefined
							: sourceOffset(b.rawText, field.selectionStart),
						z = byLine
							? undefined
							: sourceOffset(b.rawText, field.selectionEnd);
					change((list) => {
						list.splice(i, 1, ...split(list[i], a, z));
						return i;
					}, !byLine);
				}
				return (
					<div key={b.id}>
						<article data-kind={b.kind} id={b.id} className="card selected">
							<div className="kind-heading">
								<small>
									{i + 1}　{b.kind}
								</small>
							</div>
							{mark ? (
								<Mark
									b={b}
									close={() => setMark(false)}
									save={(rawText) => update((x) => ({ ...x, rawText }))}
								/>
							) : (
								<fieldset disabled={modal}>
									<small>ブロック種別</small>
									<div className="row kind-options">
										{(["未設定", "地の文", "会話"] as Kind[]).map((kind) => (
											<button
												type="button"
												key={kind}
												data-kind={kind}
												aria-pressed={b.kind === kind}
												onClick={() =>
													update((x) => ({
														...x,
														kind,
														manual: true,
														dialogue: kind === "会話" ? x.dialogue : null,
													}))
												}
											>
												{kind}
											</button>
										))}
									</div>
									{b.kind === "会話" && (
										<section className="face-settings">
											<small>顔グラ設定</small>
											<button
												type="button"
												className="facebtn"
												aria-label={d ? "顔グラ変更" : "＋ 顔グラ未設定"}
												onClick={() => s.run(() => pick(true))}
											>
												{d ? "顔グラ変更" : "＋ 顔グラ未設定"}
											</button>
											{!modal && (
												<FaceActions
													s={s}
													b={b}
													copied={copied}
													edit={edit}
													active
												/>
											)}
											{d && p && (
												<>
													<label>
														表示名
														<input
															value={d.name}
															onChange={(e) =>
																s.input({
																	...b,
																	dialogue: { ...d, name: e.target.value },
																})
															}
														/>
													</label>
													{[...new Set([p.standard, ...p.aliases])].map(
														(name) => (
															<button
																aria-pressed={d.name === name}
																type="button"
																key={name}
																onClick={() =>
																	update((x) => ({
																		...x,
																		dialogue: { ...d, name },
																	}))
																}
															>
																{name || "空欄"}
															</button>
														),
													)}
												</>
											)}
										</section>
									)}
									<Story b={b} s={s}>
										<textarea
											className="text"
											wrap="soft"
											aria-label="本文"
											ref={area}
											value={b.rawText}
											onChange={(e) =>
												s.input({ ...b, rawText: e.target.value })
											}
										/>
									</Story>
									<div className="row">
										<button
											className="primary"
											type="button"
											onClick={() => divide(false)}
										>
											位置分割
										</button>
										<button
											className="primary"
											type="button"
											onClick={() => divide(true)}
										>
											改行分割
										</button>
										<button
											type="button"
											onClick={() => s.run(() => setMark(true))}
										>
											装飾
										</button>
									</div>
									<details>
										<summary>挿入・移動・結合・削除</summary>
										<div className="block-actions">
											<button
												type="button"
												className="primary"
												onClick={() => s.run(() => setSplitting(true))}
											>
												ここから新しい章にする
											</button>
											<button
												className="primary"
												type="button"
												onClick={() =>
													s.run(() => {
														show(i + 1);
														jump("insert", true);
													})
												}
											>
												下に原稿を挿入
											</button>
											<button
												className="primary"
												type="button"
												onClick={() => addBlank(i + 1)}
											>
												下に空ブロックを追加
											</button>
											<div className="block-moves">
												<button
													className="primary"
													type="button"
													disabled={!i}
													onClick={() => move(-1)}
												>
													上へ移動
												</button>
												<button
													className="primary"
													type="button"
													disabled={i === blocks.length - 1}
													onClick={() => move(1)}
												>
													下へ移動
												</button>
											</div>
											{!!i && (
												<button
													className="primary"
													type="button"
													onClick={() => {
														const prev = blocks[i - 1];
														if (
															(prev.kind !== b.kind ||
																JSON.stringify(prev.dialogue) !==
																	JSON.stringify(d)) &&
															!confirm(
																"上のブロックの種別・顔グラ・表示名を残して結合しますか？",
															)
														)
															return;
														change((list) => {
															list.splice(
																i - 1,
																2,
																merge(list[i - 1], list[i]),
															);
															return i - 1;
														});
													}}
												>
													上のブロックと結合
												</button>
											)}
											<button
												type="button"
												className="danger"
												onClick={() =>
													change((list) => {
														list.splice(i, 1);
														return Math.max(0, Math.min(i, list.length - 1));
													}, false)
												}
											>
												削除
											</button>
										</div>
									</details>
									<button
										type="button"
										className="wide"
										onClick={() =>
											s.run(() => {
												closing.current = b.id;
												edit(false);
											})
										}
									>
										編集を閉じる
									</button>
								</fieldset>
							)}
						</article>
						{insert === i + 1 && <div id="insert">{panel}</div>}
					</div>
				);
			})}

			{!modal && (
				<div className="row">
					{!empty && (
						<button
							className="primary"
							type="button"
							onClick={() =>
								s.run(() => {
									show(blocks.length);
									jump("insert", true);
								})
							}
						>
							＋ 原稿を貼り付け
						</button>
					)}
					<button
						className="primary"
						type="button"
						onClick={() => addBlank(blocks.length)}
					>
						空ブロック追加
					</button>
				</div>
			)}
			{!modal && (
				<div className="editor-dock">
					{blocks.length > 1 && (
						<BlockNav ref={nav} key={s.chapter} blocks={blocks} />
					)}
					{copied && (
						<div className="clipboard row">
							<Portrait s={s} face={copied.id} />
							<span>
								{s.work.people.find((p) => p.id === copied.person)?.name} ·{" "}
								{copied.name}
							</span>
							<button type="button" onClick={clearCopy}>
								コピー解除
							</button>
						</div>
					)}
				</div>
			)}
			{splitting && current && (
				<ChapterSplit
					s={s}
					close={() => setSplitting(false)}
					save={(title) => {
						setSplitting(false);
						void s.run(async () => {
							await s.splitChapter(current.id, title);
							edit(true);
							jump(current.id);
						});
					}}
				/>
			)}
			{picker && (
				<Picker
					preview={(block) => <Story s={s} b={block} />}
					s={s}
					close={() => pick(false)}
					save={(next) => update(() => next)}
				/>
			)}
		</>
	);
}
export function Reader({ s, back }: { s: Session; back: () => void }) {
	const start = s.work.chapters.findIndex((c) => c.id === s.chapter);
	const [i, index] = useState(() =>
		Math.max(
			0,
			s.current
				? s.all.indexOf(s.current)
				: s.all.findIndex((b) =>
						s.work.chapters.slice(start).some((c) => c.id === b.chapter),
					),
		),
	);
	const [scroll, toggle] = useState(false),
		[more, hint] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	const current = s.all[i];
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		if (scroll) {
			const target = document.getElementById(current.id);
			if (target) el.scrollTop = target.offsetTop;
			return;
		}
		el.scrollTop = 0;
		const check = () =>
			hint(el.scrollHeight > el.clientHeight + el.scrollTop + 2);
		check();
		el.addEventListener("scroll", check);
		// A late font switch can change the page height without a scroll event.
		const observer = new ResizeObserver(check);
		if (el.firstElementChild) observer.observe(el.firstElementChild);
		return () => {
			observer.disconnect();
			el.removeEventListener("scroll", check);
		};
	}, [scroll, current]);
	const theme = themeOf(s.work.reading?.theme);
	useLayoutEffect(() => {
		document.documentElement.dataset.theme = theme;
		return () => {
			delete document.documentElement.dataset.theme;
		};
	}, [theme]);
	return (
		<div className="reader">
			<div className="row">
				<button type="button" onClick={back}>
					‹ 編集に戻る
				</button>
				{current && (
					<button type="button" onClick={() => toggle(!scroll)}>
						{scroll ? "ページ表示" : "スクロール表示"}
					</button>
				)}
			</div>
			{!current ? (
				<p>まだ本文がありません</p>
			) : (
				<>
					<small>
						{s.work.chapters.find((c) => c.id === current.chapter)?.name}　
						{scroll ? "タップでページへ" : `${i + 1} / ${s.all.length}`}
					</small>
					<div ref={box} className="paper">
						{scroll ? (
							s.all.map((b, n) => (
								<button
									className="link wide"
									key={b.id}
									id={b.id}
									type="button"
									onClick={() => {
										index(n);
										toggle(false);
									}}
								>
									<Story b={b} s={s} />
								</button>
							))
						) : (
							<Story b={current} s={s} />
						)}
					</div>
					{!scroll && (
						<>
							<small>{more ? "↓ 下に続きます" : ""}</small>
							<div className="row">
								<button
									type="button"
									disabled={!i}
									onClick={() => index(i - 1)}
								>
									前へ
								</button>
								<button
									className="primary"
									type="button"
									disabled={i === s.all.length - 1}
									onClick={() => index(i + 1)}
								>
									次へ
								</button>
							</div>
						</>
					)}
				</>
			)}
		</div>
	);
}
