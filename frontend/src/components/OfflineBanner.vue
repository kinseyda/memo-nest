<script lang="ts">
import { defineComponent } from "vue";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSyncStore } from "@/stores/sync";

export default defineComponent({
	name: "OfflineBanner",
	data() {
		return {
			connectivity: useConnectivityStore(),
			syncStore: useSyncStore(),
		};
	},
	computed: {
		hasPending(): boolean {
			return this.syncStore.pendingCount > 0;
		},
		pendingLabel(): string {
			const n = this.syncStore.pendingCount;
			return n === 1
				? "1 change waiting to sync"
				: `${n} changes waiting to sync`;
		},
	},
});
</script>

<template>
	<div
		v-if="!connectivity.isOnline"
		class="flex items-center justify-between gap-4 border-b border-amber-700 bg-amber-500/10 px-6 py-3 text-sm text-amber-700 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-300"
	>
		<span>Offline — showing saved data.</span>
		<span v-if="hasPending">{{ pendingLabel }}.</span>
	</div>
</template>