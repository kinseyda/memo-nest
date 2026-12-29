<script lang="ts">
import { defineComponent } from "vue";
import { getBackendUrl, signInErrorText, signInUser } from "@/lib/auth";
import {
	activeServerError,
	showServerChangedNotice,
} from "@/lib/serverConfig";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ServerAddressField from "@/components/auth/ServerAddressField.vue";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import { isNative } from "@/lib/localApi";
import { errorMessage } from "@/lib/errors";
import {
	createLocalAccount,
	getLastLocalName,
	promptDeviceAuth,
	type UnlockFailureKind,
} from "@/lib/offlineAuth";
import { attachLocalAccountToSession } from "@/lib/attach";
import { authFailureText, enterServerAccount } from "@/lib/authFlow";
import {
	initialAuthMode,
	loginScreenForNative,
	loginScreenForWeb,
	type AuthMode,
	type LoginScreen,
} from "@/lib/loginScreen";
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
		SegmentedToggle,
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
			mode: "online" as AuthMode,
			modeOptions: [
				{ value: "online", label: "Online" },
				{ value: "offline", label: "Offline" },
			],
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
		};
	},
	created() {
		// Pick the starting tab once. A device that already holds an account
		// opens on the on-device path: unlocking is one tap, where the server
		// form asks for a password the owner may not remember while offline. A
		// request to sign in to a server opens on the server form instead.
		this.mode = initialAuthMode({
			native: isNative(),
			hasOfflineAccount: this.sessionStore.hasOfflineAccount,
			preferServerSignIn: this.sessionStore.preferServerSignIn,
		});
	},
	computed: {
		// The online/offline choice is a native concept; the web client always
		// talks to the instance that served it, so it keeps the automatic panels.
		showToggle(): boolean {
			return isNative();
		},
		noNetwork(): boolean {
			return this.connectivity.state === "noNetwork";
		},
		serverUnreachable(): boolean {
			return this.connectivity.state === "unreachable";
		},
		// The one panel the screen shows. It follows the chosen mode on native
		// and the connection state on web; a later connection result never
		// changes the native tab on its own.
		screen(): LoginScreen {
			if (this.showToggle) {
				return loginScreenForNative(
					this.mode,
					this.sessionStore.hasOfflineAccount,
				);
			}
			return loginScreenForWeb({
				noNetwork: this.noNetwork,
				hasOfflineAccount: this.sessionStore.hasOfflineAccount,
				isLocalAccount: this.sessionStore.isLocalAccount,
			});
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
		// The name is what the unlock screen greets the owner by, so there is
		// nothing to create until one is typed.
		canStartOffline(): boolean {
			return this.localName.trim().length > 0 && !this.startingOffline;
		},
	},
	async mounted() {
		// A device nearly always has the one user, so the offline form reopens
		// on the name they gave it rather than an empty field.
		this.localName = await getLastLocalName();
		// A server-address switch restarts the app onto this form; name the
		// new host so the blank form does not read as a failed sign-in.
		await showServerChangedNotice();
	},
	methods: {
		// SegmentedToggle emits a loose string; coerce to the two modes.
		setMode(value: unknown) {
			this.mode = value === "offline" ? "offline" : "online";
		},
		async submit() {
			this.submitting = true;
			try {
				// A changed address needs its own Connect step before signing in.
				const serverError = activeServerError(this.serverUrl);
				if (serverError) {
					toast.error(serverError);
					return;
				}
				const result = await signInUser(this.identifier, this.password);
				if (result.status === "OK") {
					// A device-local account, if present, is adopted by this
					// sign-in: its on-device journal store migrates under the
					// server account and sync takes over from there.
					const linked = await attachLocalAccountToSession();
					await enterServerAccount(this.$router, this.identifier, {
						linked,
					});
					return;
				}
				toast.error(signInErrorText(result));
			} catch (error) {
				toast.error(authFailureText("Could not sign in", error));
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
				await this.sessionStore.activateLocalAccount(account);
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
			<SegmentedToggle
				:model-value="mode"
				:options="modeOptions"
				variant="filled"
				:disabled="submitting || unlocking || startingOffline"
				@update:model-value="setMode"
			/>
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
		<div v-if="screen === 'offlineUnlock'" class="panel space-y-4">
			<div class="text-center">
				<FingerprintIcon class="mx-auto mb-3 h-10 w-10 text-primary" />
				<p class="text-sm text-foreground">
					Welcome back, <span class="font-medium">{{ unlockName }}</span
					>.
				</p>
				<p class="mt-1 text-xs text-muted-foreground">
					{{
						noNetwork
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
		<div v-else-if="screen === 'offlineStart'" class="panel space-y-4">
			<div class="text-center">
				<p class="text-sm text-foreground">
					Start journaling without a server.
				</p>
				<p class="mt-1 text-xs text-muted-foreground">
					Your journal lives on this device. Your name is how the app greets
					you, and your screen lock is what stands in for a password.
				</p>
			</div>
			<FormFieldGroup label="Your name" for="local-name">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="localName"
						type="text"
						required
						autocomplete="nickname"
						placeholder="e.g. Me"
						:disabled="startingOffline"
						@keyup.enter="canStartOffline && startOffline()"
					/>
				</template>
			</FormFieldGroup>
			<Button
				type="button"
				variant="default"
				class="w-full"
				:disabled="!canStartOffline"
				@click="startOffline"
			>
				{{ startingOffline ? "Starting…" : "Start offline" }}
			</Button>
		</div>

		<!-- Offline first use on web: the thin client still needs the network. -->
		<div
			v-else-if="screen === 'webNeedsNetwork'"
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
			<p
				v-if="noNetwork"
				class="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
			>
				You're offline. Sign in needs a connection.
				<button
					v-if="showToggle"
					type="button"
					class="ml-1 text-primary hover:underline"
					@click="setMode('offline')"
				>
					Go offline instead
				</button>
			</p>
			<p
				v-else-if="serverUnreachable"
				class="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
			>
				Could not reach the server. Check your connection or server address.
			</p>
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

		<template
			v-if="screen !== 'offlineUnlock' && screen !== 'offlineStart'"
		>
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
