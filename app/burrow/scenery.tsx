import { memo, useId } from "react";
import { COLS, NEST, ROWS, initialGame } from "./game";

/**
 * Width of a tunnel in tiles. Parallel tunnels are two tiles apart, so the
 * walls between them get what is left of 2.
 */
const ROAD = 1.4;
const WALL = 2 - ROAD;
/** Width of the darker line round each wall. */
const EDGE = 0.05;
/** Radius of the inside corners of walls. */
const FILLET = 0.4;
/** Trimmed off each side of the board, so the border is as thin as the walls. */
export const TRIM = ROAD / 2 - 0.5;
/** Room above the board for the grass to grow into. */
export const SKY = 0.4;

type Soil = {
	floor: string;
	/** Marks on the floor, faint enough not to be taken for seeds. */
	print: string;
	edge: string;
	wall: string;
	/** Where light catches the top of the walls. */
	light: string;
	nest: string;
	stoneLight: string;
};

/** The deeper the level, the stranger the soil: a new one every two levels. */
const SOILS: Soil[] = [
	{
		floor: "#2a1608",
		print: "#482a14",
		edge: "#5b3313",
		wall: "#7c4a21",
		light: "#a86c38",
		nest: "#4a5a2a",
		stoneLight: "#a8a29e",
	},
	{
		floor: "#2b0f0b",
		print: "#4d2018",
		edge: "#66261a",
		wall: "#96432c",
		light: "#c76d4c",
		nest: "#5c4a1e",
		stoneLight: "#b09c95",
	},
	{
		floor: "#131c0d",
		print: "#28361c",
		edge: "#32441f",
		wall: "#4e6a31",
		light: "#7b9b50",
		nest: "#5a4322",
		stoneLight: "#96a18c",
	},
	{
		floor: "#0c1427",
		print: "#1d2b4a",
		edge: "#233d66",
		wall: "#365e96",
		light: "#74a5dc",
		nest: "#3f3a72",
		stoneLight: "#a5b8dc",
	},
];

/** After the last soil, they come round again. */
export const soilFor = (level: number) =>
	SOILS[Math.floor((level - 1) / 2) % SOILS.length];

// All of this is memoised because the game re-renders on every tick.

const NEST_PATH = `M${NEST.left + 0.5} ${NEST.y + 0.5}H${NEST.right + 0.5}`;
/** From the nest to the edge of the tunnel above it. */
const GATE_PATH = `M${COLS / 2} ${NEST.y + 0.5}V${NEST.y - 0.5 - WALL / 2}`;

type TileTest = (x: number, y: number) => boolean;

const wallTest =
	(open: boolean[]): TileTest =>
	(x, y) =>
		x >= 0 && x < COLS && y >= 0 && y < ROWS && !open[y * COLS + x];

/** The tunnel floor: everything within the middle line of the outer wall. */
function floorPath(open: boolean[]): string {
	const squares = open.map((isOpen, at) => {
		const x = at % COLS;
		const y = Math.floor(at / COLS);
		// Side tunnels carry on to the edge of the board, filling the gap in the
		// outer wall.
		const mouth = `${y - TRIM}h.5v${ROAD}h-.5z`;
		if (x === 0 && isOpen) return `M0 ${mouth}${square(x, y)}`;
		if (x === COLS - 1) return isOpen ? `M${x + 0.5} ${mouth}` : "";
		return square(x, y);
	});
	return squares.join("");

	function square(x: number, y: number) {
		return y < ROWS - 1 ? `M${x + 0.5} ${y + 0.5}h1v1h-1z` : "";
	}
}

/** Lines through the middle of every wall, and squares filling solid blocks. */
function wallPath(open: boolean[], isWall: TileTest): string {
	return open
		.map((_, at) => {
			const x = at % COLS;
			const y = Math.floor(at / COLS);
			if (!isWall(x, y)) return "";
			const start = `M${x + 0.5} ${y + 0.5}`;
			const right = isWall(x + 1, y);
			const down = isWall(x, y + 1);
			if (right && down && isWall(x + 1, y + 1)) return `${start}h1v1h-1z`;
			return `${right ? `${start}h1` : ""}${down ? `${start}v1` : ""}`;
		})
		.join("");
}

/** Curves for the inside corners, where two arms of a wall meet. */
function filletPath(
	open: boolean[],
	isWall: TileTest,
	halfWall: number,
): string {
	return open
		.flatMap((_, at) => {
			const x = at % COLS;
			const y = Math.floor(at / COLS);
			if (!isWall(x, y)) return [];
			return [-1, 1].flatMap((sx) =>
				[-1, 1].map((sy) => {
					const inside =
						isWall(x + sx, y) && isWall(x, y + sy) && !isWall(x + sx, y + sy);
					if (!inside) return "";
					const cx = x + 0.5 + sx * halfWall;
					const cy = y + 0.5 + sy * halfWall;
					return `M${cx + sx * FILLET} ${cy}L${cx} ${cy}V${cy + sy * FILLET}Q${cx} ${cy} ${cx + sx * FILLET} ${cy}Z`;
				}),
			);
		})
		.join("");
}

/** A fixed number from 0 to 1 for each tile, to scatter details by. */
const scatter = (at: number, salt: number) => {
	const n = Math.sin(at * 127.1 + salt * 311.7) * 43758.5453;
	return n - Math.floor(n);
};

export const Scenery = memo(function Scenery({
	open,
	soil,
}: {
	open: boolean[];
	soil: Soil;
}) {
	const isWall = wallTest(open);
	const floor = floorPath(open);
	const walls = wallPath(open, isWall);
	const floorId = useId();

	const earth = (colour: string, width: number) => (
		<g fill={colour}>
			<path
				d={walls}
				stroke={colour}
				strokeWidth={width}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path d={filletPath(open, isWall, width / 2)} />
		</g>
	);

	return (
		<>
			<clipPath id={floorId}>
				<path d={floor} />
			</clipPath>
			{/* The thin stroke hides seams between the squares. */}
			<path d={floor} fill={soil.floor} stroke={soil.floor} strokeWidth={0.04} />
			<Prints open={open} colour={soil.print} />
			{/* The walls' shadow, kept off the page around the board. */}
			<g clipPath={`url(#${floorId})`}>
				<g transform="translate(.05 .14)" opacity={0.4}>
					{earth("#000000", WALL)}
				</g>
			</g>
			{earth(soil.edge, WALL)}
			{earth(soil.light, WALL - 2 * EDGE)}
			<g transform="translate(0 .035)">
				{earth(soil.wall, WALL - 2 * EDGE - 0.07)}
			</g>
			<Pebbles open={open} isWall={isWall} soil={soil} />
			<g fill="none" stroke={soil.nest} strokeWidth={ROAD}>
				<path d={NEST_PATH} strokeLinecap="round" />
				<path d={GATE_PATH} />
			</g>
			<Grass />
		</>
	);
});

/** Darkens the board but not the grass growing on it. */
export const Shade = memo(function Shade({
	open,
	opacity,
}: {
	open: boolean[];
	opacity: number;
}) {
	const isWall = wallTest(open);
	return (
		<g opacity={opacity}>
			<path d={floorPath(open)} />
			<path d={filletPath(open, isWall, WALL / 2)} />
			<path
				d={wallPath(open, isWall)}
				stroke="#000000"
				strokeWidth={WALL}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</g>
	);
});

/** Tiny tracks on the bare road round the nest, where there are no seeds. */
function Prints({ open, colour }: { open: boolean[]; colour: string }) {
	return (
		<g fill={colour}>
			{open.map((isOpen, at) => {
				const x = at % COLS;
				const y = Math.floor(at / COLS);
				const bare =
					isOpen &&
					!initialGame.seeds[at] &&
					Math.abs(y - NEST.y) <= 2 &&
					x > 1 &&
					x < COLS - 2 &&
					scatter(at, 6) < 0.6;
				if (!bare) return null;
				const along = Math.abs(y - NEST.y) === 2;
				return (
					<g
						key={at}
						transform={`translate(${x + 0.5} ${y + 0.5}) rotate(${along ? 0 : 90})`}
					>
						{[-0.36, -0.03, 0.3].map((step, i) => (
							<circle
								key={step}
								cx={step}
								cy={(i + x + y) % 2 === 0 ? -0.17 : 0.17}
								r={0.055}
							/>
						))}
					</g>
				);
			})}
		</g>
	);
}

type Walls = { open: boolean[]; isWall: TileTest; soil: Soil };

/** Pebbles and bits of root, scattered through the walls. */
function Pebbles({ open, isWall, soil }: Walls) {
	return open.map((_, at) => {
		const x = at % COLS;
		const y = Math.floor(at / COLS);
		if (!isWall(x, y)) return null;
		const cx = x + 0.4 + scatter(at, 1) * 0.2;
		const cy = y + 0.44 + scatter(at, 2) * 0.12;
		const pick = scatter(at, 3);
		if (pick < 0.3) {
			const size = 0.05 + scatter(at, 4) * 0.05;
			return (
				<g key={at}>
					<ellipse cx={cx} cy={cy + 0.02} rx={size * 1.3} ry={size} fill={soil.edge} />
					<ellipse cx={cx} cy={cy} rx={size * 1.2} ry={size * 0.85} fill={soil.stoneLight} />
				</g>
			);
		}
		if (pick < 0.55 && isWall(x - 1, y) && isWall(x + 1, y)) {
			return (
				<path
					key={at}
					d={`M${cx - 0.5} ${cy}q.25-.16 .5 0t.5-.02M${cx} ${cy}q.1 .1 .24 .11`}
					fill="none"
					stroke={soil.light}
					strokeWidth={0.05}
					strokeLinecap="round"
				/>
			);
		}
		return null;
	});
}

const PETALS = ["#fda4af", "#fef08a", "#e9d5ff"];

/** The garden above, growing along the top of the burrow. */
function Grass() {
	const ground = 0.5 - WALL / 2;
	return Array.from({ length: COLS }, (_, x) => {
		const from = x === 0 ? ground : x;
		const to = x === COLS - 1 ? COLS - ground : x + 1;
		const count = Math.round((to - from) / 0.2);
		const gap = (to - from) / count;
		const blades = Array.from({ length: count }, (_, i) => {
			const height = 0.16 + scatter(x, i + 10) * 0.18;
			const lean = (scatter(x, i + 20) - 0.5) * 0.14;
			const left = from + i * gap;
			return `M${left} ${ground + 0.05}L${left + gap / 2 + lean} ${ground - height}L${left + gap} ${ground + 0.05}Z`;
		}).join("");
		const flower = scatter(x, 5) < 0.3;
		const middle = (from + to) / 2;
		return (
			<g key={x}>
				<rect
					x={from}
					y={ground}
					width={to - from + 0.01}
					height={0.15}
					fill="#4d8b2c"
				/>
				<path d={blades} fill="#65a83a" />
				{flower && (
					<g transform={`translate(${middle} ${ground - 0.2})`}>
						{[0, 72, 144, 216, 288].map((turn) => (
							<circle
								key={turn}
								cy={-0.075}
								r={0.055}
								transform={`rotate(${turn})`}
								fill={PETALS[x % PETALS.length]}
							/>
						))}
						<circle r={0.045} fill="#f59e0b" />
					</g>
				)}
			</g>
		);
	});
}
