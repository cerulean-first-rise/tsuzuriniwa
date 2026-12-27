import {
	type PointerEvent as ReactPointerEvent,
	useEffectEvent,
	useImperativeHandle,
	type Ref,
	useEffect,
	useRef,
	useState,
} from "react";
import type { Block } from "./domain";

// Only the viewport changes. No session, selection or persistence callbacks.
export type BlockNavHandle = { mark: (position: number) => void };
export function BlockNav({
	blocks,
	ref,
}: {
	blocks: Block[];
	ref: Ref<BlockNavHandle>;
}) {
	const count = blocks.length;
	const [visible, show] = useState(false);
	const [open, expand] = useState(false);
	const [position, display] = useState(1);
	const drag = useRef<{
		id: number;
		start: number;
		left: number;
		width: number;
	} | null>(null);
	const cardAt = useEffectEvent((i: number) =>
		document.getElementById(blocks[i].id),
	);
	function destination(e: ReactPointerEvent<HTMLInputElement>) {
		const d = drag.current;
		if (!d || e.pointerId !== d.id) return;
		const ratio = Math.max(0, Math.min(1, (e.clientX - d.left) / d.width));
		return 1 + Math.round(ratio * (count - 1));
	}
	const anchor = useRef<number | null>(null);
	const bar = useRef<HTMLDivElement>(null);
	useEffect(() => {
		anchor.current = null;
		let frame = 0;
		function locate() {
			frame = 0;
			if (drag.current !== null || anchor.current === scrollY) return;
			anchor.current = null;
			if (scrollY <= 0) return display(1);
			if (scrollY + innerHeight >= document.documentElement.scrollHeight - 1)
				return display(count);
			// Find the last card starting above the reading line, even for tall cards.
			let low = 0,
				high = count;
			while (low < high) {
				const mid = (low + high) >>> 1;
				const el = cardAt(mid);
				if (!el) return;
				if (el.getBoundingClientRect().top <= innerHeight * 0.4) low = mid + 1;
				else high = mid;
			}
			display(Math.max(1, low));
		}
		function schedule() {
			if (!frame) frame = requestAnimationFrame(locate);
		}
		function measure() {
			const long =
				document.body.scrollHeight - (bar.current?.offsetHeight ?? 0) >
				innerHeight + 120;
			show(long);
			if (!long) {
				expand(false);
				drag.current = null;
			}
			schedule();
		}
		// Blurring the text field on pointerdown must not reveal the bar
		// between the press and release of an underlying editor control.
		let holding: HTMLDivElement | null = null;
		function release(e?: PointerEvent) {
			if (!holding || (e && !e.isPrimary)) return;
			const el = holding;
			holding = null;
			requestAnimationFrame(() => el.style.removeProperty("visibility"));
		}
		function press(e: PointerEvent) {
			if (!e.isPrimary) return;
			const el = bar.current;
			if (
				!el ||
				!document.activeElement?.matches('textarea,input:not([type="range"])')
			)
				return;
			holding = el;
			el.style.visibility = "hidden";
		}
		const observer = new ResizeObserver(measure);
		observer.observe(document.body);
		window.addEventListener("pointerdown", press, true);
		window.addEventListener("pointerup", release, true);
		window.addEventListener("pointercancel", release, true);
		window.addEventListener("blur", reset);
		function reset() {
			release();
		}
		window.addEventListener("resize", measure);
		window.addEventListener("scroll", schedule, { passive: true });
		measure();
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			window.removeEventListener("pointerdown", press, true);
			window.removeEventListener("pointerup", release, true);
			window.removeEventListener("pointercancel", release, true);
			window.removeEventListener("blur", reset);
			release();
			window.removeEventListener("resize", measure);
			window.removeEventListener("scroll", schedule);
		};
	}, [count]);
	// An explicit destination stays current until the next vertical scroll.
	function mark(n: number) {
		anchor.current = scrollY;
		display(n);
	}
	useImperativeHandle(ref, () => ({ mark }));
	function go(n: number) {
		const card = document.getElementById(blocks[n - 1]?.id);
		if (!card) return;
		const y =
			n === 1
				? 0
				: n === count
					? document.documentElement.scrollHeight
					: scrollY + card.getBoundingClientRect().top - innerHeight * 0.4;
		window.scrollTo(0, y);
		mark(n);
	}
	if (!visible) return null;
	const value = Math.min(position, count);
	return (
		<div className="ends" ref={bar}>
			<div className="nav-line">
				<button type="button" onClick={() => go(1)}>
					先頭へ
				</button>
				<button
					type="button"
					className="nav-position"
					aria-expanded={open}
					onClick={() => expand(!open)}
				>
					{value} / {count} <span aria-hidden="true">{open ? "⌄" : "⌃"}</span>
				</button>
				<button type="button" onClick={() => go(count)}>
					末尾へ
				</button>
			</div>
			{open && (
				<input
					type="range"
					aria-label="章内のブロック番号"
					min={1}
					max={count}
					step={1}
					value={value}
					onPointerDown={(e) => {
						if (!e.isPrimary || e.button !== 0) return;
						// Keep native range keyboard controls, but use one pointer model across WebKit and Chromium.
						e.preventDefault();
						const input = e.currentTarget;
						const rect = input.getBoundingClientRect();
						input.setPointerCapture(e.pointerId);
						drag.current = {
							id: e.pointerId,
							start: value,
							left: rect.left + 12,
							width: rect.width - 24,
						};
						display(destination(e) ?? value);
					}}
					onPointerMove={(e) => {
						const n = destination(e);
						if (n !== undefined) display(n);
					}}
					onChange={(e) => {
						if (!drag.current) go(e.currentTarget.valueAsNumber);
					}}
					onPointerUp={(e) => {
						const n = destination(e);
						if (n === undefined) return;
						drag.current = null;
						go(n);
					}}
					onLostPointerCapture={(e) => {
						if (drag.current?.id !== e.pointerId) return;
						display(drag.current.start);
						drag.current = null;
					}}
				/>
			)}
		</div>
	);
}
