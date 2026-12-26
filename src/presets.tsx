import { useState } from "react";
import { id, checkPreset, type Layout, type Preset } from "./domain";
import type { Session } from "./store";

export function Presets({
	draftName,
	rememberName: setName,
	s,
	layout,
	source,
	load,
	onSaved,
}: {
	s: Session;
	draftName?: string;
	rememberName: (name: string) => void;
	layout: Layout;
	source?: Preset;
	load: (p: Preset) => boolean;
	onSaved: (key: string) => void;
}) {
	const w = s.work;
	const [selected, select] = useState(source?.id ?? w.presets[0]?.id ?? "");
	const name = draftName ?? source?.name ?? "";
	const [notice, notify] = useState("");
	const preset = w.presets.find((x) => x.id === selected);
	const mismatch =
		preset && (layout.cols !== preset.cols || layout.rows !== preset.rows);
	const canSave = !!name.trim() && layout.slots.length > 0;
	function save(update?: Preset) {
		return s.run(async () => {
			const now = Date.now();
			const next: Preset = {
				...layout,
				id: update?.id ?? id(),
				workId: w.id,
				name: name.trim(),
				createdAt: update?.createdAt ?? now,
				updatedAt: now,
			};
			checkPreset(w, next);
			await s.write({
				...w,
				presets: update
					? w.presets.map((x) => (x.id === update.id ? next : x))
					: [...w.presets, next],
			});
			select(next.id);
			setName(next.name);
			onSaved(next.id);
			notify(`「${next.name}」に${next.slots.length}件を保存しました`);
		});
	}
	return (
		<section className="presets">
			<h3>表情配置プリセット</h3>
			{preset && (
				<>
					<select
						aria-label="プリセットを選択"
						value={selected}
						onChange={(e) => {
							select(e.target.value);
							notify("");
						}}
					>
						{w.presets.map((x) => (
							<option key={x.id} value={x.id}>
								{x.name}（{x.cols}列 × {x.rows}行）
							</option>
						))}
					</select>
					<button
						type="button"
						className="primary wide"
						disabled={mismatch}
						onClick={() => {
							if (load(preset)) {
								setName(preset.name);
								notify("");
							}
						}}
					>
						プリセットを読み込む
					</button>
					{mismatch && (
						<small className="danger">画像の列・行と一致しません。</small>
					)}
				</>
			)}
			<p>
				画像上の配置　{layout.slots.length}件 ／ {layout.cols * layout.rows}マス
			</p>
			<label>
				プリセット名
				<input
					value={name}
					placeholder="例：基本の表情"
					onChange={(e) => {
						setName(e.target.value);
						notify("");
					}}
				/>
			</label>
			<div className="row">
				{source && (
					<button
						type="button"
						disabled={!canSave}
						className="primary"
						onClick={() => save(source)}
					>
						「{source.name}」を更新
					</button>
				)}
				<button
					type="button"
					disabled={!canSave || source?.name === name.trim()}
					className="primary"
					onClick={() => save()}
				>
					{source ? "別名で保存" : "プリセットを保存"}
				</button>
			</div>
			<small>
				画像の各マスで編集します。配置の保存では表情は登録されません。
			</small>
			{notice && <small aria-live="polite">{notice}</small>}
		</section>
	);
}
