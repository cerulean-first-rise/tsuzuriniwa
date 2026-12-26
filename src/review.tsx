import { useState } from "react";
import {
	approve,
	execute,
	lookup,
	status,
	type Checker,
	type Inspection,
} from "./checks";
import { Text } from "./story";
import type { Session } from "./store";

export type Target = { chapter: string; checker: Checker };
const date = (n: number | null) =>
	n === null ? "—" : new Date(n).toLocaleString("ja-JP");
const name = (n: string) => (n === "" ? "（空欄）" : `「${n}」`);
export function CheckStatus({ record }: { record?: Inspection }) {
	const state = status(record);
	const latest = record?.history[0];
	const pending = latest ? latest.total - latest.accepted : 0;
	return (
		<span className="check-status" data-state={state}>
			<span>{state}</span>
			{pending > 0 && <span>未承認 {pending}件</span>}
		</span>
	);
}

export function Review({
	s,
	target,
	edit,
}: {
	s: Session;
	target: Target;
	edit: (key: string) => void;
}) {
	const { chapter, checker } = target;
	const w = s.work,
		c = lookup(w, chapter, checker.type),
		latest = c?.history[0];
	const [index, select] = useState<number>();
	const [history, show] = useState(false);
	function move(i?: number) {
		select(i);
		window.scrollTo(0, 0);
	}
	const blocks = new Map(
		s.all.filter((b) => b.chapter === chapter).map((b) => [b.id, b]),
	);
	const inputs = new Map(c?.inputs.map((a) => [a.block, a]));
	const people = new Map(w.people.map((p) => [p.id, p.name]));
	const results = c?.results.slice() ?? [];
	const middle = (r: (typeof results)[number]) =>
		blocks.get(r.ids[1])?.sortOrder;
	if (!c?.stale) results.sort((a, b) => (middle(a) ?? 0) - (middle(b) ?? 0));
	const current = index === undefined ? undefined : results[index];
	const title = w.chapters.find((x) => x.id === chapter)?.name;
	const person = (r: (typeof results)[number]) =>
		people.get(inputs.get(r.ids[1])?.person ?? "");
	const names = (r: (typeof results)[number]) =>
		r.ids.map((k) => name(inputs.get(k)?.name ?? "")).join(" → ");
	function decide(accept: boolean) {
		if (!c || !current || index === undefined) return;
		void s.run(async () => {
			await approve(s, c, current, accept);
			if (accept) {
				const next = results.findIndex(
					(r, i) => i > index && r.approved === null,
				);
				const any = results.findIndex(
					(r) => r !== current && r.approved === null,
				);
				move(next >= 0 ? next : any >= 0 ? any : undefined);
			}
		});
	}
	return (
		<section className="review">
			<h1>{checker.label}</h1>
			<strong>{title}</strong>
			{history ? (
				<>
					<h2>実行履歴</h2>
					<button type="button" onClick={() => show(false)}>
						結果一覧に戻る
					</button>
					{c?.history.map((h, i) => (
						<div className="card" key={h.id}>
							<b>
								{i === 0 ? "最新の実行" : "過去の実行"} ・ 判定仕様 v{h.version}
							</b>
							<p>
								実行日時　{date(h.ran)}
								<br />
								検出 {h.total}件 ・ 承認 {h.accepted}件<br />
								完了日時　{date(h.completed)}
							</p>
						</div>
					))}
				</>
			) : c && current && index !== undefined ? (
				<>
					<p>
						{index + 1} / {results.length} 件目 ・{" "}
						{current.approved === null ? "未承認" : "✓ 承認済み"}
					</p>
					<button type="button" onClick={() => move()}>
						結果一覧に戻る
					</button>
					<h2>{person(current)}</h2>
					<strong className="check-names">{names(current)}</strong>
					{c.stale && (
						<p>
							再チェック推奨。前回の表示名と現在の本文を表示しています。結果一覧から再チェックしてください。
						</p>
					)}
					{current.ids.map((k) => {
						const b = blocks.get(k);
						return (
							<div className="card" key={k}>
								<b className="check-names">
									{b ? `第${b.sortOrder + 1}ブロック` : "章内にありません"}　
									{name(inputs.get(k)?.name ?? "")}
								</b>
								{b && (
									<>
										<div className="reading">
											<Text raw={b.rawText} />
										</div>
										<button type="button" onClick={() => edit(k)}>
											第{b.sortOrder + 1}ブロックを編集
										</button>
									</>
								)}
							</div>
						);
					})}
					{current.approved === null ? (
						<button
							type="button"
							disabled={c.stale}
							className="primary wide"
							onClick={() => decide(true)}
						>
							問題なし・承認して次へ
						</button>
					) : (
						<button
							type="button"
							className="danger wide"
							disabled={c.stale}
							onClick={() => decide(false)}
						>
							承認解除
						</button>
					)}
					<div className="block-moves">
						<button
							type="button"
							disabled={!index}
							onClick={() => move(index - 1)}
						>
							前の結果
						</button>
						<button
							type="button"
							disabled={index + 1 >= results.length}
							onClick={() => move(index + 1)}
						>
							次の結果
						</button>
					</div>
				</>
			) : (
				<>
					<div className="card">
						<b>{status(c)}</b>
						{latest && (
							<p>
								検出 {latest.total}件 ・ 承認済み {latest.accepted}件 ・ 未承認{" "}
								{latest.total - latest.accepted}件<br />
								最終実行日時　{date(latest.ran)}
								<br />
								{c?.stale ? "前回の" : ""}完了日時　{date(latest.completed)}
							</p>
						)}
						{c?.stale && (
							<p>
								登場順や表示名などが変わりました。前回の結果を承認するには再チェックしてください。
							</p>
						)}
						<button
							type="button"
							className="primary wide"
							onClick={() =>
								s.run(async () => {
									await execute(s, chapter, checker);
									move();
								})
							}
						>
							{c ? "再チェック" : "チェック実行"}
						</button>
						{c && (
							<button type="button" className="wide" onClick={() => show(true)}>
								実行履歴
							</button>
						)}
					</div>
					{!c && (
						<p>
							同じ人物の表示名が3回の登場で元に戻る箇所を確認します。本文や表示名は変更しません。
						</p>
					)}
					{c && (
						<>
							<h2>{c.stale ? "前回の検出結果" : "検出結果"}</h2>
							{!results.length && <p>検出はありません。</p>}
							{results.map((r, i) => {
								const n = middle(r);
								return (
									<button
										key={r.ids[1]}
										type="button"
										className="link wide finding"
										onClick={() => move(i)}
									>
										<small>
											{r.approved === null ? "○ 未承認" : "✓ 承認済み"} ・{" "}
											{n === undefined ? "章外" : `第${n + 1}ブロック`}
										</small>
										<b>{person(r)}</b>
										<span className="check-names">{names(r)}</span>
									</button>
								);
							})}
						</>
					)}
				</>
			)}
		</section>
	);
}
