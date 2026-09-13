<script lang="ts">
import { defineComponent } from "vue";
import NavBar from "../nav/NavBar.vue";



export default defineComponent({
	components: { NavBar },
	data() {
		return {
		};
	},
	mounted() {
	},
	methods: {

	},
});
</script>

<template>
	<nav-bar>
		<template #header-actions>
			<slot name="header-actions" />
		</template>
	</nav-bar>
	<main class="flex-1 px-6 py-8">
		<slot />
	</main>
</template>
