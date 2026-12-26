import { useState, useEffect } from "react";
import {
	estimate,
	amount,
	limits,
	level,
	percent,
	type Capacity,
} from "./capacity";
import { capacities } from "./store";
import type { Work } from "./domain";

export function useCapacity(items?: Work[]) {
	const [cache, set] = useState<Map<string, Capacity>>();
	useEffect(() => {
		let active = true;
		set(undefined);
		if (items?.length)
			capacities(items)
				.then((values) => {
					if (active) set(values);
				})
				.catch(() => {
					if (active) set(new Map());
				});
		return () => {
			active = false;
		};
	}, [items]);
	return cache;
}
export function Meter({
	items,
	cache,
	work,
}: {
	items: Work[];
	cache?: Map<string, Capacity>;
	work?: Work;
}) {
	const label = work ? "バックアップ概算" : "全作品一括のバックアップ概算";
	if (!cache) return <small>{label}を計算中…</small>;
	const entry = work && cache.get(work.id);
	if (work ? !entry : cache.size !== items.length)
		return (
			<small className="danger">
				{label}を取得できません。元画像と空き容量をご確認ください。
			</small>
		);
	const { zip, images, json, warnings } = estimate(
		entry ? [entry] : Array.from(cache.values()),
		!work,
	);
	const severity = warnings[0]?.severity ?? 0;
	return (
		<section className="capacity" data-level={severity} aria-label={label}>
			<div>
				<strong>
					{label}　{amount(zip)}
				</strong>
			</div>
			<progress
				data-level={level(zip, limits.zip)}
				max={limits.zip}
				value={Math.min(limits.zip, zip)}
				aria-label={`${label}の使用率`}
			/>
			<div className="capacity-ratio">
				64 MiB の{" "}
				{zip < limits.zip / 1000 ? "0.1%未満" : percent(zip, limits.zip)}
			</div>
			<div className="capacity-parts">
				<span>画像 {amount(images)}</span>
				<span>本文・設定等のJSON {amount(json)}</span>
			</div>
			{warnings.map((w) => (
				<div key={w.name} className="limit" data-level={w.severity}>
					<strong>
						{w.severity === 1
							? "△ 注意"
							: w.severity === 2
								? "⚠ 警告"
								: "⚠ 上限に到達"}
					</strong>
					<span>
						{w.name} {w.percent}
					</span>
				</div>
			))}
			{severity === 3 && (
				<strong className="danger">
					{work ? "この作品を" : "全作品を一括で"}
					バックアップできない可能性があります。
				</strong>
			)}
			{!work && (
				<small>
					IndexedDBの使用量とは異なります。可否はZIP作成時に判定します。編集・画像登録は続けられます。
				</small>
			)}
		</section>
	);
}
