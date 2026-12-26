import {
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
	memo,
	useEffect,
	useReducer,
	useRef,
	useState,
} from "react";
import { Link } from "react-router";
import { EffectLayer } from "./effect-layer";
import { EFFECT_MS, type Effect, effectsBetween } from "./effects";
import {
	type Action,
	type BeetleKind,
	type BonusKind,
	COLS,
	type Dir,
	EXTRA_LIFE_POINTS,
	type Game,
	ROWS,
	FRAME_MS,
	TICK_MS,
	bonusFor,
	initialGame,
	isDizzy,
	isInterlude,
	reducer,
	ticks,
} from "./game";
import { SKY, Scenery, Shade, TRIM, soilFor } from "./scenery";

const UP: Action = { type: "steer", dir: "up" };
const DOWN: Action = { type: "steer", dir: "down" };
const LEFT: Action = { type: "steer", dir: "left" };
const RIGHT: Action = { type: "steer", dir: "right" };

const KEYS: Record<string, Action> = {
	ArrowUp: UP,
	ArrowDown: DOWN,
	ArrowLeft: LEFT,
	ArrowRight: RIGHT,
	KeyW: UP,
	KeyS: DOWN,
	KeyA: LEFT,
	KeyD: RIGHT,
};

/** Laid out like the arrow keys on a keyboard. */
const ARROWS: { label: string; icon: string; dir: Dir; action: Action }[] = [
	{ label: "Up", icon: "↑", dir: "up", action: UP },
	{ label: "Left", icon: "←", dir: "left", action: LEFT },
	{ label: "Down", icon: "↓", dir: "down", action: DOWN },
	{ label: "Right", icon: "→", dir: "right", action: RIGHT },
];

const OVERLAY = {
	ready: { title: "Burrow", button: "Start" },
	paused: { title: "Paused", button: "Resume" },
	over: { title: "Game over", button: "Play again" },
	caught: { title: "Caught!", button: null },
	cleared: { title: "Burrow cleared!", button: null },
};
const INTERLUDE_MS = 1200;
/** The most frames to catch up at once, so a long freeze isn't replayed. */
const MAX_CATCH_UP = 6;

const ANGLE: Record<Dir, number> = { right: 0, down: 90, left: 180, up: 270 };

const SHELL: Record<BeetleKind, string> = {
	tracker: "#34d399",
	ambusher: "#a78bfa",
	flanker: "#fb923c",
	raider: "#fde047",
};

/** Width over height of the board, so it can be sized to fit the screen. */
const BOARD_RATIO = {
	"--board-ratio": (COLS - 2 * TRIM) / (ROWS - 2 * TRIM + SKY),
} as CSSProperties;
/** Scales the animals and items, drawn to fit one tile, up to the tunnels. */
const ART_SCALE = 1.3;

/** Centre of a tile, in SVG units of one tile. */
const centre = (at: number) => ({
	x: (at % COLS) + 0.5,
	y: Math.floor(at / COLS) + 0.5,
});

const start = (): Action => ({
	type: "start",
	seed: Math.floor(Math.random() * 2 ** 32),
});

/** The effects to show now, each kept just long enough to play once. */
function useEffects(game: Game): Effect[] {
	const [effects, setEffects] = useState<Effect[]>([]);
	const before = useRef(game);
	useEffect(() => {
		const added = effectsBetween(before.current, game);
		before.current = game;
		if (added.length === 0) return;
		setEffects((current) => [...current, ...added]);
		// Not cleared when the game next changes: these must outlive the tick.
		setTimeout(
			() => setEffects((current) => current.filter((e) => !added.includes(e))),
			EFFECT_MS,
		);
	}, [game]);
	return effects;
}

type Steer = (action: Action, delay?: number) => void;

/** Steers at once, or after a delay unless something else steers first. */
function useSteer(dispatch: (action: Action) => void): Steer {
	const waiting = useRef<number>(undefined);
	return (action, delay = 0) => {
		window.clearTimeout(waiting.current);
		if (delay === 0) dispatch(action);
		else waiting.current = window.setTimeout(dispatch, delay, action);
	};
}

/** How far a finger has to move to count as a swipe, in pixels. */
const SWIPE_PX = 20;

/**
 * Steers by swiping anywhere but on a button. One touch can make many turns, as
 * each swipe is measured from where the last one ended.
 */
function useSwipe(steer: Steer) {
	// Each finger on its own, so one that only rests there doesn't get in the way.
	const from = useRef(new Map<number, { x: number; y: number }>());
	const start = (event: PointerEvent) => {
		const { target, currentTarget, pointerId } = event;
		if (event.pointerType === "mouse") return;
		if (target instanceof Element && target.closest("button, a")) return;
		// The touched part of the board may be gone before the finger lifts.
		currentTarget.setPointerCapture(pointerId);
		from.current.set(pointerId, { x: event.clientX, y: event.clientY });
	};
	const move = ({ pointerId, clientX: x, clientY: y }: PointerEvent) => {
		const last = from.current.get(pointerId);
		if (!last) return;
		const dx = x - last.x;
		const dy = y - last.y;
		if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
		if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? RIGHT : LEFT);
		else steer(dy > 0 ? DOWN : UP);
		from.current.set(pointerId, { x, y });
	};
	const stop = ({ pointerId }: PointerEvent) => {
		from.current.delete(pointerId);
	};
	return {
		onPointerDown: start,
		onPointerMove: move,
		onPointerUp: stop,
		onPointerCancel: stop,
	};
}

/** Beetles flicker for this many ticks before they stop being dizzy. */
const RECOVERY_TICKS = ticks(1500);

export function Burrow() {
	const [game, dispatch] = useReducer(reducer, initialGame);
	const { status, level, lives } = game;
	const effects = useEffects(game);
	const steer = useSteer(dispatch);
	const swipe = useSwipe(steer);
	const hurt = status === "caught" || status === "over";
	const walking =
		status === "playing" && game.pause === 0 && game.mouseReadyAt > game.tick;
	const playing = status === "playing";
	const interlude = isInterlude(game);

	useEffect(() => {
		if (interlude) {
			const id = setTimeout(
				() => dispatch({ type: "continue" }),
				INTERLUDE_MS,
			);
			return () => clearTimeout(id);
		}
		if (!playing) return;
		// Timers can run late, so go by the clock and catch up on missed frames.
		let last = performance.now();
		const id = setInterval(() => {
			const now = performance.now();
			const due = Math.round((now - last) / FRAME_MS);
			last += due * FRAME_MS;
			for (let i = 0; i < Math.min(due, MAX_CATCH_UP); i++) {
				dispatch({ type: "tick" });
			}
		}, FRAME_MS);
		return () => clearInterval(id);
	}, [playing, interlude]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			if (event.code === "KeyP") {
				if (!event.repeat) dispatch({ type: "togglePause" });
				return;
			}
			const action = KEYS[event.code];
			if (!(playing || interlude) || !action) return;
			event.preventDefault(); // Stop the page scrolling.
			// A key still held during an interlude counts for the next round.
			if (!event.repeat || interlude) dispatch(action);
		};
		const onBlur = () => dispatch({ type: "pause" });
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("blur", onBlur);
		};
	}, [playing, interlude]);

	// Part of the animals' keys, as is their jump count: remounting them when
	// they jump to a distant tile stops them gliding across the board.
	const { round } = game;

	return (
		<main
			className={`mx-auto flex min-h-svh max-w-4xl flex-col items-center justify-center gap-4 px-4 py-4 text-gray-950 sideways:grid sideways:h-svh sideways:max-w-none sideways:grid-cols-[minmax(6rem,1fr)_minmax(0,auto)_minmax(6rem,1fr)] sideways:grid-rows-[auto_minmax(0,1fr)] sideways:items-start dark:text-white ${playing || interlude ? "touch-none select-none" : ""}`}
			{...swipe}
		>
			<h1 className="sr-only">Burrow</h1>
			{/* Stats above the board on narrow screens, beside it on wide ones. On a
			    phone held sideways, the board is in the middle with the arrows on both
			    sides, for either thumb. */}
			<div
				className="flex w-full max-w-[calc((100svh-12rem)*var(--board-ratio))] flex-col gap-4 pointer-coarse:max-w-[calc((100svh-17.5rem)*var(--board-ratio))] sideways:contents md:max-w-[calc((100svh-9rem)*var(--board-ratio)+8rem)] md:flex-row-reverse md:items-start md:pointer-coarse:max-w-[calc((100svh-17rem)*var(--board-ratio)+8rem)]"
				style={BOARD_RATIO}
			>
				<div className="flex items-end justify-between gap-2 sideways:col-start-1 sideways:row-start-1 sideways:w-auto sideways:flex-row sideways:flex-wrap sideways:items-end sideways:justify-start sideways:gap-x-4 sideways:gap-y-2 md:w-28 md:shrink-0 md:flex-col md:items-start md:justify-start md:gap-5">
					<Stat label="Score" value={game.score} />
					<Stat label="Level" value={level} />
					<Lives count={lives} />
					<button
						type="button"
						disabled={!playing}
						className="cursor-pointer rounded-full border border-gray-300 px-4 py-1 text-sm disabled:cursor-default disabled:opacity-40 dark:border-gray-700"
						onClick={() => dispatch({ type: "pause" })}
					>
						Pause
					</button>
				</div>

				<div
					className={`@container relative overflow-hidden sideways:col-start-2 sideways:row-span-2 sideways:row-start-1 sideways:w-[calc((100svh-2rem)*var(--board-ratio))] sideways:max-w-full md:min-w-0 md:flex-1 ${hurt ? "animate-shake motion-reduce:animate-none" : ""}`}
				>
					<svg
						viewBox={`${TRIM} ${TRIM - SKY} ${COLS - 2 * TRIM} ${ROWS - 2 * TRIM + SKY}`}
						role="img"
						aria-label="Burrow tunnels"
						className="block w-full"
					>
						<g
							className={
								status === "cleared"
									? "animate-glow motion-reduce:animate-none"
									: undefined
							}
						>
							<Scenery open={game.open} soil={soilFor(level)} />
						</g>
						<Seeds seeds={game.seeds} />
						{game.bonus !== null && (
							<Bonus at={game.bonus} kind={bonusFor(level).kind} />
						)}
						<Animal
							key={`mouse-${round}-${game.mouseJumps}`}
							at={game.mouse}
							dir={game.dir}
							stepMs={game.mouseStepTicks * TICK_MS}
						>
							<g
								className={
									hurt
										? "animate-tumble motion-reduce:animate-none"
										: walking
											? "animate-waddle motion-reduce:animate-none"
											: undefined
								}
							>
								<MouseArt />
							</g>
						</Animal>
						{game.puffballs.map((at) => (
							<Puffball key={at} at={at} />
						))}
						{game.beetles.map((beetle, i) => (
							<Animal
								key={`${i}-${round}-${beetle.jumps}`}
								at={beetle.at}
								dir={beetle.dir}
								stepMs={beetle.stepTicks * TICK_MS}
							>
								<g
									className={
										isDizzy(game, beetle) &&
										beetle.dizzyUntil - game.tick <= RECOVERY_TICKS
											? "animate-flicker motion-reduce:animate-none"
											: undefined
									}
								>
									<BeetleArt
										shell={SHELL[beetle.kind]}
										dizzy={isDizzy(game, beetle)}
									/>
								</g>
							</Animal>
						))}
						<EffectLayer effects={effects} />
						{status !== "playing" && (
							<Shade open={game.open} opacity={interlude ? 0.3 : 0.7} />
						)}
					</svg>
					{status !== "playing" && (
						<div
							className="absolute inset-0 flex flex-col items-center justify-center-safe gap-2 overflow-y-auto text-white @2xs:gap-4"
						>
							<p className="text-3xl font-bold" role="status">
								{OVERLAY[status].title}
							</p>
							{status === "ready" && (
								<p className="max-w-sm px-4 text-center text-xs @2xs:text-sm">
									Help the mouse collect every seed and dodge the beetles.
									<span className="hidden pointer-coarse:@[14rem]:inline">
										{" "}
										Swipe or use the buttons to steer.
									</span>
									{/* Only the goal fits on the smallest boards. */}
									<span className="hidden @2xs:inline">
										{" "}
										The side tunnel leads round to the other edge. Pop a puffball
										to make beetles dizzy, then bump them home for points: each
										one is worth double the last. Grab the bonus food, worth more
										on later levels. Score{" "}
										{EXTRA_LIFE_POINTS.toLocaleString("en-US")} for an extra
										life.
									</span>
								</p>
							)}
							{OVERLAY[status].button && (
								<button
									type="button"
									// Not on game over: a late Space press would restart at once
									// and hide the final score.
									autoFocus={status !== "over"}
									key={status}
									className="cursor-pointer rounded-full bg-white px-6 py-2 font-medium text-gray-950"
									onClick={() =>
										dispatch(
											status === "paused" ? { type: "togglePause" } : start(),
										)
									}
								>
									{OVERLAY[status].button}
								</button>
							)}
						</div>
					)}
				</div>
			</div>

			<ArrowPad
				lit={playing ? game.want : null}
				steer={steer}
				className="grid pointer-fine:hidden sideways:col-start-1"
			/>
			<ArrowPad
				lit={playing ? game.want : null}
				steer={steer}
				className="hidden sideways:col-start-3 sideways:grid sideways:justify-self-end"
			/>
			<p className="hidden text-sm text-gray-600 pointer-fine:block dark:text-gray-400">
				Arrows or WASD move · P pause
			</p>
			<Link
				to="/"
				// Out of the way of the thumbs during play.
				className={`text-sm text-gray-600 hover:underline sideways:col-start-3 sideways:row-start-1 sideways:justify-self-end dark:text-gray-400 ${playing || interlude ? "pointer-coarse:invisible" : ""}`}
			>
				← Home
			</Link>
		</main>
	);
}

/** A thumb that slides over Down for less than this is on its way past it. */
const PASSING_MS = 100;

function ArrowPad({
	lit,
	steer,
	className,
}: {
	lit: Dir | null;
	steer: Steer;
	className: string;
}) {
	return (
		<div
			className={`h-32 w-full max-w-md touch-none grid-cols-3 grid-rows-2 gap-1.5 sideways:row-start-2 sideways:h-full sideways:max-h-32 sideways:max-w-60 sideways:self-end ${className}`}
		>
			{ARROWS.map(({ label, icon, dir, action }) => (
				<button
					key={label}
					type="button"
					aria-label={label}
					className={`rounded-2xl border border-gray-300 text-3xl select-none dark:border-gray-700 ${dir === "up" ? "col-span-3" : ""} ${lit === dir ? "bg-gray-200 dark:bg-gray-800" : ""}`}
					// On press rather than release: steering has to feel immediate.
					onPointerDown={({ currentTarget, pointerId }) => {
						// Let go of the touch, so it can slide to the next button.
						if (currentTarget.hasPointerCapture(pointerId)) {
							currentTarget.releasePointerCapture(pointerId);
						}
						steer(action);
					}}
					onPointerEnter={(event) => {
						if (event.buttons === 0) return;
						// Down lies between Left and Right.
						steer(action, dir === "down" ? PASSING_MS : 0);
					}}
					// Assistive tools and the Enter key only click. Clicks that follow a
					// press are skipped: another button may have been pressed since.
					onClick={(event) => {
						if (event.detail === 0) steer(action);
					}}
				>
					{icon}
				</button>
			))}
		</div>
	);
}

function Stat({ label, value }: { label: string; value: number }) {
	return (
		<div>
			<p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
			<p className="text-xl font-bold tabular-nums">{value}</p>
		</div>
	);
}

function Lives({ count }: { count: number }) {
	return (
		<div>
			<p className="text-sm text-gray-600 dark:text-gray-400">Lives</p>
			<p className="flex h-7 items-center gap-1">
				<span className="sr-only">{count}</span>
				{Array.from({ length: count }, (_, i) => (
					<svg key={i} viewBox="-.5 -.5 1 1" className="size-6" aria-hidden>
						{[-1, 1].map((side) => (
							<g key={side}>
								<circle cx={side * 0.27} cy={-0.22} r={0.2} fill="#94a3b8" />
								<circle cx={side * 0.27} cy={-0.22} r={0.12} fill="#f9a8d4" />
							</g>
						))}
						<ellipse cy={0.08} rx={0.35} ry={0.32} fill="#94a3b8" />
						<circle cx={-0.13} cy={0.03} r={0.05} fill="#0f172a" />
						<circle cx={0.13} cy={0.03} r={0.05} fill="#0f172a" />
						<ellipse cy={0.2} rx={0.07} ry={0.05} fill="#f472b6" />
					</svg>
				))}
			</p>
		</div>
	);
}

// Memoised because the game re-renders on every tick.
const Seeds = memo(function Seeds({ seeds }: { seeds: boolean[] }) {
	return seeds.map((present, at) => {
		if (!present) return null;
		const { x, y } = centre(at);
		return (
			<ellipse
				key={at}
				cx={x}
				cy={y}
				rx={0.08}
				ry={0.14}
				transform={`rotate(${(at * 47) % 180} ${x} ${y})`}
				fill="#f0d9a8"
			/>
		);
	});
});

function Puffball({ at }: { at: number }) {
	const { x, y } = centre(at);
	return (
		<g transform={`translate(${x} ${y}) scale(${ART_SCALE})`}>
			<g className="animate-breathe motion-reduce:animate-none">
				<circle r={0.46} fill="#5eead4" opacity={0.25} />
				<rect x={-0.1} y={0.05} width={0.2} height={0.28} rx={0.08} fill="#e7e5e4" />
				<path d="M-.34 .1A.34 .36 0 0 1 .34 .1Z" fill="#5eead4" />
				<circle cx={-0.13} cy={-0.04} r={0.05} fill="#f0fdfa" />
				<circle cx={0.1} cy={-0.1} r={0.06} fill="#f0fdfa" />
			</g>
		</g>
	);
}

/** Three leaves sprouting from a root's top at y. */
function Leaves({ y, stem = "#4ade80" }: { y: number; stem?: string }) {
	return (
		<path
			d={`M0 ${y}L-.14 ${y - 0.27}M0 ${y}V${y - 0.31}M0 ${y}L.14 ${y - 0.27}`}
			stroke={stem}
			strokeWidth={0.08}
			strokeLinecap="round"
		/>
	);
}

/** A thin root trailing from the bottom of a bulb. */
function Tail({ from, colour }: { from: number; colour: string }) {
	return (
		<path
			d={`M0 ${from}Q.04 ${from + 0.08} 0 ${from + 0.14}`}
			fill="none"
			stroke={colour}
			strokeWidth={0.05}
			strokeLinecap="round"
		/>
	);
}

const BONUS_ART: Record<BonusKind, ReactNode> = {
	carrot: (
		<g transform="rotate(35)">
			<Leaves y={-0.15} />
			<path d="M-.17-.18Q0-.28 .17-.18L0 .42Z" fill="#fb923c" />
		</g>
	),
	radish: (
		<>
			<Leaves y={-0.12} />
			<Tail from={0.34} colour="#fecdd3" />
			<circle cy={0.1} r={0.25} fill="#e11d48" />
			<circle cx={-0.08} cy={0.02} r={0.06} fill="#fda4af" />
		</>
	),
	turnip: (
		<>
			<Leaves y={-0.17} />
			<Tail from={0.35} colour="#e7e5e4" />
			<circle cy={0.07} r={0.28} fill="#f5f5f4" />
			<path d="M-.28 .07A.28 .28 0 0 1 .28 .07Q0 .14-.28 .07Z" fill="#a855f7" />
		</>
	),
	beetroot: (
		<>
			<Leaves y={-0.14} stem="#be185d" />
			<path
				d="M0 .44C-.18 .3-.32 .1-.24-.06C-.16-.22 .16-.22 .24-.06C.32 .1 .18 .3 0 .44Z"
				fill="#9f1239"
			/>
			<circle cx={-0.09} cy={-0.03} r={0.05} fill="#e11d48" />
		</>
	),
	potato: (
		<g transform="rotate(-20)">
			<ellipse rx={0.36} ry={0.25} fill="#c08a4b" />
			<circle cx={-0.15} cy={-0.06} r={0.035} fill="#7c5a2e" />
			<circle cx={0.08} cy={0.08} r={0.035} fill="#7c5a2e" />
			<circle cx={0.18} cy={-0.08} r={0.035} fill="#7c5a2e" />
		</g>
	),
	truffle: (
		<>
			<circle r={0.46} fill="#fde047" opacity={0.25} />
			<path
				d="M-.26 0Q-.3-.2-.12-.26Q0-.34 .14-.25Q.3-.18 .27 0Q.3 .2 .12 .26Q0 .32-.14 .25Q-.31 .18-.26 0Z"
				fill="#57392a"
			/>
			<circle cx={-0.08} cy={-0.08} r={0.04} fill="#8b6346" />
			<circle cx={0.1} cy={0.06} r={0.04} fill="#8b6346" />
			<path d="M.27-.33V-.17M.19-.25H.35" stroke="#fef9c3" strokeWidth={0.05} strokeLinecap="round" />
		</>
	),
};

function Bonus({ at, kind }: { at: number; kind: BonusKind }) {
	const { x, y } = centre(at);
	return (
		<g transform={`translate(${x} ${y}) scale(${ART_SCALE})`}>
			{BONUS_ART[kind]}
		</g>
	);
}

/** Slides its children from tile to tile. The art is drawn facing right. */
function Animal({
	at,
	dir,
	stepMs,
	children,
}: {
	at: number;
	dir: Dir;
	stepMs: number;
	children: ReactNode;
}) {
	const { x, y } = centre(at);
	return (
		<g
			style={{
				transform: `translate(${x}px, ${y}px)`,
				transition: `transform ${stepMs}ms linear`,
			}}
		>
			<g transform={`rotate(${ANGLE[dir]}) scale(${ART_SCALE})`}>{children}</g>
		</g>
	);
}

function MouseArt() {
	return (
		<>
			<path
				d="M-.3 0H-.46"
				stroke="#f9a8d4"
				strokeWidth={0.07}
				strokeLinecap="round"
			/>
			{[-1, 1].map((side) => (
				<ellipse
					key={side}
					cx={0.12}
					cy={side * 0.28}
					rx={0.13}
					ry={0.09}
					fill="#f9a8d4"
				/>
			))}
			<ellipse cx={-0.04} rx={0.33} ry={0.25} fill="#94a3b8" />
			<path d="M.1-.2Q.34-.12 .42 0Q.34 .12 .1 .2Z" fill="#cbd5e1" />
			<circle cx={0.41} r={0.07} fill="#f472b6" />
			<circle cx={0.18} cy={-0.1} r={0.035} fill="#0f172a" />
			<circle cx={0.18} cy={0.1} r={0.035} fill="#0f172a" />
		</>
	);
}

/** Beetles differ only in colour. Dizzy ones turn pale, with swirls on their shells. */
function BeetleArt({ shell, dizzy }: { shell: string; dizzy: boolean }) {
	return (
		<g
			className={
				dizzy ? "animate-wobble motion-reduce:animate-none" : undefined
			}
		>
			<path
				d="M-.2-.38L-.12 0L-.2 .38M.02-.4V.4M.22-.38L.14 0L.22 .38M.3-.06L.46-.18M.3 .06L.46 .18"
				fill="none"
				stroke="#e7e5e4"
				strokeWidth={0.05}
				strokeLinecap="round"
			/>
			<circle cx={0.24} r={0.14} fill="#57534e" />
			<ellipse cx={-0.06} rx={0.3} ry={0.26} fill={dizzy ? "#d6d3d1" : shell} />
			{dizzy ? (
				<path
					d="M-.06 0a.05 .05 0 0 1 .1 0a.1 .1 0 0 1-.2 0a.15 .15 0 0 1 .3 0"
					fill="none"
					stroke="#0f766e"
					strokeWidth={0.05}
					strokeLinecap="round"
				/>
			) : (
				<>
					<path d="M-.36 0H.24" stroke="#1c1917" strokeWidth={0.04} />
					<circle cx={-0.1} cy={-0.13} r={0.05} fill="#1c1917" />
					<circle cx={-0.1} cy={0.13} r={0.05} fill="#1c1917" />
				</>
			)}
		</g>
	);
}
