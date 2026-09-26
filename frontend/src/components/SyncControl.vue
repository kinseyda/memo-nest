<script lang="ts">
import { defineComponent } from "vue";
import ResumeSyncDialog from "@/components/auth/ResumeSyncDialog.vue";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";
import { useSyncStore } from "@/stores/sync";
import { syncEngine } from "@/lib/sync";

export default defineComponent({
	name: "SyncControl",
	components: { ResumeSyncDialog },
	data() {
		return {
			authOpen: false,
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
				this.syncStore.awaitingAuth ||
				!this.connectivity.isOnline ||
				this.syncStore.lastSyncAt !== null
			);
		},
		// The journal is open but there is no session to sync it with, so this is
		// an invitation to sign in rather than a failure. Held back while the link
		// is down, because a password prompt cannot succeed without a connection
		// and "Offline" is the more useful thing to say.
		needsAuth(): boolean {
			return this.syncStore.awaitingAuth && this.connectivity.isOnline;
		},
		label(): string {
			let text = "";
			if (this.syncStore.syncing) {
				text = "Syncing…";
			} else if (this.needsAuth) {
				text =
					this.syncStore.pendingCount > 0
						? `${this.syncStore.pendingCount} pending · Sign in to sync`
						: "Sign in to sync";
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
			if (this.needsAuth) {
				parts.push("Signed out · tap to sign in and sync");
			} else if (this.syncStore.lastError) {
				parts.push(this.syncStore.lastError);
			}
			if (this.syncStore.lastSyncAt !== null) {
				parts.push(`Last synced ${this.timeLabel(this.syncStore.lastSyncAt)}`);
			}
			return parts.join(" · ");
		},
		title(): string {
			return `${this.needsAuth ? "Sign in to sync" : "Sync now"} · ${this.detail}`;
		},
	},
	methods: {
		sync() {
			// With no session a retry cannot succeed, so the tap opens the prompt
			// that can actually move things forward instead of firing a request
			// that is certain to be rejected.
			if (this.needsAuth) {
				this.authOpen = true;
				return;
			}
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
		:title="title"
		@click="sync"
	>
		<span
			v-if="syncStore.syncing"
			class="h-2 w-2 animate-pulse rounded-full bg-emerald-400"
		/>
		<span v-else-if="needsAuth" class="h-2 w-2 rounded-full bg-amber-400" />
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

	<ResumeSyncDialog
		v-if="show"
		:open="authOpen"
		@update:open="authOpen = $event"
	/>
</template>
