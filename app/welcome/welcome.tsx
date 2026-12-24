import { Link } from "react-router";

const GAMES = [
	{
		to: "/tetris",
		name: "Tetris",
		description: "Stack the blocks and clear lines.",
	},
	{
		to: "/burrow",
		name: "Burrow",
		description: "Collect seeds and dodge beetles underground.",
	},
];

export function Welcome() {
	return (
		<main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center px-6 py-16">
			<p className="text-lg text-gray-600 dark:text-gray-400">
				Hi, I&apos;m
			</p>
			<h1 className="mt-2 text-5xl font-bold tracking-tight text-gray-950 sm:text-7xl dark:text-white">
				Digitebs
			</h1>
			<p className="mt-6 text-xl text-gray-600 sm:text-2xl dark:text-gray-400">
				Software engineer. Welcome to my portfolio.
			</p>

			<section className="mt-16">
				<h2 className="text-lg font-semibold text-gray-950 dark:text-white">
					Games
				</h2>
				<ul className="mt-4 grid gap-4 sm:grid-cols-3">
					{GAMES.map(({ to, name, description }) => (
						<li key={to}>
							<Link
								to={to}
								className="block h-full rounded-xl border border-gray-200 p-4 hover:border-gray-400 hover:bg-gray-50 dark:border-gray-800 dark:hover:border-gray-600 dark:hover:bg-gray-900"
							>
								<h3 className="font-medium text-gray-950 dark:text-white">
									{name}
								</h3>
								<p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
									{description}
								</p>
							</Link>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
