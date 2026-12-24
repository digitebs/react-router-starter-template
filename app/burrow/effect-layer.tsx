import { type CSSProperties, type ReactNode, memo } from "react";
import type { Effect, EffectKind } from "./effects";
import { COLS } from "./game";

/** Bits thrown out from the middle of the tile; distances are in tiles. */
const BURSTS: Record<
	EffectKind,
	{ count: number; reach: number; size: number; colours: string[]; ring?: string }
> = {
	seed: { count: 3, reach: 0.6, size: 0.06, colours: ["#f0d9a8"] },
	puffball: {
		count: 14,
		reach: 2.4,
		size: 0.14,
		colours: ["#5eead4", "#ccfbf1"],
		ring: "#5eead4",
	},
	bonus: { count: 8, reach: 1.3, size: 0.1, colours: ["#fb923c", "#4ade80"] },
	knock: {
		count: 10,
		reach: 1.6,
		size: 0.11,
		colours: ["#fef08a", "#ffffff"],
		ring: "#fef08a",
	},
	caught: {
		count: 12,
		reach: 1.8,
		size: 0.12,
		colours: ["#f472b6", "#94a3b8"],
		ring: "#f472b6",
	},
	cleared: {
		count: 28,
		reach: 7,
		size: 0.17,
		colours: ["#f0d9a8", "#4ade80", "#fb923c", "#5eead4"],
		ring: "#f0d9a8",
	},
	life: {
		count: 12,
		reach: 2,
		size: 0.12,
		colours: ["#f472b6", "#fbcfe8"],
		ring: "#f472b6",
	},
};

/** Plays the current effects. Goes inside the board's SVG, above everything. */
export const EffectLayer = memo(function EffectLayer({
	effects,
}: {
	effects: Effect[];
}) {
	return (
		<g pointerEvents="none">
			{effects.map(({ key, kind, at, points, label }) => (
				<g
					key={key}
					transform={`translate(${(at % COLS) + 0.5} ${Math.floor(at / COLS) + 0.5})`}
				>
					<Burst kind={kind} turn={at} />
					{points && <FloatingText>+{points}</FloatingText>}
					{label && (
						// Higher up, so it stays clear of points shown at once.
						<g transform={`translate(0 ${points ? -1.1 : 0})`}>
							<FloatingText>{label}</FloatingText>
						</g>
					)}
				</g>
			))}
		</g>
	);
});

function FloatingText({ children }: { children: ReactNode }) {
	return (
		<text
			className="animate-float-up motion-reduce:animate-none"
			textAnchor="middle"
			dominantBaseline="central"
			fontSize={0.95}
			fontWeight={800}
			fill="#ffffff"
			stroke="#1c0f05"
			strokeWidth={0.2}
			paintOrder="stroke"
		>
			{children}
		</text>
	);
}

function Burst({ kind, turn }: { kind: EffectKind; turn: number }) {
	const { count, reach, size, colours, ring } = BURSTS[kind];
	return (
		<g className="motion-reduce:hidden">
			{ring && (
				<circle
					className="animate-ripple"
					r={reach * 0.8}
					fill="none"
					stroke={ring}
					strokeWidth={0.14}
				/>
			)}
			{Array.from({ length: count }, (_, i) => {
				// Evenly spread, turned a little per tile so bursts don't all match.
				const angle = ((i + (turn % 7) / 7) / count) * 2 * Math.PI;
				const distance = reach * (i % 2 === 0 ? 1 : 0.65);
				const target = {
					"--fling-x": `${(Math.cos(angle) * distance).toFixed(2)}px`,
					"--fling-y": `${(Math.sin(angle) * distance).toFixed(2)}px`,
				} as CSSProperties;
				return (
					<circle
						key={i}
						className="animate-fling"
						style={target}
						r={size}
						fill={colours[i % colours.length]}
					/>
				);
			})}
		</g>
	);
}
