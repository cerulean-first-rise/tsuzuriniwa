import { useRef, useState, useEffect } from "react";
import type { Work } from "./domain";
import { copyWork } from "./copy-work";

export function CopyDialog({
	source,
	close,
}: {
	source: Work;
	close: (work?: Work) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const running = useRef(false);
	const [title, name] = useState(`${source.title}（コピー）`);
	const [materials, choose] = useState(false);
	const [status, report] = useState("");
	const [error, fail] = useState("");
	useEffect(() => {
		dialog.current?.showModal();
	}, []);
	async function submit() {
		if (running.current || !title.trim()) return;
		running.current = true;
		fail("");
		report("コピー中…");
		try {
			const result = await copyWork(
				source.id,
				title,
				materials,
				(done, total) => {
					if (total) report(`コピー中… 画像 ${done} / ${total}枚`);
				},
			);
			close(result);
		} catch (e) {
			running.current = false;
			report("");
			fail(
				"コピー失敗（追加なし）　" +
					(e instanceof Error ? e.message : "空き容量を確認してください。"),
			);
		}
	}
	return (
		<dialog
			className="work-copy"
			aria-labelledby="copy-heading"
			ref={dialog}
			onCancel={(e) => {
				e.preventDefault();
				if (!running.current) close();
			}}
		>
			<h2 id="copy-heading">作品をコピー</h2>
			<small>コピー元</small>
			<strong>{source.title}</strong>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				<fieldset disabled={!!status}>
					<label>
						コピー先の作品名
						<input value={title} onChange={(e) => name(e.target.value)} />
					</label>
					<fieldset>
						<legend>コピー方法</legend>
						<label>
							<input
								type="radio"
								name="mode"
								checked={!materials}
								onChange={() => choose(false)}
							/>
							すべてコピー
						</label>
						<small>章・本文とすべての素材・設定を引き継ぎます。</small>
						<label>
							<input
								type="radio"
								name="mode"
								checked={materials}
								onChange={() => choose(true)}
							/>
							素材・設定のみコピー
						</label>
						<small>
							人物・画像・表情・カテゴリ・プリセットと作品設定を引き継ぎ、空の章から始めます。
						</small>
					</fieldset>
					{status && <p role="status">{status}</p>}
					{error && (
						<p className="danger" role="alert">
							{error}
						</p>
					)}
					<button
						className="primary wide"
						type="submit"
						disabled={!title.trim()}
					>
						コピーを作成
					</button>
					<button className="wide" type="button" onClick={() => close()}>
						キャンセル
					</button>
				</fieldset>
			</form>
		</dialog>
	);
}
