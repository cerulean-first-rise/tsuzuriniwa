import { useState, useEffect } from "react";
import { type Publication, type Work, id, publication, ensure } from "./domain";
import { type Session, assets } from "./store";
import { describeImage } from "./image-import";
import { themeOf } from "./themes";
import { Front } from "./story";

export const modes = {
	both: "両方を許可する",
	page: "ページ表示のみ",
	scroll: "スクロール表示のみ",
};

export function Cover({ work }: { work: Work }) {
	const [src, set] = useState("");
	const cover = work.cover;
	useEffect(() => {
		if (!cover) return;
		let active = true,
			url = "";
		assets
			.get(cover.id)
			.then((a) => {
				if (!active) return;
				ensure(a?.workId === work.id);
				url = URL.createObjectURL(new Blob([a.bytes], { type: a.mime }));
				set(url);
			})
			.catch(() => {
				if (active) set("error");
			});
		return () => {
			active = false;
			if (url) URL.revokeObjectURL(url);
		};
	}, [cover, work.id]);
	if (!src || !cover) return null;
	return src === "error" ? (
		<small role="alert">画像を読み込めません。</small>
	) : (
		<img src={src} alt="タイトル画像" />
	);
}

export function PublicSettings({
	s,
	lock,
}: {
	s: Session;
	lock: (v: boolean) => void;
}) {
	const w = s.work,
		saved = publication(w);
	const [draft, set] = useState<Publication>();
	const current = draft ?? saved;
	function change(next?: Publication) {
		set(next);
		lock(!!next);
	}
	useEffect(() => {
		if (!draft) return;
		const warn = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [draft]);
	return (
		<>
			<h2>公開用作品情報</h2>
			<div className="card">
				<label>
					公開用タイトル
					<input
						value={current.title}
						onChange={(e) => change({ ...current, title: e.target.value })}
					/>
				</label>
				<label>
					作者名（任意）
					<input
						value={current.author}
						onChange={(e) => change({ ...current, author: e.target.value })}
					/>
				</label>
				<label>
					閲覧方式
					<select
						value={current.mode}
						onChange={(e) =>
							change({
								...current,
								mode: e.target.value as Publication["mode"],
							})
						}
					>
						{Object.entries(modes).map(([k, v]) => (
							<option value={k} key={k}>
								{v}
							</option>
						))}
					</select>
				</label>
				{current.mode === "both" && (
					<label>
						初回表示方式
						<select
							value={current.initial}
							onChange={(e) =>
								change({
									...current,
									initial: e.target.value as Publication["initial"],
								})
							}
						>
							<option value="page">ページ表示</option>
							<option value="scroll">スクロール表示</option>
						</select>
					</label>
				)}
				{draft && (
					<>
						<small>
							公開情報は未保存です。保存またはキャンセルしてください。
						</small>
						<button
							type="button"
							className="primary"
							disabled={!draft.title.trim()}
							onClick={() =>
								s.run(async () => {
									await s.write({ ...s.work, publication: draft });
									change();
								})
							}
						>
							公開情報を保存
						</button>
						<button type="button" onClick={() => change()}>
							キャンセル
						</button>
					</>
				)}
			</div>
			<div className="card">
				<label>
					タイトル画像（任意）
					<input
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file)
								void s.run(async () => {
									ensure(
										["image/png", "image/jpeg", "image/webp"].includes(
											file.type,
										),
										"PNG・JPEG・WebPを選択してください。",
									);
									const meta = await describeImage(
										{ file, key: id() },
										w.id,
										1,
										1,
									);
									await s.setCover(meta, file);
								});
						}}
					/>
				</label>
				{w.cover && (
					<button
						type="button"
						className="danger"
						onClick={() => {
							if (confirm("タイトル画像を解除しますか？"))
								void s.run(() => s.setCover());
						}}
					>
						タイトル画像を解除
					</button>
				)}
			</div>
			<small>タイトル画面プレビュー</small>
			<Front
				theme={themeOf(w.reading?.theme)}
				title={current.title}
				author={current.author}
				image={<Cover key={w.cover?.id} work={w} />}
			>
				<div inert>
					<button type="button" className="primary">
						最初から読む
					</button>
					<button type="button">章一覧</button>
				</div>
			</Front>
		</>
	);
}
