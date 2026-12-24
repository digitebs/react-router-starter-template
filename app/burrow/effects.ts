import { type Game, bonusFor, knockPoints } from "./game";

export type EffectKind =
	| "seed"
	| "puffball"
	| "bonus"
	| "knock"
	| "caught"
	| "cleared"
	| "life";

/** A short visual flourish, played once at a tile. */
export interface Effect {
	key: string;
	kind: EffectKind;
	at: number;
	/** Points to show floating up, if any. */
	points?: number;
	/** Words to show floating up, above any points. */
	label?: string;
}

/** How long effects stay on the board; every animation is shorter than this. */
export const EFFECT_MS = 1000;

/** Works out what just happened from the game before and after a step. */
export function effectsBetween(before: Game, after: Game): Effect[] {
	// Anything else is a new round being set up, not play. React can skip states,
	// so the next round may have begun without the end of the last one being seen.
	if (
		before === after ||
		before.status !== "playing" ||
		before.round !== after.round
	) {
		return [];
	}

	const effects: Effect[] = [];
	const add = (
		kind: EffectKind,
		at: number,
		points?: number,
		label?: string,
	) => {
		const key = [kind, after.round, after.tick, at, points].join();
		effects.push({ key, kind, at, points, label });
	};

	if (before.seeds !== after.seeds) {
		before.seeds.forEach((seed, at) => {
			if (seed && !after.seeds[at]) add("seed", at);
		});
	}
	for (const at of before.puffballs) {
		if (!after.puffballs.includes(at)) add("puffball", at);
	}
	// A new bonus can appear in the same frame the old one is eaten.
	if (before.bonus !== null && after.bonus !== before.bonus) {
		add("bonus", before.bonus, bonusFor(before.level).points);
	}
	const knocked = after.beetles.filter(
		// Only beetles sent home are put back on a wait to leave.
		(beetle, i) => beetle.leaveAt > before.beetles[i].leaveAt,
	).length;
	for (let i = knocked - 1; i >= 0; i--) {
		add("knock", after.mouse, knockPoints(after.knocks - i));
	}
	if (after.status === "caught" || after.status === "over") {
		add("caught", after.mouse);
	}
	if (after.status === "cleared") add("cleared", after.mouse);
	// Not by counting lives: one can be won and lost in the same step.
	if (after.extraLife && !before.extraLife) {
		add("life", after.mouse, undefined, "+1 life");
	}
	return effects;
}
