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
	{
		to: "https://tailwhack.digitebs.workers.dev",
		name: "Tailwhack",
		description: "Whack crabs with a dino's tail in a 3D platformer.",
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
			<a
				href="https://github.com/digitebs"
				rel="me"
				className="mt-6 inline-flex items-center gap-2 self-start font-medium text-gray-950 hover:underline dark:text-white"
			>
				<svg
					viewBox="0 0 16 16"
					fill="currentColor"
					className="size-5"
					aria-hidden
				>
					<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
				</svg>
				GitHub
			</a>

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
