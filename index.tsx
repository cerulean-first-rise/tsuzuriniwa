import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Dexie from "dexie";
import { valid } from "./check";

const db = new Dexie("phase0-dummy-only");
db.version(1).stores({ probes: "" });
const probes = db.table<string, string>("probes");

function Probe() {
	const [value, setValue] = useState("");
	const [message, setMessage] = useState("読み込み中…");
	const [busy, setBusy] = useState(true);
	useEffect(() => {
		probes
			.get("sample")
			.then((saved) => {
				if (saved === undefined) setMessage("まだ保存していません");
				else if (valid(saved)) {
					setValue(saved);
					setMessage("保存データを復元しました");
				} else throw Error();
				setBusy(false);
			})
			.catch(() => setMessage("読み込み失敗。再読み込みしてください"));
	}, []);
	async function save() {
		setBusy(true);
		try {
			const next =
				"テスト " +
				crypto
					.getRandomValues(new Uint32Array(1))[0]
					.toString(16)
					.padStart(8, "0");
			await probes.put(next, "sample");
			setValue(next);
			setMessage("保存しました");
		} catch {
			setMessage("保存失敗。もう一度お試しください");
		} finally {
			setBusy(false);
		}
	}
	return (
		<>
			<header>
				PHASE 00 <span>● 接続成功</span>
			</header>
			<h1>接続・保存テスト</h1>
			保存後に再読み込みして、同じテスト番号が表示されるか確認してください。
			<section aria-live="polite">
				<small className={message.includes("失敗") ? "danger" : undefined}>
					{message}
				</small>
				<strong>{value || "番号なし"}</strong>
				<button
					className="primary"
					type="button"
					disabled={busy}
					onClick={save}
				>
					ダミーデータを保存
				</button>
				<button type="button" onClick={() => location.reload()}>
					再読み込み
				</button>
			</section>
			<small>
				保存先はこのブラウザの IndexedDB
				です。保存を押すたびに新しい番号に更新します。
			</small>
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<Probe />);
