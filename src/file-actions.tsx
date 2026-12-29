import { useEffect, useState, type ReactNode } from "react";
import { loadHtml } from "./artifact";

export function exportFile(blob: Blob, title: string, format: "html" | "zip") {
	const base =
		Array.from(title.replace(/[\\/:*?"<>|]/g, "_").trim())
			.slice(0, 60)
			.join("") || "tsuzuriniwa";
	return new File([blob], `${base}.${format}`, {
		type: format === "html" ? "text/html" : "application/zip",
	});
}

export function download(file: File) {
	const a = document.createElement("a");
	a.download = file.name;
	a.href = URL.createObjectURL(file);
	try {
		document.body.append(a);
		a.click();
	} finally {
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 60000);
	}
}

function apiIssue() {
	if (typeof navigator.share !== "function")
		return "この環境では共有メニューを利用できません。";
	if (typeof navigator.canShare !== "function")
		return "この環境ではファイル共有の対応を確認できません。";
	return "";
}

function unsupported(file: File) {
	try {
		if (navigator.canShare({ files: [file] })) return "";
		// Capability probes never leave the browser. A rejected file may simply be too large.
		const probe = (name: string, type: string) =>
			navigator.canShare({ files: [new File(["test"], name, { type })] });
		const html = file.type === "text/html";
		if (probe(html ? "test.html" : "test.zip", file.type))
			return "このファイルは共有できません。容量やファイル名の制限が考えられます。";
		if (html && probe("test.zip", "application/zip"))
			return "HTML共有は非対応です。Web公開用ZIPで共有をお試しください。";
		if (probe("test.txt", "text/plain") || probe("test.png", "image/png"))
			return `${html ? "HTML" : "ZIP"}形式の共有に対応していません。`;
		return "この環境ではファイル共有を利用できません。";
	} catch {
		return "ファイル共有の対応を確認できません。";
	}
}

export function FileActions({
	children,
	file,
	token,
	stale = false,
}: {
	children: ReactNode;
	file?: File;
	token?: string;
	stale?: boolean;
}) {
	const [saved, prepare] = useState<File>();
	const [failed, fail] = useState(false);
	const [pending, wait] = useState(false);
	const [notice, report] = useState<{ text: string; error?: boolean }>();
	const issue = apiIssue();
	// Read the immutable snapshot before the gesture. The parent keys this component by token.
	useEffect(() => {
		if (!token || issue) return;
		let active = true;
		loadHtml(token)
			.then((x) => {
				if (active) prepare(exportFile(x.file, x.title, "html"));
			})
			.catch(() => {
				if (active) fail(true);
			});
		return () => {
			active = false;
		};
	}, [token, issue]);
	const ready = file ?? saved;
	const reason =
		issue ||
		(stale
			? "作品が変更されました。開き直して再出力してください。"
			: failed
				? "共有用HTMLを読み込めません。作品出力を開き直してください。"
				: ready
					? unsupported(ready)
					: "共有の準備中…");
	async function share() {
		if (!ready || pending || reason) return;
		wait(true);
		report(undefined);
		try {
			// No await or generation before this call: Safari requires transient user activation.
			await navigator.share({ files: [ready] });
			report({ text: "保存先でファイルを確認してください。" });
		} catch (e) {
			const name = e instanceof Error ? e.name : "";
			if (name === "AbortError") report({ text: "共有をキャンセルしました。" });
			else
				report({
					error: true,
					text:
						name === "NotAllowedError"
							? "共有が許可されませんでした。ビューアの権限やファイル形式を確認してください。"
							: "共有に失敗しました。再試行するか、ダウンロードをお試しください。",
				});
		} finally {
			wait(false);
		}
	}
	return (
		<>
			<div className="file-actions">
				{children}
				<button type="button" disabled={!!reason || pending} onClick={share}>
					{pending ? "共有中…" : "共有"}
				</button>
			</div>
			<small
				role={!reason && notice?.error ? "alert" : undefined}
				aria-live="polite"
			>
				{reason || notice?.text}
			</small>
		</>
	);
}
