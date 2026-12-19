// Pure Tetris rules: no React, timers or Math.random, so every move is
// reproducible from the starting seed.

export const COLS = 10;
export const ROWS = 20;

export const SHAPES = {
	I: ["....", "####", "....", "...."],
	J: ["#..", "###", "..."],
	L: ["..#", "###", "..."],
	O: ["##", "##"],
	S: [".##", "##.", "..."],
	T: [".#.", "###", "..."],
	Z: ["##.", ".##", "..."],
};

export type PieceType = keyof typeof SHAPES;
export type Cell = PieceType | null;
export type Status = "ready" | "playing" | "paused" | "over";

export interface Piece {
	type: PieceType;
	shape: string[];
	x: number;
	y: number;
}

export interface Game {
	status: Status;
	board: Cell[][];
	piece: Piece | null;
	/** Full rows being animated away; the next piece waits for finishClear. */
	clearing: number[];
	/** Upcoming pieces; always holds at least one while playing. */
	queue: PieceType[];
	seed: number;
	score: number;
	lines: number;
}

export type Action =
	| { type: "start"; seed: number }
	| { type: "move"; dx: -1 | 1 }
	| { type: "rotate" | "tick" | "softDrop" | "hardDrop" | "finishClear" }
	| { type: "togglePause" | "pause" };

const LINE_SCORES = [0, 100, 300, 500, 800];
/** Offsets tried in order when a rotation is blocked. */
const KICKS = [
	[0, 0],
	[-1, 0],
	[1, 0],
	[0, -1],
	[-2, 0],
	[2, 0],
];

const emptyRow = (): Cell[] => Array<Cell>(COLS).fill(null);

export const initialGame: Game = {
	status: "ready",
	board: Array.from({ length: ROWS }, emptyRow),
	piece: null,
	clearing: [],
	queue: [],
	seed: 0,
	score: 0,
	lines: 0,
};

export const levelOf = (game: Game) => Math.floor(game.lines / 10) + 1;

/** Milliseconds between gravity steps. */
export const tickDelay = (level: number) =>
	Math.max(80, Math.round(800 * 0.85 ** (level - 1)));

/** Board coordinates of a piece's blocks. y is negative above the board. */
export function blocksOf(piece: Piece) {
	return piece.shape.flatMap((row, dy) =>
		[...row].flatMap((c, dx) =>
			c === "#" ? [{ x: piece.x + dx, y: piece.y + dy }] : [],
		),
	);
}

function fits(board: Cell[][], piece: Piece) {
	return blocksOf(piece).every(
		({ x, y }) =>
			x >= 0 && x < COLS && y < ROWS && (y < 0 || board[y][x] === null),
	);
}

/** Where the piece would land if dropped straight down. */
export function landed(board: Cell[][], piece: Piece): Piece {
	let current = piece;
	for (;;) {
		const below = { ...current, y: current.y + 1 };
		if (!fits(board, below)) return current;
		current = below;
	}
}

/** One of each piece in random order, plus the next seed. */
function shuffledBag(seed: number): [PieceType[], number] {
	const bag = Object.keys(SHAPES) as PieceType[];
	for (let i = bag.length - 1; i > 0; i--) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		const j = Math.floor((seed / 2 ** 32) * (i + 1));
		[bag[i], bag[j]] = [bag[j], bag[i]];
	}
	return [bag, seed];
}

function spawn(game: Game): Game {
	let { queue, seed } = game;
	if (queue.length < 2) {
		const [bag, nextSeed] = shuffledBag(seed);
		queue = [...queue, ...bag];
		seed = nextSeed;
	}
	const [type, ...rest] = queue;
	const shape = SHAPES[type];
	const piece: Piece = {
		type,
		shape,
		x: Math.floor((COLS - shape[0].length) / 2),
		y: type === "I" ? -1 : 0,
	};
	const next = { ...game, queue: rest, seed };
	return fits(game.board, piece)
		? { ...next, piece }
		: { ...next, piece: null, status: "over" };
}

function lock(game: Game, piece: Piece): Game {
	const board = game.board.map((row) => [...row]);
	const blocks = blocksOf(piece);
	for (const { x, y } of blocks) {
		if (y >= 0) board[y][x] = piece.type;
	}
	if (blocks.some(({ y }) => y < 0)) {
		return { ...game, board, piece: null, status: "over" };
	}
	const clearing = board.flatMap((row, y) => (row.includes(null) ? [] : [y]));
	if (clearing.length === 0) return spawn({ ...game, board });
	return {
		...game,
		board,
		piece: null,
		clearing,
		score: game.score + LINE_SCORES[clearing.length] * levelOf(game),
		lines: game.lines + clearing.length,
	};
}

function finishClear(game: Game): Game {
	const kept = game.board.filter((_, y) => !game.clearing.includes(y));
	const added = Array.from({ length: ROWS - kept.length }, emptyRow);
	return spawn({ ...game, board: [...added, ...kept], clearing: [] });
}

function rotated(shape: string[]) {
	return shape.map((_, y) =>
		shape.map((_, x) => shape[shape.length - 1 - x][y]).join(""),
	);
}

export function reducer(game: Game, action: Action): Game {
	switch (action.type) {
		case "start":
			return spawn({ ...initialGame, status: "playing", seed: action.seed });
		case "togglePause":
			if (game.status === "paused") return { ...game, status: "playing" };
			return game.status === "playing" ? { ...game, status: "paused" } : game;
		case "pause":
			return game.status === "playing" ? { ...game, status: "paused" } : game;
		case "finishClear":
			return game.status === "playing" && game.clearing.length > 0
				? finishClear(game)
				: game;
	}

	const { board, piece } = game;
	if (game.status !== "playing" || !piece) return game;

	switch (action.type) {
		case "move": {
			const moved = { ...piece, x: piece.x + action.dx };
			return fits(board, moved) ? { ...game, piece: moved } : game;
		}
		case "rotate": {
			const shape = rotated(piece.shape);
			for (const [dx, dy] of KICKS) {
				const turned = { ...piece, shape, x: piece.x + dx, y: piece.y + dy };
				if (fits(board, turned)) return { ...game, piece: turned };
			}
			return game;
		}
		case "tick": {
			const below = { ...piece, y: piece.y + 1 };
			return fits(board, below)
				? { ...game, piece: below }
				: lock(game, piece);
		}
		case "softDrop": {
			const below = { ...piece, y: piece.y + 1 };
			return fits(board, below)
				? { ...game, piece: below, score: game.score + 1 }
				: game;
		}
		case "hardDrop": {
			const target = landed(board, piece);
			const score = game.score + 2 * (target.y - piece.y);
			return lock({ ...game, score }, target);
		}
	}
}
