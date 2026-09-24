<script lang="ts">
import { defineComponent } from "vue";

// Centered auth-screen shell (sign-in, sign-up, password reset). Each auth
// view keeps its own panel/form markup in the slot; only the framing changes.
export default defineComponent({
	name: "AuthShell",
	props: {
		title: { type: String, default: "MemoNest" },
		subtitle: { type: String, required: true },
	},
});
</script>

<template>
	<div class="flex min-h-screen items-center justify-center px-4 py-10">
		<div class="w-full max-w-sm">
			<header class="mb-8 text-center">
				<h1 class="text-2xl font-bold tracking-tight text-foreground">
					{{ title }}
				</h1>
				<p class="mt-1 text-sm text-muted-foreground">{{ subtitle }}</p>
			</header>
			<slot />
		</div>
	</div>
</template>
