import type { ReactNode } from "react";
import { parse } from "./domain";
export function Text({ raw }: { raw: string }) {
	return (
		<span className="text">
			{parse(raw).map((t) =>
				t.reading ? (
					<ruby key={t.start}>
						{t.text}
						<rt>{t.reading}</rt>
					</ruby>
				) : t.dots ? (
					<span className="dots" key={t.start}>
						{t.text}
					</span>
				) : (
					t.text
				),
			)}
		</span>
	);
}
export function StoryBody({
	portrait,
	name,
	children,
}: {
	portrait?: ReactNode;
	name?: string;
	children: ReactNode;
}) {
	return (
		<span className="story reading">
			{portrait}
			<span>
				{name && <b className="name">{name}</b>}
				{children}
			</span>
		</span>
	);
}

export function Front({
	theme,
	title,
	author,
	image,
	children,
}: {
	theme?: import("./themes").Theme;
	title: string;
	author: string;
	image?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<div className="front" data-theme={theme}>
			{image}
			<h1>{title}</h1>
			{author.trim() && <p>{author}</p>}
			{children}
		</div>
	);
}
