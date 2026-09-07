import { defineStore } from "pinia";
import { ref } from "vue";

export const useLayoutStore = defineStore("layout", () => {
	const layout = ref<"horizontal" | "vertical">("horizontal");

	function update() {
		layout.value =
			window.innerHeight > window.innerWidth ? "vertical" : "horizontal";
	}

	return { layout, update };
});
