import { themes, themeNames, themeOf } from "./themes";
import { localFile } from "./local-files";
import { useEffect, useState } from "react";
import type { Session } from "./store";
import { StoryBody, Text } from "./story";
import { PublicSettings } from "./public-settings";
import {
	defaultReading,
	minSize,
	maxSize,
	type Reading,
	type Work,
} from "./domain";

const families = { mincho: "綴り庭明朝", gothic: "綴り庭ゴシック" };
type FontState = "loading" | "ready" | "failed" | "timeout";
const timeoutMs = 5000;

export function readingStyle(
	{ font, size }: Reading = defaultReading,
	state: FontState,
) {
	const fallback = font === "mincho" ? "serif" : "sans-serif";
	return {
		"--reading-font":
			state === "ready" ? `"${families[font]}", ${fallback}` : fallback,
		"--reading-size": `${size}px`,
	};
}

// These are fixed weight WOFF2 files. Changing size does not require another request.
async function loadReading(font: Reading["font"]): Promise<FontState> {
	try {
		const faces = await document.fonts.load(
			`400 1em "${families[font]}"`,
			"庭A",
		);
		return faces.length >= 2 ? "ready" : "failed";
	} catch {
		return "failed";
	}
}

export function useReadingFont(work?: Work): FontState {
	const id = work?.id;
	const font = (work?.reading ?? defaultReading).font;
	const [result, setResult] = useState<{
		id: string;
		font: Reading["font"];
		state: FontState;
	}>();
	useEffect(() => {
		setResult(undefined);
		if (!id) return;
		// FontFaceSet.load cannot be aborted. Only this attempt may update presentation.
		let active = true;
		const finish = (state: FontState) => {
			if (!active) return;
			active = false;
			clearTimeout(timer);
			setResult({ id, font, state });
		};
		const timer = setTimeout(() => finish("timeout"), timeoutMs);
		void loadReading(font).then(finish);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [id, font]);
	return result && result.id === id && result.font === font
		? result.state
		: "loading";
}

export function Settings({
	s,
	loading,
	lock,
}: {
	s: Session;
	loading: boolean;
	lock: (v: boolean) => void;
}) {
	const current = s.work.reading ?? defaultReading;
	function save(next: Reading) {
		if (
			current.font === next.font &&
			current.size === next.size &&
			themeOf(current.theme) === themeOf(next.theme)
		)
			return;
		void s.run(() => s.write({ ...s.work, reading: next }));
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
				<fieldset className="font-options theme-options">
					<legend>配色テーマ</legend>
					{themes.map((theme) => {
						const selected = themeOf(current.theme) === theme;
						return (
							<button
								key={theme}
								type="button"
								aria-pressed={selected}
								onClick={() =>
									save({
										font: current.font,
										size: current.size,
										...(theme === "standard" ? {} : { theme }),
									})
								}
							>
								<span
									className="theme-sample"
									data-theme={theme}
									aria-hidden="true"
								>
									{selected ? "✓" : "あ"}
								</span>
								{themeNames[theme]}
							</button>
						);
					})}
				</fieldset>
			</div>
			<small>本文プレビュー{loading && "（書体を読み込み中）"}</small>
			<div className="reading-example" data-theme={themeOf(current.theme)}>
				<small>地の文</small>
				<StoryBody>
					<Text raw="　風が吹くと、庭の｜木漏《こも》れ日が《《ゆっくり》》と揺れた。" />
				</StoryBody>
				<small>会話</small>
				<StoryBody
					name={s.work.show ? "ミリア" : undefined}
					portrait={
						<span className="portrait">
							<img
								src={localFile("/sample-portrait.webp")}
								width="240"
								height="240"
								alt="サンプル顔グラ"
							/>
						</span>
					}
				>
					<Text raw="「もう少し、ここで《《待とう》》か。｜夕暮《ゆうぐ》れの庭もきれいだよ」" />
				</StoryBody>
			</div>
			<PublicSettings s={s} lock={lock} />
		</section>
	);
}
