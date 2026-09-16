<script lang="ts">
import { defineComponent } from "vue";
import { signInErrorText, signInUser } from "@/lib/auth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";
import type { UnlockFailureKind } from "@/lib/offlineAuth";
import { FingerprintIcon } from "@lucide/vue";

export default defineComponent({
	name: "LoginView",
	components: { Button, Input, Label, FingerprintIcon },
	data() {
		return {
			identifier: "",
			password: "",
			submitting: false,
			unlocking: false,
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
		};
	},
	computed: {
		offline(): boolean {
			return !this.connectivity.isOnline;
		},
		// Reached here only when there is no live SuperTokens session. Offline
		// with a previously signed-in device, offer the device unlock instead.
		showOfflineUnlock(): boolean {
			return this.offline && this.sessionStore.hasOfflineAccount;
		},
		showOfflineFirstUse(): boolean {
			return this.offline && !this.sessionStore.hasOfflineAccount;
		},
		unlockName(): string {
			const account = this.sessionStore.offlineAccount;
			return (
				account?.displayName ??
				account?.username ??
				account?.userId ??
				"this device"
			);
		},
	},
	methods: {
		async submit() {
			this.submitting = true;
			try {
				const result = await signInUser(this.identifier, this.password);
				if (result.status === "OK") {
					// App.vue persists the offline-account record once the profile
					// loads, which is what later enables offline unlock.
					await this.$router.push({ name: "entries" });
					return;
				}
				toast.error(signInErrorText(result));
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				toast.error(`Could not sign in: ${message}`);
			} finally {
				this.submitting = false;
			}
		},
		async unlock() {
			this.unlocking = true;
			try {
				const result = await this.sessionStore.unlockOffline();
				if (result.ok) {
					toast.success("Offline unlocked");
					await this.$router.push({ name: "entries" });
				} else {
					toast.error(this.unlockFailureMessage(result.kind));
				}
			} finally {
				this.unlocking = false;
			}
		},
		// Turn the classified device-prompt failure into something the user can
		// actually act on, rather than a generic "unlock failed".
		unlockFailureMessage(kind: UnlockFailureKind): string {
			switch (kind) {
				case "pluginUnavailable":
					return "Device authentication is not available in this build.";
				case "notAvailable":
					return "Set up a screen lock or biometrics on this device to unlock offline.";
				case "noBiometry":
					return "No fingerprint or face is enrolled on this device. Enroll one to unlock offline.";
				case "deviceNotSecure":
					return "This device has no PIN, pattern or passcode. Set one to unlock offline.";
				case "cancelled":
					return "Unlock cancelled.";
				case "lockout":
					return "Too many failed attempts. Wait a moment and try again.";
				default:
					return "Unable to verify your identity. Please try again.";
			}
		},
	},
});
</script>

<template>
	<div class="flex min-h-screen items-center justify-center px-4 py-10">
		<div class="w-full max-w-sm">
			<header class="mb-8 text-center">
				<h1 class="text-2xl font-bold tracking-tight text-foreground">MemoNest</h1>
				<p class="mt-1 text-sm text-muted-foreground">Sign in to your journal</p>
			</header>

			<!-- Offline with a previously signed-in device: unlock, don't sign in. -->
			<div v-if="showOfflineUnlock" class="panel space-y-4">
				<div class="text-center">
					<FingerprintIcon class="mx-auto mb-3 h-10 w-10 text-primary" />
					<p class="text-sm text-foreground">
						Welcome back, <span class="font-medium">{{ unlockName }}</span>.
					</p>
					<p class="mt-1 text-xs text-muted-foreground">
						You're offline. Unlock this device to keep using your journal.
					</p>
				</div>
				<Button
					variant="default"
					class="w-full"
					:disabled="unlocking"
					@click="unlock"
				>
					{{ unlocking ? "Unlocking…" : "Unlock offline" }}
				</Button>
			</div>

			<!-- Offline with nothing cached: sign-in needs the network. -->
			<div
				v-else-if="showOfflineFirstUse"
				class="panel space-y-4 text-center"
			>
				<p class="text-sm text-foreground">
					You need an internet connection to sign in for the first time.
				</p>
				<p class="text-xs text-muted-foreground">
					Once you've signed in once, you can open your journal offline on this
					device.
				</p>
			</div>

			<form v-else @submit.prevent="submit" class="panel space-y-4">
				<div>
					<Label for="email" class="mb-2 block">Username</Label>
					<Input
						id="email"
						v-model="identifier"
						type="text"
						required
						autocomplete="username"
						placeholder="Username"
						:disabled="submitting"
					/>
				</div>
				<div>
					<Label for="password" class="mb-2 block">Password</Label>
					<Input
						id="password"
						v-model="password"
						type="password"
						required
						autocomplete="current-password"
						:disabled="submitting"
					/>
				</div>
				<Button type="submit" variant="default" class="w-full" :disabled="submitting">
					{{ submitting ? "Signing in…" : "Sign in" }}
				</Button>
			</form>

			<template v-if="!showOfflineUnlock">
				<p class="mt-4 text-center text-sm text-muted-foreground">
					No account?
					<RouterLink :to="{ name: 'signUp' }" class="text-primary hover:underline">
						Create one
					</RouterLink>
				</p>
				<p class="mt-2 text-center text-sm">
					<RouterLink
						:to="{ name: 'forgotPassword' }"
						class="text-muted-foreground hover:text-foreground hover:underline"
					>
						Forgot password?
					</RouterLink>
				</p>
			</template>
		</div>
	</div>
</template>