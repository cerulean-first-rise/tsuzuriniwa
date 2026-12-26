import { useRef, useState } from "react";
import { type Session, works } from "./store";
import { type Work, ensure, publication } from "./domain";
import { Cover, modes } from "./public-settings";
import { Front } from "./story";
import { amount } from "./capacity";

async function fresh(w: Work) {
	ensure(
		(await works.get(w.id))?.revision === w.revision,
		"作品が変更されました。作品棚から開き直して再出力してください。",
	);
}
export function OutputPanel({
	s,
	settings,
	lock,
}: {
	s: Session;
	settings: () => void;
	lock: (v: boolean) => void;
}) {
	const [zip, choose] = useState(false),
		[message, status] = useState(""),
		[error, fail] = useState(""),
		[result, set] = useState<{ file: Blob; work: Work }>();
	const busy = useRef(false);
	const w = s.work,
		p = publication(w);
	async function run(save: boolean) {
		if (busy.current) return;
		busy.current = true;
		lock(true);
		fail("");
		try {
			if (!save) set(undefined);
			status("保存内容を確認中…");
			await s.flush();
			ensure(
				!s.busy && !s.draft && !s.manuscript && !s.error && s.work === w,
				"未保存の内容があります。保存してから再出力してください。",
			);
			await fresh(w);
			if (save) {
				ensure(result?.work === w, "再出力してください。");
				const a = document.createElement("a");
				a.download =
					p.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 60) +
					(zip ? ".zip" : ".html");
				a.href = URL.createObjectURL(result.file);
				a.click();
				setTimeout(() => URL.revokeObjectURL(a.href), 60000);
			} else {
				const { publish } = await import("./publish");
				const file = await publish(w, s.all, zip, status);
				await fresh(w);
				set({ file, work: w });
			}
		} catch (e) {
			set(undefined);
			fail(
				e instanceof Error
					? e.message
					: "出力できません。空き容量を確認してください。",
			);
		} finally {
			busy.current = false;
			lock(false);
			status("");
		}
	}
	return (
		<section>
			<h1>作品出力</h1>
			<small>閲覧専用です。編集用のバックアップには使えません。</small>
			<Front title={p.title} author={p.author} image={<Cover work={w} />} />
			<p>
				{modes[p.mode]}
				{p.mode === "both" &&
					(p.initial === "page"
						? "（初回はページ表示）"
						: "（初回はスクロール表示）")}
			</p>
			<fieldset disabled={!!message}>
				<button type="button" onClick={settings}>
					作品設定
				</button>
				<label>
					出力形式
					<select
						value={zip ? "zip" : "html"}
						onChange={(e) => {
							choose(e.target.value === "zip");
							set(undefined);
							fail("");
						}}
					>
						<option value="html">単一HTML</option>
						<option value="zip">Web公開用ZIP</option>
					</select>
				</label>
				<button
					type="button"
					className="primary wide"
					onClick={() => run(false)}
				>
					{error ? "再試行" : "作品を出力"}
				</button>
				{error && <p role="alert">{error}</p>}
				<div aria-live="polite">
					{message || (result && `出力完了　${amount(result.file.size)}`)}
				</div>
				{result && (
					<button
						type="button"
						className="primary wide"
						onClick={() => run(true)}
					>
						ファイルを保存
					</button>
				)}
			</fieldset>
		</section>
	);
}
