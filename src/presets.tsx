import { useState } from "react";
import {
	type Layout,
	checkPreset,
	id,
	type ImageInfo,
	type Preset,
	type PresetSlot,
} from "./domain";
import type { Session } from "./store";

function namesOf(p: Layout) {
	const lines: string[] = [];
	for (const slot of p.slots)
		lines[slot.row * p.cols + slot.column] = slot.name;
	return lines.join("\n");
}

function Draft({
	s,
	source,
	initial,
	image,
	done,
	cancel,
}: {
	s: Session;
	source?: Preset;
	initial?: Layout;
	image?: ImageInfo;
	done: (key: string) => void;
	cancel: () => void;
}) {
	const w = s.work;
	const [snapshot] = useState(() =>
		!source && initial?.slots.length ? initial : undefined,
	);
	const [name, setName] = useState(source?.name ?? ""),
		[cols, setCols] = useState(String(source?.cols ?? image?.cols ?? 4)),
		[rows, setRows] = useState(String(source?.rows ?? image?.rows ?? 2)),
		[text, setText] = useState(source ? namesOf(source) : ""),
		[tags, setTags] = useState<Record<number, string>>(() =>
			Object.fromEntries(
				source?.slots.map((x) => [
					x.row * source.cols + x.column,
					x.category,
				]) ?? [],
			),
		);
	const width = Number(cols),
		height = Number(rows);
	const slots: PresetSlot[] = [];
	text.split("\n").forEach((line, i) => {
		if (line.trim())
			slots.push({
				column: i % width,
				row: Math.floor(i / width),
				name: line.trim(),
				category: tags[i] ?? "",
			});
	});
	const categories = w.categories.filter((c) => c.type === "表情");
	const valid =
		Number.isSafeInteger(width) &&
		width > 0 &&
		Number.isSafeInteger(height) &&
		height > 0;
	function save() {
		const now = Date.now();
		const preset: Preset = {
			id: source?.id ?? id(),
			workId: w.id,
			name: name.trim(),
			cols: snapshot?.cols ?? width,
			rows: snapshot?.rows ?? height,
			slots: snapshot?.slots ?? slots,
			createdAt: source?.createdAt ?? now,
			updatedAt: now,
		};
		checkPreset(w, preset);
		return s
			.write({
				...w,
				presets: source
					? w.presets.map((p) => (p.id === source.id ? preset : p))
					: [...w.presets, preset],
			})
			.then(() => done(preset.id));
	}
	return (
		<>
			<label>
				プリセット名
				<input
					value={name}
					onChange={(e) => setName(e.target.value)}
					placeholder="例：基本の表情"
				/>
			</label>
			{snapshot ? (
				<p>
					{snapshot.cols}列 × {snapshot.rows}行・{snapshot.slots.length}件<br />
					{snapshot.slots.map((x) => x.name).join("、")}
				</p>
			) : (
				<>
					<div className="row">
						<label>
							プリセットの列
							<input
								type="number"
								min="1"
								inputMode="numeric"
								value={cols}
								onChange={(e) => setCols(e.target.value)}
							/>
						</label>
						<label>
							プリセットの行
							<input
								type="number"
								min="1"
								inputMode="numeric"
								value={rows}
								onChange={(e) => setRows(e.target.value)}
							/>
						</label>
					</div>
					<label>
						表情名一覧
						<textarea
							aria-label="表情名一覧"
							rows={8}
							value={text}
							placeholder={"通常\n笑顔\n驚き\n照れ"}
							onChange={(e) => setText(e.target.value)}
						/>
					</label>
					<small>
						左上から右へ1マス1行。空行は未使用です。カテゴリはマスごとに保持します。
					</small>
					{valid && (
						<>
							<b>
								{slots.length}件 ／ {width * height}マス
							</b>
							{slots.map((slot) => {
								const n = slot.row * width + slot.column;
								return (
									<label key={n} className="slot">
										<span>
											<small>
												{slot.row >= height
													? "範囲外"
													: `${slot.row + 1}行 ${slot.column + 1}列`}
											</small>
											{slot.name}
										</span>
										<select
											aria-label={`${n + 1}番のカテゴリ`}
											value={slot.category}
											onChange={(e) =>
												setTags({ ...tags, [n]: e.target.value })
											}
										>
											<option value="">未分類</option>
											{categories.map((c) => (
												<option key={c.id} value={c.id}>
													{c.name}
												</option>
											))}
										</select>
									</label>
								);
							})}
						</>
					)}
				</>
			)}
			<div className="row">
				<button type="button" onClick={cancel}>
					キャンセル
				</button>
				<button type="button" className="primary" onClick={() => s.run(save)}>
					プリセットを保存
				</button>
			</div>
		</>
	);
}

export function Presets({
	s,
	image,
	person,
	layout,
	load,
}: {
	s: Session;
	image?: ImageInfo;
	person: string;
	layout?: Layout;
	load: (p: Preset) => boolean;
}) {
	const w = s.work;
	const [key, select] = useState(w.presets[0]?.id ?? ""),
		[mode, edit] = useState<"new" | "edit">();
	const preset = w.presets.find((x) => x.id === key);
	const target = w.people.find((x) => x.id === person);
	const [notice, setNotice] = useState<{
		text: string;
		person: string;
		image?: string;
	}>();
	function notify(text: string) {
		setNotice({ text, person, image: image?.id });
	}
	const message =
		notice?.person === person && notice.image === image?.id ? notice.text : "";
	const mismatch =
		image &&
		preset &&
		(image.cols !== preset.cols || image.rows !== preset.rows);
	return (
		<section className="presets">
			<h3>表情配置プリセット</h3>
			{mode ? (
				<Draft
					s={s}
					image={image}
					source={mode === "edit" ? preset : undefined}
					initial={layout}
					cancel={() => edit(undefined)}
					done={(value) => {
						select(value);
						edit(undefined);
						notify("プリセットを保存しました");
					}}
				/>
			) : (
				<>
					{preset && (
						<select
							aria-label="プリセットを選択"
							value={key}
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
					)}
					<div className="row">
						<button type="button" onClick={() => edit("new")}>
							{layout?.slots.length
								? "この配置をプリセットに保存"
								: "＋ プリセット作成"}
						</button>
						{preset && (
							<button type="button" onClick={() => edit("edit")}>
								配置を編集
							</button>
						)}
					</div>
					{preset && (
						<>
							<ol
								className="layout-preview"
								style={{
									gridTemplateColumns: `repeat(${Math.min(preset.cols, 4)},minmax(0,1fr))`,
								}}
							>
								{preset.slots.map((x) => (
									<li
										key={x.row * preset.cols + x.column}
										style={
											preset.cols <= 4
												? { gridColumn: x.column + 1 }
												: undefined
										}
									>
										<small>
											{x.row + 1}行{x.column + 1}列
										</small>
										{x.name}
									</li>
								))}
							</ol>
							{mismatch ? (
								<small className="danger">
									元画像は{image.cols}列 × {image.rows}
									行です。列・行が一致しません。
								</small>
							) : image && target ? (
								<small>
									{w.images.indexOf(image) + 1}. {image.name} → {target.name}
								</small>
							) : (
								<small>人物と元画像を選ぶと表情を登録できます。</small>
							)}
							<button
								type="button"
								className="primary wide"
								disabled={!image || mismatch}
								onClick={() => {
									if (load(preset)) notify("");
								}}
							>
								プリセットを読み込む
							</button>
						</>
					)}
					{message && <small aria-live="polite">{message}</small>}
				</>
			)}
		</section>
	);
}
