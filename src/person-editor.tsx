import { useEffect } from "react";
import { ensure, id, type Entry, type Person } from "./domain";
import type { Session } from "./store";

export function personDraft(original?: Person) {
	return {
		original,
		name: original?.name ?? "",
		standard: original?.standard,
		aliases: original?.aliases.join("\n") ?? "",
		category: original?.category ?? "",
	};
}
export type PersonDraft = ReturnType<typeof personDraft>;

export function personChanged(draft: PersonDraft) {
	const initial = personDraft(draft.original);
	return (
		draft.name !== initial.name ||
		draft.standard !== initial.standard ||
		draft.aliases !== initial.aliases ||
		draft.category !== initial.category
	);
}

export function PersonEditor({
	s,
	draft,
	change,
	cancel,
	saved,
	categories,
}: {
	s: Session;
	draft: PersonDraft;
	change: (draft: PersonDraft) => void;
	cancel: () => void;
	saved: (person: Person) => void;
	categories: Entry[];
}) {
	const { original, name, standard, aliases, category } = draft;
	const dirty = personChanged(draft);
	useEffect(() => {
		if (!dirty) return;
		const warn = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = true;
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [dirty]);
	function save() {
		return s.run(async () => {
			ensure(name.trim(), "人物名（管理用）を入力してください");
			const w = s.work;
			const person: Person = {
				id: original?.id ?? id(),
				workId: w.id,
				name: name.trim(),
				standard: standard ?? name,
				aliases: aliases.split("\n").filter(Boolean),
				category,
			};
			await s.write({
				...w,
				people: original
					? w.people.map((x) => (x.id === original.id ? person : x))
					: [...w.people, person],
			});
			saved(person);
		});
	}
	return (
		<section>
			<h1>{original ? "人物を編集" : "人物を追加"}</h1>
			<div className="card person-form">
				<label>
					人物名（管理用）
					<input
						required
						value={name}
						onChange={(e) => change({ ...draft, name: e.target.value })}
					/>
				</label>
				<small>人物一覧や顔グラの選択に使う名前です。</small>
				<label>
					標準表示名
					<input
						value={standard ?? name}
						onChange={(e) => change({ ...draft, standard: e.target.value })}
					/>
				</label>
				<small>初登場時に読者に見せる名前です。空欄にもできます。</small>
				<label>
					別名（任意・1行に1つ）
					<textarea
						rows={3}
						value={aliases}
						onChange={(e) => change({ ...draft, aliases: e.target.value })}
					/>
				</label>
				<label>
					人物カテゴリ（任意）
					<select
						aria-label="人物カテゴリ（任意）"
						value={category}
						onChange={(e) => change({ ...draft, category: e.target.value })}
					>
						<option value="">未分類</option>
						{categories.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
					</select>
				</label>
				<div className="row">
					<button type="button" onClick={cancel}>
						キャンセル
					</button>
					<button type="button" className="primary" onClick={save}>
						{original ? "人物を更新" : "人物を登録"}
					</button>
				</div>
			</div>
		</section>
	);
}
