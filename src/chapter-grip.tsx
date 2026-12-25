import {
	useEffect,
	useRef,
	useState,
	type PointerEvent as StartEvent,
} from "react";
import type { Session } from "./store";

export function ChapterGrip({
	s,
	index,
	locked,
}: {
	s: Session;
	index: number;
	locked: boolean;
}) {
	const cancel = useRef<() => void>(() => {});
	const [target, setTarget] = useState<number>();
	const chapters = s.work.chapters;
	const chapter = chapters[index];
	useEffect(() => {
		if (locked || s.work.chapters !== chapters) cancel.current();
		return () => cancel.current();
	}, [s, chapters, locked]);
	function start(event: StartEvent<HTMLButtonElement>) {
		if (!event.isPrimary || event.button !== 0 || s.busy) return;
		const grip = event.currentTarget;
		const source = grip.closest<HTMLElement>(".chapter-card");
		if (!source?.parentElement) return;
		const others = Array.from(
			source.parentElement.querySelectorAll<HTMLElement>(".chapter-card"),
		).filter((c) => c !== source);
		const { pointerId, clientY: startY } = event;
		grip.setPointerCapture(pointerId);
		let y = startY,
			frame = 0,
			to = index,
			active = false;
		let marker: HTMLElement | undefined;
		function update() {
			// Count cards above the pointer with the dragged chapter omitted.
			const below = others.findIndex((card) => {
				const rect = card.getBoundingClientRect();
				return y < rect.top + rect.height / 2;
			});
			to = below < 0 ? others.length : below;
			if (marker) delete marker.dataset.insert;
			marker = others[to] ?? others[to - 1];
			marker.dataset.insert = others[to] ? "before" : "after";
			setTarget(to);
		}
		function scroll() {
			const edge = 80;
			const distance =
				y < edge ? y - edge : Math.max(0, y - innerHeight + edge);
			if (!distance) return;
			const old = scrollY;
			window.scrollBy(0, Math.max(-16, Math.min(16, distance / 4)));
			if (old !== scrollY) {
				update();
				frame = requestAnimationFrame(scroll);
			}
		}
		function move(e: PointerEvent) {
			if (e.pointerId !== pointerId) return;
			y = e.clientY;
			if (!active && Math.abs(y - startY) < 6) return;
			active = true;
			source?.classList.add("dragging");
			update();
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(scroll);
		}
		function stop() {
			cancelAnimationFrame(frame);
			source?.classList.remove("dragging");
			if (marker) delete marker.dataset.insert;
			setTarget(undefined);
			grip.removeEventListener("pointermove", move);
			grip.removeEventListener("pointerup", finish);
			grip.removeEventListener("pointercancel", abort);
			grip.removeEventListener("lostpointercapture", abort);
			window.removeEventListener("blur", stop);
			window.removeEventListener("keydown", onKey);
			document.removeEventListener("visibilitychange", stop);
			if (grip.hasPointerCapture(pointerId))
				grip.releasePointerCapture(pointerId);
			cancel.current = () => {};
		}
		function onKey(e: KeyboardEvent) {
			if (e.key === "Escape") stop();
		}
		function abort(e: PointerEvent) {
			if (e.pointerId === pointerId) stop();
		}
		function finish(e: PointerEvent) {
			if (e.pointerId !== pointerId) return;
			if (active) {
				y = e.clientY;
				update();
			}
			stop();
			if (active && to !== index && s.work.chapters === chapters)
				void s.run(() => s.reorder(chapter.id, to));
		}
		cancel.current = stop;
		grip.addEventListener("pointermove", move);
		grip.addEventListener("pointerup", finish);
		grip.addEventListener("pointercancel", abort);
		grip.addEventListener("lostpointercapture", abort);
		window.addEventListener("blur", stop);
		window.addEventListener("keydown", onKey);
		document.addEventListener("visibilitychange", stop);
	}
	return (
		<>
			<button
				type="button"
				className="chapter-grip"
				aria-label="章を並べ替え"
				disabled={locked || chapters.length < 2}
				onPointerDown={start}
				onContextMenu={(e) => e.preventDefault()}
				onClick={(e) => {
					if (e.detail === 0) {
						const menu =
							e.currentTarget.parentElement?.querySelector("details");
						if (menu) menu.open = true;
					}
				}}
			>
				⠿
			</button>
			{target !== undefined && (
				<div className="chapter-drop">
					移動先 {target + 1} / {chapters.length}　「{chapter.name}」
				</div>
			)}
		</>
	);
}
