import { defineStore } from "pinia";
import { ref } from "vue";

export const useLayoutStore = defineStore("layout", () => {
	const layout = ref<"sidebar" | "dock">("sidebar");

	function update() {
		layout.value = window.innerHeight > window.innerWidth ? "dock" : "sidebar";
	}

	return { layout, update };
});
