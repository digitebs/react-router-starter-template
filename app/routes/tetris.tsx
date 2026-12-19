import type { Route } from "./+types/tetris";
import { Tetris } from "../tetris/tetris";

export function meta({}: Route.MetaArgs) {
	return [
		{ title: "Tetris | Digitebs" },
		{ name: "description", content: "Play Tetris in your browser." },
	];
}

export default function TetrisRoute() {
	return <Tetris />;
}
