import type { Route } from "./+types/burrow";
import { Burrow } from "../burrow/burrow";

export function meta({}: Route.MetaArgs) {
	return [
		{ title: "Burrow | Digitebs" },
		{
			name: "description",
			content: "Collect seeds and dodge beetles in an underground maze.",
		},
	];
}

export default function BurrowRoute() {
	return <Burrow />;
}
