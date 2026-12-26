import type { Session } from "./store";
import { Story } from "./pages";
import { defaultReading, minSize, maxSize, type Reading } from "./domain";

const families = { mincho: "綴り庭明朝", gothic: "綴り庭ゴシック" };
export function readingStyle({ font, size }: Reading = defaultReading) {
	return {
		"--reading-font": `"${families[font]}", ${font === "mincho" ? "serif" : "sans-serif"}`,
		"--reading-size": `${size}px`,
	};
}

// Load both local ranges before changing a work's layout, independently of its text.
export async function loadReading({ font, size }: Reading = defaultReading) {
	try {
		const faces = await document.fonts.load(
			`400 ${size}px "${families[font]}"`,
			"庭A",
		);
		return faces.length >= 2;
	} catch {
		return false;
	}
}

const sample = {
	dialogue: null,
	rawText:
		"　風が吹くと、庭の｜木漏《こも》れ日がゆっくりと揺れた。\n「もう少し、ここで《《待とう》》か。」",
};

export function Settings({
	s,
	loaded,
}: {
	s: Session;
	loaded: (ok: boolean) => void;
}) {
	const current = s.work.reading ?? defaultReading;
	function save(next: Reading) {
		if (current.font === next.font && current.size === next.size) return;
		void s.run(async () => {
			const ok = await loadReading(next);
			await s.write({ ...s.work, reading: next });
			loaded(ok);
		});
	}
	return (
		<section className="reading-settings">
			<h1>作品設定</h1>
			<div className="card">
				<fieldset className="font-options">
					<legend>本文フォント</legend>
					{(["mincho", "gothic"] as const).map((font) => (
						<button
							type="button"
							key={font}
							aria-pressed={current.font === font}
							onClick={() => save({ ...current, font })}
						>
							{font === "mincho" ? "明朝体" : "ゴシック体"}
						</button>
					))}
				</fieldset>
				<label>
					文字サイズ
					<select
						value={current.size}
						onChange={(e) => save({ ...current, size: Number(e.target.value) })}
					>
						{Array.from(
							{ length: maxSize - minSize + 1 },
							(_, i) => i + minSize,
						).map((size) => (
							<option key={size} value={size}>
								{size}px
							</option>
						))}
					</select>
				</label>
				<label>
					<input
						type="checkbox"
						checked={s.work.show}
						onChange={() =>
							s.run(() => s.write({ ...s.work, show: !s.work.show }))
						}
					/>
					読者に名前を表示
				</label>
			</div>
			<small>本文プレビュー</small>
			<div className="reading-example">
				<Story s={s} b={sample} />
			</div>
		</section>
	);
}
