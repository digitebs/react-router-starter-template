// Pure Burrow rules: no React, timers or Math.random, so every run is
// reproducible from the starting seed.

export const COLS = 23;
export const ROWS = 25;

/** Game rules run in ticks of this length. */
export const TICK_MS = 5;
/** Each "tick" action runs this many ticks: the screen updates every FRAME_MS. */
export const FRAME_TICKS = 3;
export const FRAME_MS = TICK_MS * FRAME_TICKS;
/** Converts a time to game ticks. */
export const ticks = (ms: number) => Math.round(ms / TICK_MS);
/** A turn pressed up to this many ticks after passing a junction still counts. */
const LATE_TURN_TICKS = ticks(90);
const BONUS_PERIOD = ticks(12_000);
/** Everything stops this long when the mouse knocks a beetle home. */
const KNOCK_PAUSE_TICKS = ticks(600);
const START_LIVES = 3;
/** Reaching this score earns one extra life, once a game. */
export const EXTRA_LIFE_POINTS = 5000;

const SEED_POINTS = 10;
const LEVEL_POINTS = 250;
/** The first beetle a puffball lets you knock home; each one after is double. */
const KNOCK_POINTS = 150;
/** Points for the nth beetle knocked home on one puffball: 150, 300, 600, 1200. */
export const knockPoints = (nth: number) => KNOCK_POINTS * 2 ** (nth - 1);

/** The bonus food, one kind per two levels, each worth more than the last. */
const BONUSES = [
	{ kind: "carrot", points: 100 },
	{ kind: "radish", points: 200 },
	{ kind: "turnip", points: 300 },
	{ kind: "beetroot", points: 500 },
	{ kind: "potato", points: 700 },
	{ kind: "truffle", points: 1000 },
] as const;
export type BonusKind = (typeof BONUSES)[number]["kind"];

/** Distance a tile index changes by when stepping in each direction. */
const STEP = { up: -COLS, down: COLS, left: -1, right: 1 };
export type Dir = keyof typeof STEP;
const DIRS = Object.keys(STEP) as Dir[];
const OPPOSITE: Record<Dir, Dir> = {
	up: "down",
	down: "up",
	left: "right",
	right: "left",
};

const tile = (x: number, y: number) => y * COLS + x;
/** The neighbouring tile. Leaving by one side re-enters from the other. */
function stepFrom(at: number, dir: Dir): number {
	if (dir === "left" && at % COLS === 0) return at + COLS - 1;
	if (dir === "right" && at % COLS === COLS - 1) return at - COLS + 1;
	return at + STEP[dir];
}

const MIDDLE = (COLS - 1) / 2;

/** The beetles' nest: a hollow in the centre that the mouse can't enter. */
export const NEST = { left: MIDDLE - 2, right: MIDDLE + 2, y: (ROWS - 1) / 2 };

const START_TILE = tile(MIDDLE, NEST.y + 6);

/**
 * tracker: takes the shortest way to the mouse.
 * ambusher: cuts in ahead of the mouse, wherever it is facing.
 * flanker: heads for the far side of the mouse from the tracker, to trap it
 * between them.
 * raider: charges from far off, loses its nerve as it gets near and runs away
 * for a while, then charges again.
 */
export type BeetleKind = "tracker" | "ambusher" | "flanker" | "raider";
const BEETLES: { kind: BeetleKind; at: number }[] = [
	{ kind: "tracker", at: tile(MIDDLE, NEST.y) },
	{ kind: "raider", at: tile(NEST.left, NEST.y) },
	{ kind: "ambusher", at: tile(NEST.right, NEST.y) },
	{ kind: "flanker", at: tile(MIDDLE - 1, NEST.y) },
];
/** Ticks between beetles leaving the nest, and before a knocked one returns. */
const NEST_WAIT = ticks(3000);
/**
 * The beetles come in waves: they all scatter, wandering anywhere, then all
 * chase the mouse. Each life starts again from the first wave. The raider goes
 * by distance instead.
 */
const CHASE_TICKS = ticks(20_000);
/** How long they scatter in each wave; the last entry is for all later ones. */
const SCATTER_TICKS = [ticks(7000), ticks(7000), ticks(5000)];
/** How many tiles ahead of the mouse an ambusher aims, if no wall is nearer. */
const AMBUSH_AHEAD = 4;
/** The flanker's line from the tracker passes this far ahead of the mouse. */
const FLANK_AHEAD = 2;
/** Within this distance, ambushers and flankers go straight for the mouse. */
const POUNCE_RANGE = 3;
/** A raider loses its nerve when it comes this close to the mouse. */
const RAIDER_NEAR = 8;
/** How long it then runs before it charges again: less on higher levels. */
const raiderRunTicks = (level: number) =>
	ticks(Math.max(1500, 4500 - 500 * (level - 1)));

export interface Beetle {
	kind: BeetleKind;
	at: number;
	dir: Dir;
	/** Times it has moved to a distant tile: the side tunnel, or sent home. */
	jumps: number;
	/** Tick at which it may leave the nest. */
	leaveAt: number;
	/** Tick at which it takes its next step. */
	readyAt: number;
	/** How many ticks its current step takes. */
	stepTicks: number;
	/** It staggers harmlessly until this tick. */
	dizzyUntil: number;
	/**
	 * Raiders only: it runs from the mouse until this tick. 0 if it hasn't lost
	 * its nerve since it was last far away.
	 */
	runUntil: number;
	/** Beetles only ever turn straight back at the moment they become dizzy. */
	reverse: boolean;
}

export type Status =
	| "ready"
	| "playing"
	| "paused"
	| "caught"
	| "cleared"
	| "over";

export interface Game {
	status: Status;
	rng: number;
	tick: number;
	level: number;
	lives: number;
	score: number;
	/** Whether the extra life has been earned. */
	extraLife: boolean;
	/** Counts new levels and restarts after being caught. */
	round: number;
	/** Per tile: is it tunnel (true) or earth (false)? */
	open: boolean[];
	seeds: boolean[];
	mouse: number;
	mouseJumps: number;
	/** The tile the mouse last stepped from. */
	mouseFrom: number;
	/** Whether it went straight on there, so a late turn is still possible. */
	wentStraight: boolean;
	/** Tick at which the mouse can step again. */
	mouseReadyAt: number;
	/** How many ticks the mouse's current step takes. */
	mouseStepTicks: number;
	dir: Dir;
	/**
	 * Latest requested direction, taken at the first tile that allows it. During
	 * an interlude, only what was pressed since it began: the next round starts
	 * with it.
	 */
	want: Dir | null;
	beetles: Beetle[];
	/** Where this level's bonus food is, if it is out. */
	bonus: number | null;
	/** Puffballs not yet popped. */
	puffballs: number[];
	/** Beetles knocked home since the last puffball. */
	knocks: number;
	/** Ticks left in the pause after a beetle is knocked home. */
	pause: number;
}

export type Action =
	| { type: "start"; seed: number }
	| { type: "steer"; dir: Dir }
	| { type: "tick" | "continue" | "pause" | "togglePause" };

/** Mulberry32, with its state exposed so it can be stored in the game. */
class Rng {
	state: number;
	constructor(state: number) {
		this.state = state;
	}
	below(n: number) {
		this.state = (this.state + 0x6d2b79f5) | 0;
		let t = this.state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
	}
	pick<T>(items: T[]): T {
		return items[this.below(items.length)];
	}
}

/**
 * The left half of the map, up to the middle column; the right half mirrors it.
 * "#" is earth, "." a tunnel with a seed, "o" one with a puffball, and " " an
 * empty one: round the nest, so the mouse can keep its distance, and along the
 * side tunnels.
 */
const MAP = [
	"############",
	"#..........#",
	"#.######.#.#",
	"#o#...#..#..",
	"#...#.#.###.",
	"#.###.#...#.",
	"#.......#.#.",
	"#####.###.#.",
	"#.....#.....",
	"#.#####.####",
	"#......     ",
	"###.### ####",
	"   ..   ####",
	"###.### ####",
	"#...#..     ",
	"#.###.#.####",
	"#.....#....#",
	"###.######.#",
	"#..o........",
	"#.####.#.###",
	"#.####.#...#",
	"#......#.#.#",
	"#.######.#.#",
	"#..........#",
	"############",
];
const TILES = Array.from({ length: COLS * ROWS }, (_, at) => {
	const x = at % COLS;
	const y = Math.floor(at / COLS);
	return MAP[y][Math.min(x, COLS - 1 - x)];
});
const OPEN = TILES.map((t) => t !== "#");
const SEEDS = TILES.map((t, at) => t === "." && at !== START_TILE);
const PUFFBALLS = [...TILES.keys()].filter((at) => TILES[at] === "o");

const beetleCount = (level: number) => Math.min(level + 2, BEETLES.length);

/** The level from which the mouse runs at full speed. */
const FULL_SPEED_LEVEL = 5;
/**
 * Ticks between mouse steps: 80% of full speed on levels 1–2, 90% on 3–4 and
 * full speed from FULL_SPEED_LEVEL.
 */
const mousePeriod = (level: number) =>
	ticks(level < 3 ? 225 : level < FULL_SPEED_LEVEL ? 200 : 180);

/**
 * Beetle speed as a share of the mouse's, for levels 1–2, 3–4, 5–6, 7–8, 9–10
 * and 11 on.
 */
const BEETLE_SHARE = [0.7, 0.75, 0.8, 0.86, 0.9, 0.95];
/** How much slower the mouse goes while eating a seed, per two levels. */
const EAT_SLOWDOWN = [0.09, 0.1, 0.11, 0.12, 0.13];
/** The same as BEETLE_SHARE, for dizzy beetles. */
const DIZZY_SHARE = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65];
/** The same as BEETLE_SHARE, for beetles in the side tunnel. */
const TUNNEL_SHARE = [0.4, 0.42, 0.44, 0.46, 0.48, 0.5];
const inTunnel = (at: number) => at % COLS === 0 || at % COLS === COLS - 1;

/** Ticks between steps at a share of the mouse's speed; always slower. */
const periodAt = (level: number, share: number) => {
	const mouse = mousePeriod(level);
	return Math.max(mouse + 1, Math.round(mouse / share));
};
/** Picks this level's entry from a table with one entry per two levels. */
const byLevel = <T>(table: readonly T[], level: number) =>
	table[Math.min(Math.floor((level - 1) / 2), table.length - 1)];

export const bonusFor = (level: number) => byLevel(BONUSES, level);

const beetlePeriod = (level: number) =>
	periodAt(level, byLevel(BEETLE_SHARE, level));
const dizzyPeriod = (level: number) =>
	periodAt(level, byLevel(DIZZY_SHARE, level));

const tunnelPeriod = (level: number) =>
	periodAt(level, byLevel(TUNNEL_SHARE, level));

/** How long a puffball keeps beetles dizzy. */
const dizzyTicks = (level: number) => ticks(Math.max(3600, 7200 - 600 * level));

export const isDizzy = (game: Game, beetle: Beetle) =>
	beetle.dizzyUntil > game.tick;

/** Ticks for the mouse's step onto a tile: slower if it eats a seed there. */
const mouseStep = (level: number, eats: boolean) =>
	eats
		? Math.round(mousePeriod(level) / (1 - byLevel(EAT_SLOWDOWN, level)))
		: mousePeriod(level);

/** Everyone back to their starting tiles. */
const positions = (level: number) => ({
	tick: 0,
	mouse: START_TILE,
	mouseJumps: 0,
	mouseFrom: START_TILE,
	wentStraight: false,
	mouseReadyAt: 0,
	mouseStepTicks: mousePeriod(level),
	dir: "right" as Dir,
	want: null,
	beetles: BEETLES.slice(0, beetleCount(level)).map(
		(beetle, i): Beetle => ({
			...beetle,
			dir: "up",
			jumps: 0,
			leaveAt: i * NEST_WAIT,
			readyAt: beetlePeriod(level),
			stepTicks: beetlePeriod(level),
			dizzyUntil: 0,
			runUntil: 0,
			reverse: false,
		}),
	),
	bonus: null,
	knocks: 0,
	pause: 0,
});

function enterLevel(game: Game, level: number): Game {
	return {
		...game,
		...positions(level),
		status: "playing",
		level,
		round: game.round + 1,
		seeds: SEEDS,
		puffballs: PUFFBALLS,
	};
}

const newGame = (seed: number): Game =>
	enterLevel(
		{
			...positions(1),
			status: "ready",
			rng: seed,
			level: 1,
			lives: START_LIVES,
			score: 0,
			extraLife: false,
			round: 0,
			open: OPEN,
			seeds: SEEDS,
			puffballs: PUFFBALLS,
		},
		1,
	);

/** A fixed burrow shown behind the start screen (and during server rendering). */
export const initialGame: Game = { ...newGame(7), status: "ready" };

const passable = (game: Game, at: number) => game.open[at];

/** Steps from every reachable tile to `target`; unreachable tiles are absent. */
function distancesTo(game: Game, target: number): Map<number, number> {
	const distances = new Map([[target, 0]]);
	// A Map iterates over entries added during the loop, so it is also the queue.
	for (const [at, distance] of distances) {
		for (const dir of DIRS) {
			const next = stepFrom(at, dir);
			if (!distances.has(next) && passable(game, next)) {
				distances.set(next, distance + 1);
			}
		}
	}
	return distances;
}

/** Where an ambusher lies in wait: up the road the mouse is facing. */
function aheadOfMouse(game: Game): number {
	let at = game.mouse;
	for (let i = 0; i < AMBUSH_AHEAD; i++) {
		const next = stepFrom(at, game.dir);
		if (!passable(game, next)) break;
		at = next;
	}
	return at;
}

/**
 * Where a flanker heads: draw a line from the tracker to a point just ahead of
 * the mouse, then carry on as far again. Takes the open tile nearest to that.
 */
function acrossFromTracker(game: Game): number {
	const tracker = game.beetles.find((beetle) => beetle.kind === "tracker");
	if (!tracker) return game.mouse;
	const place = (at: number) => [at % COLS, Math.floor(at / COLS)];
	const [mouseX, mouseY] = place(game.mouse);
	const [trackerX, trackerY] = place(tracker.at);
	const ahead = game.dir === "up" || game.dir === "left" ? -FLANK_AHEAD : FLANK_AHEAD;
	const sideways = game.dir === "left" || game.dir === "right";
	const aimX = 2 * (mouseX + (sideways ? ahead : 0)) - trackerX;
	const aimY = 2 * (mouseY + (sideways ? 0 : ahead)) - trackerY;

	let nearest = game.mouse;
	let least = Infinity;
	for (const at of game.open.keys()) {
		if (!passable(game, at)) continue;
		const [x, y] = place(at);
		const gap = (x - aimX) ** 2 + (y - aimY) ** 2;
		if (gap < least) {
			least = gap;
			nearest = at;
		}
	}
	return nearest;
}

const inNest = (at: number) => {
	const x = at % COLS;
	const y = Math.floor(at / COLS);
	return (
		(y === NEST.y && x >= NEST.left && x <= NEST.right) ||
		(x === MIDDLE && y === NEST.y - 1)
	);
};

/** Heads for the middle of the nest, then up and out. */
function leaveNest(game: Game, beetle: Beetle): Beetle {
	const x = beetle.at % COLS;
	const dir = x < MIDDLE ? "right" : x > MIDDLE ? "left" : "up";
	const at = stepFrom(beetle.at, dir);
	if (game.tick < beetle.leaveAt || !(inNest(at) || passable(game, at))) {
		return beetle;
	}
	return { ...beetle, dir, at };
}

/** 1 if the move went round through the side tunnel, otherwise 0. */
const wrapped = (from: number, to: number) =>
	Math.abs((from % COLS) - (to % COLS)) > 1 ? 1 : 0;

/** Whether a wave's scatter is on, this many ticks into a life. */
function isScattering(tick: number): boolean {
	let intoWave = tick;
	for (let wave = 0; ; wave++) {
		const scatter = SCATTER_TICKS[Math.min(wave, SCATTER_TICKS.length - 1)];
		if (intoWave < scatter + CHASE_TICKS) return intoWave < scatter;
		intoWave -= scatter + CHASE_TICKS;
	}
}

/** Where a beetle is heading, as distances to it, or null to wander. */
function quarry(
	game: Game,
	beetle: Beetle,
	toMouse: Map<number, number>,
): Map<number, number> | null {
	const gap = toMouse.get(beetle.at) ?? Infinity;
	if (beetle.kind === "raider") {
		if (game.tick >= beetle.runUntil) return toMouse;
		// Nearest to "minus the distance" is furthest from the mouse.
		return new Map([...toMouse].map(([at, distance]) => [at, -distance]));
	}

	if (isScattering(game.tick)) return null;
	if (gap <= POUNCE_RANGE) return toMouse;
	if (beetle.kind === "ambusher") return distancesTo(game, aheadOfMouse(game));
	if (beetle.kind === "flanker") {
		return distancesTo(game, acrossFromTracker(game));
	}
	return toMouse;
}

/**
 * Decides whether a raider runs away or charges. It loses its nerve once each
 * time it comes near: when its run is over it charges, however close it is.
 */
function checkNerve(
	game: Game,
	beetle: Beetle,
	toMouse: Map<number, number>,
): Beetle {
	const gap = toMouse.get(beetle.at) ?? Infinity;
	if (gap > RAIDER_NEAR) return { ...beetle, runUntil: 0 };
	return beetle.runUntil === 0
		? { ...beetle, runUntil: game.tick + raiderRunTicks(game.level) }
		: beetle;
}

function moveBeetle(
	game: Game,
	beetle: Beetle,
	toMouse: Map<number, number>,
	rng: Rng,
): Beetle {
	if (inNest(beetle.at)) return leaveNest(game, beetle);
	const dizzy = isDizzy(game, beetle);
	if (beetle.kind === "raider" && !dizzy) {
		beetle = checkNerve(game, beetle, toMouse);
	}

	const exits = DIRS.filter((dir) => passable(game, stepFrom(beetle.at, dir)));
	const back = OPPOSITE[beetle.dir];
	const onward = exits.filter((d) => d !== back);
	const choices = onward.length > 0 ? onward : exits;
	let dir: Dir;
	if (beetle.reverse && exits.includes(back)) {
		dir = back;
	} else {
		const route = dizzy ? null : quarry(game, beetle, toMouse);
		if (route) {
			const distance = (d: Dir) =>
				route.get(stepFrom(beetle.at, d)) ?? Infinity;
			dir = choices.reduce((best, d) =>
				distance(d) < distance(best) ? d : best,
			);
		} else {
			dir = rng.pick(choices);
		}
	}
	const at = stepFrom(beetle.at, dir);
	return {
		...beetle,
		dir,
		at,
		jumps: beetle.jumps + wrapped(beetle.at, at),
		reverse: false,
	};
}

/** Moves a beetle that is due to step, and times its next step. */
function stepBeetle(
	game: Game,
	beetle: Beetle,
	toMouse: Map<number, number>,
	rng: Rng,
): Beetle {
	const moved = moveBeetle(game, beetle, toMouse, rng);
	// Dizzy beetles are slower, and the side tunnel slows them down too.
	let stepTicks = isDizzy(game, moved)
		? dizzyPeriod(game.level)
		: beetlePeriod(game.level);
	if (inTunnel(beetle.at) || inTunnel(moved.at)) {
		stepTicks = Math.max(stepTicks, tunnelPeriod(game.level));
	}
	return { ...moved, readyAt: game.tick + stepTicks, stepTicks };
}

/** Settles the mouse sharing a tile with beetles: knocked home, or caught. */
function meetBeetles(game: Game): Game {
	const met = game.beetles.filter((beetle) => beetle.at === game.mouse);
	if (met.length === 0) return game;
	if (met.some((beetle) => !isDizzy(game, beetle))) {
		const lives = game.lives - 1;
		const status = lives > 0 ? "caught" : "over";
		return { ...game, lives, status, want: null };
	}
	const next = { ...game, pause: KNOCK_PAUSE_TICKS };
	next.beetles = game.beetles.map((beetle) => {
		if (beetle.at !== game.mouse) return beetle;
		next.knocks += 1;
		next.score += knockPoints(next.knocks);
		return {
			...beetle,
			at: tile(MIDDLE, NEST.y),
			dir: "up",
			jumps: beetle.jumps + 1,
			leaveAt: game.tick + NEST_WAIT,
			readyAt: game.tick + beetlePeriod(game.level),
			stepTicks: beetlePeriod(game.level),
			dizzyUntil: 0,
			runUntil: 0,
			reverse: false,
		};
	});
	return next;
}

/** Puts the mouse on a tile: it eats what is there and meets any beetles. */
function enterTile(game: Game, mouse: number, dir: Dir): Game {
	const stepTicks = mouseStep(game.level, game.seeds[mouse]);
	const next: Game = {
		...game,
		mouse,
		dir,
		mouseJumps: game.mouseJumps + wrapped(game.mouse, mouse),
		mouseReadyAt: game.tick + stepTicks,
		mouseStepTicks: stepTicks,
	};
	if (game.seeds[mouse]) {
		next.seeds = [...game.seeds];
		next.seeds[mouse] = false;
		next.score += SEED_POINTS;
	}
	if (game.puffballs.includes(mouse)) {
		next.puffballs = game.puffballs.filter((at) => at !== mouse);
		next.knocks = 0;
		const dizzyUntil = game.tick + dizzyTicks(game.level);
		next.beetles = game.beetles.map((beetle) =>
			inNest(beetle.at) ? beetle : { ...beetle, dizzyUntil, reverse: true },
		);
	}
	if (game.bonus === mouse) {
		next.bonus = null;
		next.score += bonusFor(game.level).points;
	}
	const met = meetBeetles(next);
	if (met.seeds.includes(true)) return met;
	// The last seed clears the level, even with a beetle sitting on it.
	const cleared = met.status === "playing" ? met : next;
	const score = cleared.score + LEVEL_POINTS;
	return { ...cleared, status: "cleared", score, want: null };
}

function moveMouse(game: Game): Game {
	const dir = [game.want, game.want && game.dir].find(
		(d) => d && passable(game, stepFrom(game.mouse, d)),
	);
	if (!dir) return game;
	const wentStraight = dir === game.dir;
	const next = { ...game, mouseFrom: game.mouse, wentStraight };
	return enterTile(next, stepFrom(game.mouse, dir), dir);
}

/**
 * Notes the requested direction for the next junction. If the mouse has only
 * just gone straight past a tile where it could have gone that way, it goes back
 * and does: on screen it has barely moved, so the press was meant for that tile.
 * If it turned at that tile, the press is for the next one.
 */
function steer(game: Game, want: Dir): Game {
	const next = { ...game, want };
	if (game.pause > 0) return next;
	const sinceStep = game.tick - (game.mouseReadyAt - game.mouseStepTicks);
	const reversing = want === OPPOSITE[game.dir];
	const target = reversing ? game.mouseFrom : stepFrom(game.mouseFrom, want);
	if (
		want === game.dir ||
		game.mouseReadyAt === 0 ||
		sinceStep >= LATE_TURN_TICKS ||
		(reversing ? game.mouse === game.mouseFrom : !game.wentStraight) ||
		(!reversing && passable(game, stepFrom(game.mouse, want))) ||
		!passable(game, target) ||
		// Never slip through a beetle that is right behind.
		game.beetles.some((beetle) => beetle.at === game.mouseFrom)
	) {
		return next;
	}
	return enterTile({ ...next, wentStraight: false }, target, want);
}

function advance(game: Game): Game {
	// The clock stops too, so no one's timers run out during the pause.
	if (game.pause > 0) return { ...game, pause: game.pause - 1 };
	const rng = new Rng(game.rng);
	const tick = game.tick + 1;
	let next: Game = { ...game, tick };

	// The mouse and beetles move one after another, so they can never swap
	// tiles and slip past each other.
	if (tick >= next.mouseReadyAt) {
		next = moveMouse(next);
		if (next.status !== "playing" || next.pause > 0) return next;
	}
	if (next.beetles.some((beetle) => tick >= beetle.readyAt)) {
		const toMouse = distancesTo(next, next.mouse);
		const current = next;
		next.beetles = next.beetles.map((beetle) =>
			tick >= beetle.readyAt
				? stepBeetle(current, beetle, toMouse, rng)
				: beetle,
		);
		next = meetBeetles(next);
		if (next.status !== "playing") return next;
	}
	if (tick % BONUS_PERIOD === 0 && next.bonus === null) {
		// Not next to the mouse either, so it is never eaten the frame it appears.
		const near = [next.mouse, ...DIRS.map((dir) => stepFrom(next.mouse, dir))];
		const free = [...next.open.keys()].filter(
			(at) =>
				passable(next, at) && !near.includes(at) && !next.puffballs.includes(at),
		);
		next.bonus = rng.pick(free);
	}
	next.rng = rng.state;
	return next;
}

/** Gives the extra life once the score reaches EXTRA_LIFE_POINTS. */
function checkExtraLife(game: Game): Game {
	if (
		game.extraLife ||
		game.status === "over" ||
		game.score < EXTRA_LIFE_POINTS
	) {
		return game;
	}
	return { ...game, extraLife: true, lives: game.lives + 1 };
}

/** The short break after being caught or clearing a level. */
export const isInterlude = ({ status }: Game) =>
	status === "caught" || status === "cleared";

/** Leaves the interlude, if there is one. */
function proceed(game: Game): Game {
	const { want } = game;
	if (game.status === "cleared") {
		return { ...enterLevel(game, game.level + 1), want };
	}
	if (game.status === "caught") {
		return {
			...game,
			...positions(game.level),
			status: "playing",
			round: game.round + 1,
			want,
		};
	}
	return game;
}

export function reducer(game: Game, action: Action): Game {
	const playing = game.status === "playing";
	switch (action.type) {
		case "start":
			return newGame(action.seed);
		case "continue":
			return proceed(game);
		case "pause": {
			// Finish any interlude first, so play can't restart while paused.
			const next = proceed(game);
			return next.status === "playing" ? { ...next, status: "paused" } : next;
		}
		case "togglePause":
			if (playing) return { ...game, status: "paused" };
			return game.status === "paused" ? { ...game, status: "playing" } : game;
		case "steer":
			if (playing) return checkExtraLife(steer(game, action.dir));
			return isInterlude(game) ? { ...game, want: action.dir } : game;
		case "tick": {
			let next = game;
			for (let i = 0; i < FRAME_TICKS && next.status === "playing"; i++) {
				next = advance(next);
			}
			return checkExtraLife(next);
		}
	}
}
