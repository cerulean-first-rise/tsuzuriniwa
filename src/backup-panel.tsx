import { standalone } from "./local-files";
import { useRef, useState, useEffect } from "react";
import type { Work } from "./domain";
import { backup, restore } from "./backup";

export function BackupPanel({
	items,
	wait,
	add,
}: {
	items: Work[];
	wait: (v: boolean) => void;
	add: (works: Work[]) => void;
}) {
	const [target, select] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const [file, choose] = useState<File>();
	const [url, setUrl] = useState("");
	const [restoring, setRestoring] = useState(false);
	const [message, status] = useState("");
	const [error, fail] = useState("");
	useEffect(
		() => () => {
			if (url) URL.revokeObjectURL(url);
		},
		[url],
	);
	function clear() {
		fail("");
		status("");
		setUrl("");
	}
	async function run(source?: File) {
		clear();
		wait(true);
		setRestoring(!!source);
		status(source ? "ZIPを検証・復元しています…" : "ZIPを作成しています…");
		try {
			if (source) {
				const added = await restore(source);
				add(added);
				choose(undefined);
				if (input.current) input.current.value = "";
				status(
					`${added.length}作品を新しく追加しました。既存作品はそのままです。`,
				);
			} else {
				setUrl(URL.createObjectURL(await backup(target)));
				status("ZIPを作成しました。下のボタンから端末に保存してください。");
			}
		} catch (e) {
			status("");
			fail(
				(source ? "復元失敗（追加なし）" : "作成失敗") +
					"　" +
					(e instanceof Error ? e.message : "処理できませんでした"),
			);
		} finally {
			wait(false);
		}
	}
	const notice = (
		<>
			<div role="status">{message}</div>
			{error && <p role="alert">{error}</p>}
		</>
	);
	return (
		<details className="card">
			<summary>バックアップ・復元</summary>
			<p>
				端末内で処理します。ZIPは64 MiBまで、元画像は1枚あたり16
				MiB・2400万画素までです。
			</p>
			{!!items.length && (
				<>
					<label>
						バックアップ対象
						<select
							value={target}
							onChange={(e) => {
								clear();
								select(e.target.value);
							}}
						>
							<option value="">全作品（{items.length}作品）</option>
							{items.map((w, i) => (
								<option key={w.id} value={w.id}>
									{i + 1}. {w.title}（
									{new Date(w.updated).toLocaleString("ja-JP")}）
								</option>
							))}
						</select>
					</label>
					<button type="button" className="primary wide" onClick={() => run()}>
						ZIPを作成
					</button>
				</>
			)}
			{!restoring && notice}
			{url && (
				<>
					<button
						type="button"
						className="primary wide"
						onClick={() => {
							const a = document.createElement("a");
							a.href = url;
							a.download = `tsuzuriniwa-${Date.now()}.zip`;
							document.body.append(a);
							a.click();
							a.remove();
						}}
					>
						ZIPを保存
					</button>
					<small>
						{standalone
							? "「ファイル」でZIPを確認してください。保存できない場合は、このビューアでの制作を始めないでください。"
							: "Safariでダウンロード後、「ファイル」でZIPを確認してください。端末内だけに保存する場合は、先にダウンロード先を「このiPhone内」に設定してください。"}
					</small>
				</>
			)}
			<hr />
			<label>
				復元するZIP
				<input
					type="file"
					ref={input}
					accept=".zip,application/zip,application/x-zip-compressed"
					onChange={(e) => {
						clear();
						choose(e.target.files?.[0]);
					}}
				/>
			</label>
			<small>同名でも上書きせず、ZIP内の全作品を追加します。</small>
			<button
				type="button"
				disabled={!file}
				className="primary wide"
				onClick={() => run(file)}
			>
				新しい作品として復元
			</button>
			{restoring && notice}
		</details>
	);
}
