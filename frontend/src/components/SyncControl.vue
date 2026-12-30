<script lang="ts">
import { defineComponent } from "vue";
import ResumeSyncDialog from "@/components/auth/ResumeSyncDialog.vue";
import { MotionSpan, SYNC_PULSE, SYNC_PULSE_TRANSITION } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";
import { useSyncStore } from "@/stores/sync";
import { useAnimationsStore } from "@/stores/animations";
import { syncEngine } from "@/lib/sync";
import { isNative } from "@/lib/platform";

// The status chip reports how the last attempt to reach the server went, which
// is a different question from whether the journal is up to date: the sync
// engine already keeps converging in the background, so what the user needs
// here is to know whether a change would get through right now.
//
// Five states, in the order they take precedence: a request in flight (or a
// link not yet classified), a server that could not be reached, a server that
// answered but holds no session, a server that answered and failed, and a
// server that answered fine. The sessionless state is separate from the error
// one because nothing went wrong and the fix is not a retry.
type SyncStatus = "syncing" | "offline" | "signedOut" | "error" | "online";

const STATUS: Record<SyncStatus, { label: string; dot: string }> = {
	syncing: {
		label: "Syncing…",
		dot: "bg-amber-400",
	},
	offline: {
		label: "Offline · Select to retry",
		dot: "bg-zinc-400",
	},
	signedOut: {
		label: "Signed out · Select to sign in",
		dot: "bg-amber-500",
	},
	error: {
		label: "Sync failed · Select to retry",
		dot: "bg-red-400",
	},
	online: {
		label: "Online",
		dot: "bg-emerald-500",
	},
};

export default defineComponent({
	name: "SyncControl",
	components: { ResumeSyncDialog, MotionSpan },
	data() {
		return {
			authOpen: false,
			// A retry asked for while the link is down first has to re-classify
			// it, which is a request of its own; the indicator reports it as a
			// sync in transit instead of leaving the tap looking inert.
			retrying: false,
			// Platform cannot change at runtime, so it is read once at
			// construction rather than reactively.
			native: isNative(),
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
			syncStore: useSyncStore(),
			animationsStore: useAnimationsStore(),
		};
	},
	computed: {
		// A device-local account has no server to talk to, so there is no
		// connection to report on; the web client is a thin pass-through with
		// nothing syncing behind it.
		show(): boolean {
			return this.native && !this.sessionStore.isLocalAccount;
		},
		// The journal is open but there is no session to sync it with, because
		// the app was signed out and then unlocked with the device lock. Nothing
		// is wrong with the data and the server may well be reachable, so this
		// rides the error state: the tap is what resolves it, by asking for the
		// password that resumes syncing.
		needsAuth(): boolean {
			return this.syncStore.awaitingAuth;
		},
		busy(): boolean {
			return this.syncStore.syncing || this.retrying;
		},
		status(): SyncStatus {
			if (this.busy) return "syncing";
			// Nothing is known about the link yet: isOnline is optimistic until
			// the reachability probe settles, so any verdict here would be a
			// guess. An offline unlock lands on exactly this, because unlocking
			// with the device lock sends no request and the probe asking whether
			// the server is there is still in flight — so the link has to be
			// classified before the session or the sync can be blamed for it.
			if (!this.connectivity.settled) return "syncing";
			// A failed request marks the link offline, so this covers both a
			// timeout and a server that could not be reached at all.
			if (!this.connectivity.isOnline) return "offline";
			// The server answered, but with no session to sync it with: the
			// journal was opened with the device lock rather than a password.
			// The link is fine and the data is intact, so this is not the error
			// state — that one's tap promises a retry, and retrying here would
			// do nothing.
			if (this.needsAuth) return "signedOut";
			if (this.syncStore.lastError) return "error";
			return "online";
		},
		label(): string {
			return STATUS[this.status].label;
		},
		dot(): string {
			return STATUS[this.status].dot;
		},
		// A gentle scale pulse while a sync is in flight, so an active transfer
		// reads as movement rather than a static amber dot. Collapses to a
		// still dot while animations are disabled.
		dotAnimation() {
			if (this.status !== "syncing" || this.animationsStore.disabled) {
				return { scale: 1 };
			}
			return SYNC_PULSE;
		},
		// An explicit looping tween, so it is withheld when animations are
		// disabled (an explicit transition would otherwise bypass the root
		// MotionConfig's reduced-motion snapping).
		dotTransition(): Transition | undefined {
			if (this.status !== "syncing" || this.animationsStore.disabled) {
				return undefined;
			}
			return SYNC_PULSE_TRANSITION;
		},
		// The specifics behind the state: what is queued, what went wrong, and
		// when the journal last converged. Kept in the tooltip rather than the
		// label, which is for the verdict alone — a signed-out journal already
		// says what is needed, so repeating it here would only crowd the rest.
		detail(): string {
			const parts: string[] = [];
			if (this.syncStore.pendingCount > 0) {
				const n = this.syncStore.pendingCount;
				parts.push(n === 1 ? "1 change queued" : `${n} changes queued`);
			}
			if (this.syncStore.lastError) {
				parts.push(this.syncStore.lastError);
			}
			if (this.syncStore.lastSyncAt !== null) {
				parts.push(
					`Last synced ${new Date(this.syncStore.lastSyncAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
				);
			}
			return parts.join(" · ");
		},
		title(): string {
			return this.detail ? `${this.label} · ${this.detail}` : this.label;
		},
	},
	methods: {
		sync() {
			// The sign-in prompt is the answer to a session that went away, so it
			// is offered only when the server is reachable but has no session.
			if (this.status === "signedOut") {
				this.authOpen = true;
				return;
			}
			this.retrying = true;
			void syncEngine.retryNow().finally(() => {
				this.retrying = false;
			});
		},
	},
});
</script>

<template>
	<!-- Small enough to float over the content beside the dock: a pill rather
	     than a row, so the rounded ends follow the label instead of being forced
	     onto a fixed circle. The state is also mirrored onto an attribute so it
	     is assertable without depending on the wording. -->
	<button
		v-if="show"
		type="button"
		class="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
		:title="title"
		:data-sync-status="status"
		data-tour="sync"
		@click="sync"
	>
		<MotionSpan
			class="h-2 w-2 rounded-full"
			:class="dot"
			:animate="dotAnimation"
			:transition="dotTransition"
		/>
		<span class="group-data-[collapsible=icon]:hidden">{{ label }}</span>
	</button>

	<ResumeSyncDialog
		v-if="show"
		:open="authOpen"
		@update:open="authOpen = $event"
	/>
</template>
