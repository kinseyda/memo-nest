import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
	plugins: [vue(), tailwindcss()],
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
			"@shared": fileURLToPath(new URL("../shared", import.meta.url)),
		},
	},
	server: {
		// Pre-transform the lazy route views at startup so the first visit to a
		// screen doesn't wait on compilation.
		warmup: {
			clientFiles: [
				"./src/main.ts",
				"./src/App.vue",
				"./src/components/views/*.vue",
				"./src/components/journals/*.vue",
			],
		},
		watch: {
			// Docker bind mounts sometimes miss fs events; poll in that case.
			usePolling: process.env.VITE_USE_POLLING === "true",
		},
	},
	// Pre-bundle dependencies up front so a lazy import can't trigger a
	// re-optimization and full page reload mid-session.
	optimizeDeps: {
		include: [
			"vue",
			"vue-router",
			"pinia",
			"reka-ui",
			"motion-v",
			"@vueuse/core",
			"@trpc/client",
			"supertokens-web-js",
			"marked",
			"dompurify",
			"vue-sonner",
		],
	},
	build: {
		rolldownOptions: {
			output: {
				// The framework runtime is needed by the app shell itself, and
				// changes far less often than app code. Splitting it out lets the
				// shell keep its own chunk stable across deploys, so a release
				// invalidates the app chunks without also invalidating the
				// framework. Everything else is left to the automatic splitting,
				// which already follows the dynamic imports.
				codeSplitting: {
					groups: [
						{
							name: "framework",
							test: /[\\/]node_modules[\\/](vue|@vue|pinia|vue-router)[\\/]/,
							priority: 20,
						},
					],
				},
			},
		},
	},
});
