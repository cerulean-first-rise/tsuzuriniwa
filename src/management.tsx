import { checkers, type Checker } from "./checks";
import { useEffect, useRef, useState } from "react";
import type { Work } from "./domain";
import { actions, allowed, type Action } from "./chapter-actions";
import { amount, estimate, type Capacity } from "./capacity";
import { removeWork } from "./remove-work";
import type { Session } from "./store";

export function Removal({
	work,
	count,
	capacity,
	close,
}: {
	work: Work;
	count: number;
	capacity: Capacity;
	close: (removed: boolean) => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const running = useRef(false);
	const [busy, wait] = useState(false),
		[error, fail] = useState("");
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	async function submit() {
		if (running.current) return;
		running.current = true;
		wait(true);
		fail("");
		try {
			await removeWork(work, count);
			close(true);
		} catch (e) {
			running.current = false;
			wait(false);
			fail(
				"削除できませんでした。" +
					(e instanceof Error ? e.message : "保存状態を確認してください。"),
			);
		}
	}
	return (
		<dialog
			className="work-copy"
			ref={ref}
			aria-labelledby="remove-heading"
			onCancel={(e) => {
				e.preventDefault();
				if (!running.current) close(false);
			}}
		>
			<h2 id="remove-heading">作品を削除しますか？</h2>
			<strong>{work.title}</strong>
			<p>
				{work.chapters.length}章 ・ {count}ブロック
				<br />
				元画像 {work.images.length}枚{work.cover && " ＋ タイトル画像1枚"} ・
				人物 {work.people.length}人 ・ 表情 {work.faces.length}件<br />
				バックアップ概算 {amount(estimate([capacity], false).zip)}
			</p>
			<p className="danger">
				本文・画像・設定を含む作品全体を削除します。元に戻せません。
			</p>
			<p>削除前にバックアップを保存しておくことをおすすめします。</p>
			{error && (
				<p role="alert" className="danger">
					{error}
				</p>
			)}
			<button
				type="button"
				className="wide"
				disabled={busy}
				onClick={() => close(false)}
			>
				キャンセル
			</button>
			<button
				type="button"
				className="danger wide"
				disabled={busy}
				onClick={submit}
			>
				{busy ? "削除中…" : "この作品を削除"}
			</button>
		</dialog>
	);
}

export function ChapterMenu({
	check,
	rename,
	s,
	index,
	count,
	locked,
}: {
	s: Session;
	index: number;
	count: number;
	locked: boolean;
	rename: () => void;
	check: (checker: Checker) => void;
}) {
	const ref = useRef<HTMLDetailsElement>(null);
	const chapters = s.work.chapters,
		c = chapters[index];
	function run(action: Action) {
		const dest =
			action === "up"
				? chapters[index - 1]
				: action === "down"
					? chapters[index + 1]
					: undefined;
		const message = [
			actions[action],
			`対象：第${index + 1}章「${c.name}」`,
			dest
				? `結合先：第${dest.sortOrder + 1}章「${dest.name}」\n${count}ブロックを${action === "up" ? "末尾" : "先頭"}へ移動します。対象の章はなくなりますが、本文は削除されません。`
				: `${action === "clear" ? "章を残し、" : "章と"}${count}ブロックを削除します。`,
		].join("\n");
		if (!confirm(message)) return;
		void s.run(async () => {
			await s.manage(c.id, action);
			if (ref.current) ref.current.open = false;
		});
	}
	return (
		<details className="chapter-menu" ref={ref}>
			<summary>章の管理</summary>
			{checkers.map((checker) => (
				<button
					key={checker.type}
					type="button"
					className="wide"
					disabled={locked}
					onClick={() => check(checker)}
				>
					{checker.label}
				</button>
			))}
			<button
				type="button"
				className="wide"
				onClick={() => {
					if (ref.current) ref.current.open = false;
					rename();
				}}
			>
				改名
			</button>
			<div className="block-moves">
				{[-1, 1].map((delta) => (
					<button
						key={delta}
						type="button"
						className="primary"
						disabled={locked || !chapters[index + delta]}
						onClick={() =>
							s.run(async () => {
								await s.reorder(c.id, index + delta);
								if (ref.current) ref.current.open = false;
							})
						}
					>
						{delta < 0 ? "上へ移動" : "下へ移動"}
					</button>
				))}
			</div>
			{(Object.keys(actions) as Action[]).map((action) => (
				<button
					key={action}
					type="button"
					className={`wide ${action === "up" || action === "down" ? "primary" : "danger"}`}
					disabled={locked || !allowed(action, index, chapters.length, count)}
					onClick={() => run(action)}
				>
					<span aria-hidden="true">
						{action === "up" ? "↑ " : action === "down" ? "↓ " : ""}
					</span>
					{actions[action]}
				</button>
			))}
		</details>
	);
}
