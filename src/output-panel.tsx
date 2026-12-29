import { standalone } from "./local-files";
import { previewFrame } from "./preview-frame";
import { liveQuery } from "dexie";
import { discardHtml, replaceHtml, loadHtml } from "./artifact";
import { useEffect, useRef, useState } from "react";
import { type Session, works, outputs, type Artifact } from "./store";
import { type Work, ensure, publication } from "./domain";
import { Cover, modes } from "./public-settings";
import { themeOf } from "./themes";
import { Front } from "./story";
import { amount } from "./capacity";

function download(file: Blob, title: string, extension: string) {
	const a = document.createElement("a");
	a.download = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 60) + extension;
	a.href = URL.createObjectURL(file);
	try {
		a.click();
	} finally {
		setTimeout(() => URL.revokeObjectURL(a.href), 60000);
	}
}
function timestamp(value: number) {
	const d = new Date(value);
	const pad = (n: number) => String(n).padStart(2, "0");
	return (
		d.getFullYear() +
		"/" +
		pad(d.getMonth() + 1) +
		"/" +
		pad(d.getDate()) +
		" " +
		pad(d.getHours()) +
		":" +
		pad(d.getMinutes())
	);
}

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
	const [stored, show] = useState<{ item?: Artifact; updated?: number }>();
	const item = stored?.item;
	useEffect(() => {
		const sub = liveQuery(async () => ({
			item: await outputs.get(w.id),
			updated: (await works.get(w.id))?.updated,
		})).subscribe({
			next: show,
			error: () =>
				fail("生成済みHTMLを確認できません。再読み込みしてください。"),
		});
		return () => sub.unsubscribe();
	}, [w.id]);
	async function run(action: "generate" | "download" | "delete" | "preview") {
		if (busy.current) return;
		busy.current = true;
		lock(true);
		fail("");
		try {
			if (action === "preview" && item) {
				const saved = await loadHtml(item.token);
				const dialog = document.createElement("dialog");
				dialog.className = "local-preview";
				const close = document.createElement("button");
				close.type = "button";
				close.textContent = "プレビューを閉じる";
				close.onclick = () => dialog.close();
				const { frame, dispose } = previewFrame(saved);
				function cleanup() {
					dispose();
					dialog.remove();
				}
				dialog.addEventListener("close", cleanup, { once: true });
				dialog.append(close, frame);
				document.body.append(dialog);
				try {
					dialog.showModal();
				} catch {
					cleanup();
					throw Error("このビューアではプレビューを表示できません。");
				}
				return;
			}
			if (action === "download" && !zip && item) {
				status("HTMLを読み込み中…");
				const saved = await loadHtml(item.token);
				download(saved.file, saved.title, ".html");
				return;
			}
			if (action === "delete" && item) {
				status("削除中…");
				await discardHtml(w.id, item.token);
				show({});
				return;
			}
			if (action === "generate") set(undefined);
			status("保存内容を確認中…");
			await s.flush();
			ensure(
				!s.busy && !s.draft && !s.manuscript && !s.error && s.work === w,
				"未保存の内容があります。保存してから再出力してください。",
			);
			await fresh(w);
			if (action === "download") {
				ensure(result?.work === w, "再出力してください。");
				download(result.file, p.title, ".zip");
			} else {
				const { publish } = await import("./publish");
				const file = await publish(w, s.all, zip, status);
				if (zip) {
					await fresh(w);
					set({ file, work: w });
				} else {
					status("HTMLを端末に保存中…");
					const saved = await replaceHtml(w, file, item?.token);
					show({ item: saved, updated: w.updated });
				}
			}
		} catch (e) {
			set(undefined);
			fail(
				e instanceof Error && e.name === "QuotaExceededError"
					? "端末の空き容量が不足しています。容量を確保して再試行してください。"
					: e instanceof Error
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
			<Front
				theme={themeOf(w.reading?.theme)}
				title={p.title}
				author={p.author}
				image={<Cover work={w} />}
			/>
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
				{!zip && item && (
					<>
						<p aria-live="polite">
							<strong>生成済み</strong>
							<br />
							生成日時　{timestamp(item.created)}
							<br />
							出力容量　{(item.size / 1000000).toFixed(2)} MB
						</p>
						{item.updated !== stored?.updated && (
							<p role="alert">
								生成後の変更は未反映です。最新の内容にするには再生成してください。
							</p>
						)}
					</>
				)}
				<button
					type="button"
					className="primary wide"
					disabled={!zip && !stored}
					onClick={() => run("generate")}
				>
					{zip
						? error
							? "再試行"
							: "作品を出力"
						: item
							? "HTMLを再生成する"
							: "HTMLを生成する"}
				</button>
				{error && <p role="alert">{error}</p>}
				<div aria-live="polite">
					{message || (result && `出力完了　${amount(result.file.size)}`)}
				</div>
				{!zip && item && (
					<>
						<button
							type="button"
							className="primary wide"
							onClick={() =>
								standalone
									? run("preview")
									: window.open(
											`./preview.html#${item.token}`,
											"_blank",
											"noopener,noreferrer",
										)
							}
						>
							{standalone ? "出力作品を開く" : "出力作品を開く ↗"}
						</button>
						<button
							type="button"
							className="wide"
							onClick={() => run("download")}
						>
							HTMLをダウンロード
						</button>
						<button
							type="button"
							className="danger wide"
							onClick={() => {
								if (
									confirm("生成済みHTMLを削除しますか？ 原稿や素材は残ります。")
								)
									run("delete");
							}}
						>
							生成済みHTMLを削除
						</button>
					</>
				)}
				{result && (
					<button
						type="button"
						className="primary wide"
						onClick={() => run("download")}
					>
						ファイルを保存
					</button>
				)}
			</fieldset>
		</section>
	);
}
