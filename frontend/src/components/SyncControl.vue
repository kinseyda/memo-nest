<script lang="ts">
import { defineComponent } from "vue";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";
import { useSyncStore } from "@/stores/sync";
import { syncEngine } from "@/lib/sync";

export default defineComponent({
	name: "SyncControl",
	data() {
		return {
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
			syncStore: useSyncStore(),
		};
	},
	computed: {
		show(): boolean {
			// A device-local account never syncs, so the status would only ever
			// mislead ("Synced" from another account's history, "Offline" for a
			// mode, not a connection).
			if (this.sessionStore.isLocalAccount) return false;
			return (
				this.syncStore.syncing ||
				this.syncStore.pendingCount > 0 ||
				this.syncStore.lastError !== null ||
				!this.connectivity.isOnline ||
				this.syncStore.lastSyncAt !== null
			);
		},
		label(): string {
			let text = "";
			if (this.syncStore.syncing) {
				text = "Syncing…";
			} else if (!this.connectivity.isOnline) {
				text =
					this.syncStore.pendingCount > 0
						? `${this.syncStore.pendingCount} pending · Offline`
						: "Offline";
			} else if (this.syncStore.lastError) {
				text = "Sync failed";
			}
			// The last sync time is always visible once a sync has ever
			// succeeded, whatever the current state.
			if (this.syncStore.lastSyncAt !== null) {
				const synced = `Synced ${this.timeLabel(this.syncStore.lastSyncAt)}`;
				text = text ? `${text} · ${synced}` : synced;
			}
			return text;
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
		sync() {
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
	<button
		v-if="show"
		type="button"
		class="flex cursor-pointer items-center gap-2 border border-border bg-card px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
		:title="`Sync now · ${detail}`"
		@click="sync"
	>
		<span
			v-if="syncStore.syncing"
			class="h-2 w-2 animate-pulse rounded-full bg-emerald-400"
		/>
		<span
			v-else-if="syncStore.lastError"
			class="h-2 w-2 rounded-full bg-red-400"
		/>
		<span
			v-else-if="!connectivity.isOnline"
			class="h-2 w-2 rounded-full bg-zinc-400"
		/>
		<span v-else class="h-2 w-2 rounded-full bg-emerald-500" />
		<span class="group-data-[collapsible=icon]:hidden">{{ label }}</span>
	</button>
</template>
