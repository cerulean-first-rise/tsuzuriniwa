import "./style.css";
import "./local.css";
import { localFile } from "./local-files";
import "./main";

const css = document.getElementById("local-style");
if (css) {
	const sheet = document.createElement("style");
	sheet.textContent = (css.textContent ?? "").replace(
		/\/fonts\/[\w.-]+\.woff2/g,
		localFile,
	);
	css.replaceWith(sheet);
}
