import { useEffect, useReducer } from "react";
import { Link } from "react-router";
import {
	type Action,
	COLS,
	type Cell,
	type PieceType,
	SHAPES,
	blocksOf,
	initialGame,
	landed,
	levelOf,
	reducer,
	tickDelay,
} from "./game";

const COLORS: Record<PieceType, string> = {
	I: "bg-cyan-400",
	J: "bg-blue-500",
	L: "bg-orange-400",
	O: "bg-yellow-400",
	S: "bg-green-500",
	T: "bg-purple-500",
	Z: "bg-red-500",
};

const KEYS: Record<string, Action> = {
	ArrowLeft: { type: "move", dx: -1 },
	ArrowRight: { type: "move", dx: 1 },
	ArrowDown: { type: "softDrop" },
	ArrowUp: { type: "rotate" },
	Space: { type: "hardDrop" },
};

const TOUCH_CONTROLS: { label: string; icon: string; action: Action }[] = [
	{ label: "Move left", icon: "←", action: KEYS.ArrowLeft },
	{ label: "Move right", icon: "→", action: KEYS.ArrowRight },
	{ label: "Rotate", icon: "↻", action: KEYS.ArrowUp },
	{ label: "Soft drop", icon: "↓", action: KEYS.ArrowDown },
	{ label: "Hard drop", icon: "⤓", action: KEYS.Space },
];

const OVERLAY = {
	ready: { title: "Tetris", button: "Start" },
	paused: { title: "Paused", button: "Resume" },
	over: { title: "Game over", button: "Play again" },
};

/** Line-clear timing: each cell's animation, and the delay per column from the centre. */
const CLEAR_MS = 280;
const CLEAR_STAGGER_MS = 30;
const CLEAR_TOTAL_MS = CLEAR_MS + (COLS / 2 - 1) * CLEAR_STAGGER_MS;

const clearStyle = (x: number) => ({
	animationDuration: `${CLEAR_MS}ms`,
	animationDelay: `${Math.floor(Math.abs(x - (COLS - 1) / 2)) * CLEAR_STAGGER_MS}ms`,
});

const start = (): Action => ({
	type: "start",
	seed: Math.floor(Math.random() * 2 ** 32),
});

export function Tetris() {
	const [game, dispatch] = useReducer(reducer, initialGame);
	const { status, piece } = game;
	const level = levelOf(game);
	const playing = status === "playing";
	const clearing = game.clearing.length > 0;

	useEffect(() => {
		if (!playing) return;
		if (clearing) {
			const id = setTimeout(
				() => dispatch({ type: "finishClear" }),
				CLEAR_TOTAL_MS,
			);
			return () => clearTimeout(id);
		}
		const id = setInterval(() => dispatch({ type: "tick" }), tickDelay(level));
		return () => clearInterval(id);
	}, [playing, clearing, level]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			if (event.code === "KeyP") {
				if (!event.repeat) dispatch({ type: "togglePause" });
				return;
			}
			const action = KEYS[event.code];
			if (!playing || !action) return;
			event.preventDefault(); // Stop the page scrolling.
			const repeatable = action.type === "move" || action.type === "softDrop";
			if (!event.repeat || repeatable) dispatch(action);
		};
		const onBlur = () => dispatch({ type: "pause" });
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("blur", onBlur);
		};
	}, [playing]);

	const cells: Cell[][] = game.board.map((row) => [...row]);
	const ghost = new Set<string>();
	if (piece) {
		for (const { x, y } of blocksOf(landed(game.board, piece))) {
			ghost.add(`${x},${y}`);
		}
		for (const { x, y } of blocksOf(piece)) {
			if (y >= 0) cells[y][x] = piece.type;
		}
	}

	return (
		<main className="mx-auto flex min-h-svh max-w-3xl flex-col items-center justify-center gap-4 px-4 py-4 text-gray-950 dark:text-white">
			<h1 className="sr-only">Tetris</h1>
			<div className="flex gap-4">
				<div className="relative">
					<div
						role="img"
						aria-label="Tetris board"
						className="grid aspect-[1/2] h-[min(70svh,40rem)] grid-cols-10 grid-rows-20 gap-px border border-gray-300 bg-gray-200 dark:border-gray-700 dark:bg-gray-800"
					>
						{cells.flatMap((row, y) =>
							row.map((cell, x) => (
								<div
									key={`${x},${y}`}
									style={game.clearing.includes(y) ? clearStyle(x) : undefined}
									className={
										cell
											? `${COLORS[cell]} ${game.clearing.includes(y) ? "animate-line-clear motion-reduce:animate-none motion-reduce:opacity-40" : ""}`
											: ghost.has(`${x},${y}`)
												? "bg-gray-300 dark:bg-gray-600"
												: "bg-white dark:bg-gray-950"
									}
								/>
							)),
						)}
					</div>
					{status !== "playing" && (
						<div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-white/80 dark:bg-gray-950/80">
							<p className="text-3xl font-bold" role="status">
								{OVERLAY[status].title}
							</p>
							<button
								type="button"
								// Not on game over: a late Space press would restart at once
								// and hide the final score.
								autoFocus={status !== "over"}
								key={status}
								className="cursor-pointer rounded-full bg-gray-950 px-6 py-2 font-medium text-white dark:bg-white dark:text-gray-950"
								onClick={() =>
									dispatch(
										status === "paused" ? { type: "togglePause" } : start(),
									)
								}
							>
								{OVERLAY[status].button}
							</button>
						</div>
					)}
				</div>

				<aside className="flex w-24 flex-col gap-4">
					<div>
						<p className="text-sm text-gray-600 dark:text-gray-400">Next</p>
						<div className="mt-1 h-12">
							{game.queue[0] && <Preview type={game.queue[0]} />}
						</div>
					</div>
					<Stat label="Score" value={game.score} />
					<Stat label="Level" value={level} />
					<Stat label="Lines" value={game.lines} />
					<button
						type="button"
						disabled={!playing}
						className="cursor-pointer rounded-full border border-gray-300 py-1 text-sm disabled:cursor-default disabled:opacity-40 dark:border-gray-700"
						onClick={() => dispatch({ type: "pause" })}
					>
						Pause
					</button>
					<Link
						to="/"
						className="mt-auto text-sm text-gray-600 hover:underline dark:text-gray-400"
					>
						← Home
					</Link>
				</aside>
			</div>

			<div className="flex gap-2 pointer-fine:hidden">
				{TOUCH_CONTROLS.map(({ label, icon, action }) => (
					<button
						key={label}
						type="button"
						aria-label={label}
						className="size-14 touch-manipulation rounded-xl border border-gray-300 text-2xl select-none active:bg-gray-200 dark:border-gray-700 dark:active:bg-gray-800"
						onClick={() => dispatch(action)}
					>
						{icon}
					</button>
				))}
			</div>
			<p className="hidden text-sm text-gray-600 pointer-fine:block dark:text-gray-400">
				← → move · ↑ rotate · ↓ soft drop · Space hard drop · P pause
			</p>
		</main>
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

function Preview({ type }: { type: PieceType }) {
	return (
		<div className="flex flex-col gap-px">
			{SHAPES[type]
				.filter((row) => row.includes("#"))
				.map((row, y) => (
					<div key={y} className="flex gap-px">
						{[...row].map((c, x) => (
							<div
								key={x}
								className={`size-5 ${c === "#" ? COLORS[type] : ""}`}
							/>
						))}
					</div>
				))}
		</div>
	);
}
