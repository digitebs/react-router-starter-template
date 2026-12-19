import type { Route } from "./+types/home";
import { Welcome } from "../welcome/welcome";

export function meta({}: Route.MetaArgs) {
	return [
		{ title: "Digitebs | Software Engineer" },
		{
			name: "description",
			content: "Digitebs is the portfolio of a software engineer.",
		},
	];
}

export default function Home() {
	return <Welcome />;
}
