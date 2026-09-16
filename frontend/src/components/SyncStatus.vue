<script lang="ts">
import { defineComponent } from "vue";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSyncStore } from "@/stores/sync";
import { syncEngine } from "@/lib/sync";

export default defineComponent({
	name: "SyncStatus",
	data() {
		return {
			connectivity: useConnectivityStore(),
			syncStore: useSyncStore(),
		};
	},
	computed: {
		show(): boolean {
			return (
				this.syncStore.syncing ||
				this.syncStore.pendingCount > 0 ||
				this.syncStore.lastError !== null ||
				(this.connectivity.isOnline && this.syncStore.lastSyncAt !== null)
			);
		},
		label(): string {
			if (this.syncStore.syncing) return "Syncing…";
			if (!this.connectivity.isOnline && this.syncStore.pendingCount > 0) {
				return `${this.syncStore.pendingCount} pending`;
			}
			if (this.syncStore.lastError) return "Sync failed";
			if (this.syncStore.lastSyncAt !== null) {
				return `Synced ${this.timeLabel(this.syncStore.lastSyncAt)}`;
			}
			return "";
		},
		detail(): string {
			const parts: string[] = [];
			if (this.syncStore.pendingCount > 0) {
				const n = this.syncStore.pendingCount;
				parts.push(n === 1 ? "1 change queued" : `${n} changes queued`);
			}
			if (this.syncStore.lastError) parts.push(this.syncStore.lastError);
			if (this.syncStore.lastSyncAt !== null) {
				parts.push(`Last synced ${this.timeLabel(this.syncStore.lastSyncAt)}`);
			}
			return parts.join(" · ");
		},
	},
	methods: {
		retry() {
			void syncEngine.syncNow();
		},
		timeLabel(timestamp: number): string {
			return new Date(timestamp).toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit",
			});
		},
	},
});
</script>

<template>
	<div
		v-if="show"
		class="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground"
		:title="detail"
	>
		<span
			v-if="syncStore.syncing"
			class="h-2 w-2 animate-pulse rounded-full bg-emerald-400"
		/>
		<span
			v-else-if="syncStore.lastError"
			class="h-2 w-2 rounded-full bg-red-400"
		/>
		<span v-else class="h-2 w-2 rounded-full bg-emerald-500" />
		<span>{{ label }}</span>
		<template v-if="syncStore.lastError && !syncStore.syncing">
			<button
				type="button"
				class="rounded-full border border-border px-2 py-0.5 text-[11px] text-foreground transition-colors hover:bg-accent"
				@click="retry"
			>
				Retry
			</button>
		</template>
	</div>
</template>