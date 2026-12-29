<script lang="ts">
import { defineComponent } from "vue";
import { RouterLink } from "vue-router";
import {
	getBackendUrl,
	signInErrorText,
	signInUser,
	signOutUser,
	signUpErrorText,
	signUpUser,
} from "@/lib/auth";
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
import { attachLocalAccountToSession } from "@/lib/attach";
import { authFailureText, enterServerAccount } from "@/lib/authFlow";
import {
	confirmPasswordError,
	emailError,
	usernameError,
} from "@shared/validation";
import { useSessionStore } from "@/stores/session";
import AuthShell from "@/components/auth/AuthShell.vue";

// The dedicated "connect to a server" screen. Distinct from signing in: it only
// exists to move a device-local journal onto a server account, and it says so
// up front instead of presenting the linking as a side-effect of a login.
export default defineComponent({
	name: "ConnectServerView",
	components: {
		Button,
		Input,
		ServerAddressField,
		FormFieldGroup,
		SegmentedToggle,
		RouterLink,
		AuthShell,
	},
	data() {
		return {
			// Whether the user links an existing account or creates a new one.
			mode: "signIn" as "signIn" | "signUp",
			modeOptions: [
				{ value: "signIn", label: "I have an account" },
				{ value: "signUp", label: "Create an account" },
			],
			// Sign-in fields.
			identifier: "",
			password: "",
			// Account-creation fields.
			username: "",
			email: "",
			inviteCode: "",
			confirmPassword: "",
			// Pre-filled with the active backend; on native the user can point
			// the app at a different instance (web renders no field for it).
			serverUrl: getBackendUrl(),
			submitting: false,
			sessionStore: useSessionStore(),
		};
	},
	created() {
		// Only a device-local journal is connectable; a signed-in server user
		// (or an anonymous visitor) has nothing to link and no business here.
		if (!this.sessionStore.isLocalAccount) {
			void this.$router.replace({ name: "signIn" });
		}
	},
	async mounted() {
		// A server-address switch restarts the app onto this form; name the
		// new host so the blank form does not read as a failed sign-in.
		await showServerChangedNotice();
	},
	unmounted() {
		// Release the one-shot guard override (requested by Settings so
		// this public screen could render while offline-unlocked); further
		// public-route navigation falls under the normal guard again.
		this.sessionStore.consumeServerSignIn();
	},
	methods: {
		// SegmentedToggle emits a loose string; coerce to the two modes.
		setMode(value: unknown) {
			this.mode = value === "signUp" ? "signUp" : "signIn";
		},
		async submit() {
			this.submitting = true;
			try {
				// A changed address needs its own Connect step before continuing.
				const serverError = activeServerError(this.serverUrl);
				if (serverError) {
					toast.error(serverError);
					return;
				}
				// The account this screen ends up attached to, kept for the
				// offline record enterApp writes once the link succeeds.
				let authenticated: string;
				if (this.mode === "signIn") {
					const result = await signInUser(this.identifier, this.password);
					if (result.status !== "OK") {
						toast.error(signInErrorText(result));
						return;
					}
					authenticated = this.identifier.trim();
				} else {
					const username = this.username.trim();
					const usernameErrorText = usernameError(username);
					if (usernameErrorText) {
						toast.error(usernameErrorText);
						return;
					}
					const email = this.email.trim();
					const emailErrorText = emailError(email);
					if (emailErrorText) {
						toast.error(emailErrorText);
						return;
					}
					const passwordError = confirmPasswordError(
						this.password,
						this.confirmPassword,
					);
					if (passwordError) {
						toast.error(passwordError);
						return;
					}
					const inviteCode = this.inviteCode.trim();
					const result = await signUpUser({
						username,
						email: email.length > 0 ? email : undefined,
						inviteCode: inviteCode.length > 0 ? inviteCode : undefined,
						password: this.password,
					});
					if (result.status !== "OK") {
						toast.error(signUpErrorText(result));
						return;
					}
					authenticated = username;
				}
				// The sign-in/sign-up just authenticated against the server; now
				// adopt the local journal into that account's sync scope.
				const linked = await attachLocalAccountToSession();
				if (!linked) {
					// A race (or stale navigation) with no local journal left: back
					// out of the server session instead of stranding the user with
					// credentials but none of their data.
					await signOutUser().catch(() => {});
					toast.error(
						"There was no local journal to link. You were signed out.",
					);
					return;
				}
				await enterServerAccount(this.$router, authenticated, {
					linked: true,
				});
			} catch (error) {
				toast.error(
					authFailureText("Could not connect to the server", error),
				);
			} finally {
				this.submitting = false;
			}
		},
	},
});
</script>

<template>
	<AuthShell
		title="Connect to a server"
		subtitle="Link your device journal to a server account"
	>
		<!-- The operation this screen performs, stated before any form: unlike a
		     plain sign-in, this moves the on-device journal onto the server. -->
		<div
			class="mb-4 space-y-1 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-xs"
		>
			<p class="font-medium text-foreground">
				Your journal currently lives only on this device.
			</p>
			<p class="text-muted-foreground">
				Linking it copies your entries into the server account you sign in with
				(or create), and keeps them in sync from then on. Afterwards your
				account is a server account, not a local one.
			</p>
		</div>

		<div class="mb-4">
			<SegmentedToggle
				:model-value="mode"
				:options="modeOptions"
				variant="filled"
				:disabled="submitting"
				@update:model-value="setMode"
			/>
		</div>

		<form
			v-if="mode === 'signIn'"
			@submit.prevent="submit"
			class="panel space-y-4"
		>
			<ServerAddressField v-model="serverUrl" :disabled="submitting" />
			<FormFieldGroup label="Username" for="connect-username">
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
			<FormFieldGroup label="Password" for="connect-password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="password"
						type="password"
						required
						autocomplete="current-password"
						placeholder="Password"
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
				{{ submitting ? "Linking…" : "Sign in and link" }}
			</Button>
			<p class="mt-2 text-center text-sm text-muted-foreground">
				Forgot your password?
				<RouterLink
					class="text-primary hover:underline"
					:to="{ name: 'forgotPassword' }"
				>
					Reset it
				</RouterLink>
			</p>
		</form>

		<form v-else @submit.prevent="submit" class="panel space-y-4">
			<ServerAddressField v-model="serverUrl" :disabled="submitting" />
			<FormFieldGroup
				label="Username"
				for="connect-username"
				hint="3–32 characters; letters, numbers, dots, underscores, or dashes."
			>
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="username"
						type="text"
						required
						minlength="3"
						maxlength="32"
						autocomplete="username"
						placeholder="Username"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup
				label="Email (optional)"
				for="connect-email"
				hint="Optional. Accounts without an email cannot recover a forgotten password."
			>
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="email"
						type="email"
						autocomplete="email"
						placeholder="you@example.com"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup
				label="Invite code"
				for="connect-invite-code"
				hint="Required on servers that only allow invited sign-ups. Ask the server admin for a code."
			>
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="inviteCode"
						type="text"
						autocomplete="off"
						placeholder="xxxx-xxxx-xxxx"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup label="Password" for="connect-password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="password"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
						placeholder="Password"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup label="Confirm password" for="connect-confirm-password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="confirmPassword"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
						placeholder="Confirm password"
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
				{{ submitting ? "Linking…" : "Create account and link" }}
			</Button>
		</form>
	</AuthShell>
</template>
