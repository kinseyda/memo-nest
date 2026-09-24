<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
	name: "AppLogo",
});
</script>

<template>
	<div aria-hidden="true" class="app-logo" />
</template>

<style scoped>
.app-logo {
	/* Render favicon.svg as a mask so the motif takes the inherited
	   text color (currentColor) and stays theme responsive. */
	-webkit-mask-image: url("/favicon.svg");
	-webkit-mask-size: contain;
	-webkit-mask-position: center;
	-webkit-mask-repeat: no-repeat;
	mask-image: url("/favicon.svg");
	mask-size: contain;
	mask-position: center;
	mask-repeat: no-repeat;
	background-color: currentColor;
}
</style>
