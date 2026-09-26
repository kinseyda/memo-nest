<script lang="ts">
import { defineComponent } from "vue";
import { getBackendUrl, signInErrorText, signInUser } from "@/lib/auth";
import { ensureServerUrl } from "@/lib/serverConfig";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ServerAddressField from "@/components/auth/ServerAddressField.vue";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import { enterApp, isNative } from "@/lib/localApi";
import { errorMessage, isNetworkFailure } from "@/lib/errors";
import {
	createLocalAccount,
	promptDeviceAuth,
	type UnlockFailureKind,
} from "@/lib/offlineAuth";
import { attachLocalAccountToSession } from "@/lib/attach";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";
import { FingerprintIcon } from "@lucide/vue";
import AuthShell from "@/components/auth/AuthShell.vue";
import AuthSwitchLink from "@/components/auth/AuthSwitchLink.vue";

export default defineComponent({
	name: "LoginView",
	components: {
		Button,
		Input,
		ServerAddressField,
		FormFieldGroup,
		FingerprintIcon,
		AuthShell,
		AuthSwitchLink,
	},
	data() {
		return {
			identifier: "",
			password: "",
			// Pre-filled with the active backend; on native the user can point
			// the app at a different instance (web renders no field for it).
			serverUrl: getBackendUrl(),
			submitting: false,
			unlocking: false,
			// Local-account creation (offline first use).
			localName: "",
			startingOffline: false,
			// Native offers an explicit online/offline choice for how to get in;
			// web ignores the mode and keeps its own automatic panels.
			mode: "online" as "online" | "offline",
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
		};
	},
	created() {
		// Default the native toggle to where the device already is: offline (or
		// a local account that can only be re-entered via the device lock) lands
		// on the on-device path, an online fresh device lands on the server form.
		if (isNative()) {
			this.mode =
				this.offline || this.sessionStore.isLocalAccount ? "offline" : "online";
		}
	},
	computed: {
		offline(): boolean {
			return !this.connectivity.isOnline;
		},
		// The online/offline choice is a native concept; the web client always
		// talks to the instance that served it, so it keeps the automatic panels.
		showToggle(): boolean {
			return isNative();
		},
		// With the toggle, the panels follow the picked mode instead of the
		// connectivity probe: offline shows whatever sign-in works on-device.
		showUnlock(): boolean {
			if (this.showToggle) {
				return this.mode === "offline" && this.sessionStore.hasOfflineAccount;
			}
			return (
				this.sessionStore.hasOfflineAccount &&
				(this.offline || this.sessionStore.isLocalAccount)
			);
		},
		// Offline first use on native (the only builds with an on-device store)
		// when the offline mode is chosen without an account yet.
		showLocalStart(): boolean {
			if (this.showToggle) {
				return this.mode === "offline" && !this.sessionStore.hasOfflineAccount;
			}
			return false;
		},
		// The thin web client has no device store, so first use still needs a
		// connection (and a later sign-in).
		showWebOfflineFirstUse(): boolean {
			return (
				this.offline && !this.sessionStore.hasOfflineAccount && !isNative()
			);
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
	mounted() {
		// Coming from Account settings → Connect to a server, drop straight
		// onto the server form (the online mode) instead of the unlock panel.
		// If the backend is unreachable the sign-in itself reports that.
		if (this.sessionStore.preferServerSignIn) {
			this.mode = "online";
		}
	},
	methods: {
		setMode(mode: "online" | "offline") {
			this.mode = mode;
		},
		async submit() {
			this.submitting = true;
			try {
				// A changed server address takes effect on the next boot, so
				// persist it (toasting any validation error) and reload instead
				// of attempting a sign-in against the old server.
				if (!(await ensureServerUrl(this.serverUrl))) return;
				const result = await signInUser(this.identifier, this.password);
				if (result.status === "OK") {
					this.sessionStore.consumeServerSignIn();
					// A device-local account, if present, is adopted by this
					// sign-in: its on-device journal store migrates under the
					// server account and sync takes over from there.
					const linked = await attachLocalAccountToSession();
					if (linked) {
						toast.success("Linked to your server account.");
					}
					this.sessionStore.noteSignedIn();
					// Unlock the device journal store before the router leaves the
					// public shell, or the first view (JournalCardGrid) hits a locked
					// local store. App.vue later enriches the local user with the
					// profile and persists the offline-account record.
					await enterApp(this.$router);
					return;
				}
				toast.error(signInErrorText(result));
			} catch (error) {
				const message = errorMessage(error);
				// On native, a transport failure usually means the server field
				// points at the wrong address, so point the user at it.
				const hint =
					isNative() && isNetworkFailure(error)
						? " (check the server address above)"
						: "";
				toast.error(`Could not sign in: ${message}${hint}`);
			} finally {
				this.submitting = false;
			}
		},
		async startOffline() {
			this.startingOffline = true;
			try {
				// Creating the account is not itself a grant of access: the first
				// entry requires the same device authentication as every re-entry,
				// so a local account never opens without the owner present.
				const auth = await promptDeviceAuth();
				if (!auth.ok) {
					toast.error(this.unlockFailureMessage(auth.kind));
					return;
				}
				const account = await createLocalAccount({
					displayName: this.localName,
				});
				this.sessionStore.activateLocalAccount(account);
				await this.$router.push({ name: "entries" });
			} catch (error) {
				toast.error(`Could not start offline: ${errorMessage(error)}`);
			} finally {
				this.startingOffline = false;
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
	<AuthShell subtitle="Sign in to your journal">
		<!-- Native: an explicit online/offline choice. Online shows the server
		     form (with its server address), offline shows the on-device path. -->
		<div v-if="showToggle" class="mb-4 space-y-2">
			<div
				class="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/30 p-1"
			>
				<button
					type="button"
					:class="
						mode === 'online'
							? 'rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground'
							: 'rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground'
					"
					:aria-pressed="mode === 'online'"
					@click="setMode('online')"
				>
					Online
				</button>
				<button
					type="button"
					:class="
						mode === 'offline'
							? 'rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground'
							: 'rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground'
					"
					:aria-pressed="mode === 'offline'"
					@click="setMode('offline')"
				>
					Offline
				</button>
			</div>
			<p class="text-center text-xs text-muted-foreground">
				{{
					mode === "online"
						? "Sign in with a server account"
						: "Use the journal stored on this device"
				}}
			</p>
		</div>

		<!-- No live session: offer the device unlock (offline, or any local
		     account whose only re-entry is the device lock). -->
		<div v-if="showUnlock" class="panel space-y-4">
			<div class="text-center">
				<FingerprintIcon class="mx-auto mb-3 h-10 w-10 text-primary" />
				<p class="text-sm text-foreground">
					Welcome back, <span class="font-medium">{{ unlockName }}</span
					>.
				</p>
				<p class="mt-1 text-xs text-muted-foreground">
					{{
						offline
							? "You're offline. Unlock this device to keep using your journal."
							: "Unlock this device to keep using your journal."
					}}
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

		<!-- Offline first use on native: start a fully local account. -->
		<div v-else-if="showLocalStart" class="panel space-y-4">
			<div class="text-center">
				<p class="text-sm text-foreground">
					Start journaling without a server.
				</p>
				<p class="mt-1 text-xs text-muted-foreground">
					Your journal lives on this device, protected by your screen lock. You
					can connect to a server later from Account settings to sync it.
				</p>
			</div>
			<FormFieldGroup label="Your name (optional)" for="local-name">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="localName"
						type="text"
						placeholder="e.g. Me"
						:disabled="startingOffline"
					/>
				</template>
			</FormFieldGroup>
			<Button
				type="button"
				variant="default"
				class="w-full"
				:disabled="startingOffline"
				@click="startOffline"
			>
				{{ startingOffline ? "Starting…" : "Start offline" }}
			</Button>
		</div>

		<!-- Offline first use on web: the thin client still needs the network. -->
		<div v-else-if="showWebOfflineFirstUse" class="panel space-y-4 text-center">
			<p class="text-sm text-foreground">
				You need an internet connection to sign in for the first time.
			</p>
			<p class="text-xs text-muted-foreground">
				Once you've signed in once, you can open your journal offline on this
				device.
			</p>
		</div>

		<form v-else @submit.prevent="submit" class="panel space-y-4">
			<ServerAddressField v-model="serverUrl" :disabled="submitting" />
			<FormFieldGroup label="Username" for="email">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="identifier"
						type="text"
						required
						autocomplete="username"
						placeholder="Username"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup label="Password" for="password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="password"
						type="password"
						required
						autocomplete="current-password"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<Button
				type="submit"
				variant="default"
				class="w-full"
				:disabled="submitting"
			>
				{{ submitting ? "Signing in…" : "Sign in" }}
			</Button>
		</form>

		<template v-if="!showUnlock && !showLocalStart">
			<AuthSwitchLink
				before="No account?"
				link-text="Create one"
				route-name="signUp"
			/>
			<AuthSwitchLink
				link-text="Forgot password?"
				route-name="forgotPassword"
				secondary
			/>
		</template>
	</AuthShell>
</template>
