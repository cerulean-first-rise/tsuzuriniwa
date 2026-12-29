import { loadHtml } from "./artifact";
import { previewFrame } from "./preview-frame";

async function open() {
	const item = await loadHtml(location.hash.slice(1));
	document.title = item.title;
	document.body.replaceChildren(previewFrame(item).frame);
}
open().catch(() => {
	document.body.textContent =
		"生成済みHTMLを開けません。作品出力画面から開き直してください。";
});
