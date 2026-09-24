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
		watch: {
			// Docker bind mounts sometimes miss fs events; poll in that case.
			usePolling: process.env.VITE_USE_POLLING === "true",
		},
	},
});
