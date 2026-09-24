<script lang="ts">
import { defineComponent } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import EmptyState from "@/components/EmptyState.vue";

export default defineComponent({
	name: "ReportsView",
	components: { PageHeader, EmptyState },
});
</script>

<template>
	<section class="page page--wide">
		<PageHeader title="Reports" lead="Overview of the last 30 days" />

		<EmptyState text="Reports are not available yet." />
	</section>
</template>
