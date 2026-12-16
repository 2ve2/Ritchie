import "./index.css";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { Direction } from "radix-ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PageError, PageNotFound } from "./components/error-states.tsx";
import { routeTree } from "./routeTree.gen.ts";

const router = createRouter({
	routeTree,
	defaultErrorComponent: PageError,
	defaultNotFoundComponent: PageNotFound,
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

createRoot(root).render(
	<StrictMode>
		{/* Radix components read direction from here; <html dir="rtl"> sets it for CSS. */}
		<Direction.Provider dir="rtl">
			<RouterProvider router={router} />
		</Direction.Provider>
	</StrictMode>,
);
