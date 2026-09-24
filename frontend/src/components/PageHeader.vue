<script lang="ts">
import { defineComponent } from "vue";

// Page title + lead subtitle shared by the content views' page headers.
export default defineComponent({
	name: "PageHeader",
	props: {
		title: { type: String, required: true },
		lead: { type: String, default: "" },
	},
});
</script>

<template>
	<header>
		<h1 class="page-title">{{ title }}</h1>
		<p v-if="lead" class="page-lead">{{ lead }}</p>
	</header>
</template>
