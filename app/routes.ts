import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
	index("routes/home.tsx"),
	route("tetris", "routes/tetris.tsx"),
	route("burrow", "routes/burrow.tsx"),
] satisfies RouteConfig;
