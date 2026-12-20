<script lang="ts">
import { defineComponent } from "vue";
import { getBackendUrl, signUpErrorText, signUpUser } from "@/lib/auth";
import { ensureServerUrl, showServerChangedNotice } from "@/lib/serverConfig";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ServerAddressField from "@/components/auth/ServerAddressField.vue";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import { enterApp, isNative } from "@/lib/localApi";
import { errorMessage, isNetworkFailure } from "@/lib/errors";
import { attachLocalAccountToSession } from "@/lib/attach";
import { useSessionStore } from "@/stores/session";
import AuthShell from "@/components/auth/AuthShell.vue";
import AuthSwitchLink from "@/components/auth/AuthSwitchLink.vue";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default defineComponent({
	name: "SignUpView",
	components: {
		Button,
		Input,
		ServerAddressField,
		FormFieldGroup,
		AuthShell,
		AuthSwitchLink,
	},
	data() {
		return {
			username: "",
			email: "",
			inviteCode: "",
			password: "",
			confirmPassword: "",
			// Pre-filled with the active backend; on native the user can point
			// the app at a different instance (web renders no field for it).
			serverUrl: getBackendUrl(),
			submitting: false,
			sessionStore: useSessionStore(),
		};
	},
	async mounted() {
		// A server-address switch restarts the app onto this form; name the
		// new host so the blank form does not read as a failed sign-in.
		await showServerChangedNotice();
	},
	methods: {
		async submit() {
			this.submitting = true;
			try {
				// A changed server address takes effect on the next boot, so
				// persist it (toasting any validation error) and reload instead
				// of submitting against the old server.
				if (!(await ensureServerUrl(this.serverUrl))) return;
				const username = this.username.trim();
				if (!USERNAME_PATTERN.test(username)) {
					toast.error(
						"Username must be 3–32 characters and can only contain letters, numbers, dots, underscores, or dashes.",
					);
					return;
				}
				const email = this.email.trim();
				if (email.length > 0 && !EMAIL_PATTERN.test(email)) {
					toast.error("Please enter a valid email address.");
					return;
				}
				if (this.password !== this.confirmPassword) {
					toast.error("Passwords do not match.");
					return;
				}
				const inviteCode = this.inviteCode.trim();
				const result = await signUpUser({
					username,
					email: email.length > 0 ? email : undefined,
					inviteCode: inviteCode.length > 0 ? inviteCode : undefined,
					password: this.password,
				});
				if (result.status === "OK") {
					this.sessionStore.consumeServerSignIn();
					// A device-local account, if present, is adopted by this
					// account so its on-device journal migrates into the new
					// server account's sync scope.
					const linked = await attachLocalAccountToSession();
					if (linked) {
						toast.success("Linked to your server account.");
					}
					// Unlock the device journal store before the router leaves the
					// public shell, or the first view hits a locked local store, and
					// record the account for offline unlock.
					await enterApp(this.$router, username);
					return;
				}
				toast.error(signUpErrorText(result));
			} catch (error) {
				const message = errorMessage(error);
				// On native, a transport failure usually means the server field
				// points at the wrong address, so point the user at it.
				const hint =
					isNative() && isNetworkFailure(error)
						? " (check the server address above)"
						: "";
				toast.error(`Could not create your account: ${message}${hint}`);
			} finally {
				this.submitting = false;
			}
		},
	},
});
</script>

<template>
	<AuthShell subtitle="Start journaling today">
		<form @submit.prevent="submit" class="panel space-y-4">
			<ServerAddressField v-model="serverUrl" :disabled="submitting" />
			<FormFieldGroup
				label="Username"
				for="username"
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
				for="email"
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
				for="invite-code"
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
			<FormFieldGroup label="Password" for="password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="password"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
						:disabled="submitting"
					/>
				</template>
			</FormFieldGroup>
			<FormFieldGroup label="Confirm password" for="confirm-password">
				<template #default="{ inputId }">
					<Input
						:id="inputId"
						v-model="confirmPassword"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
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
				{{ submitting ? "Creating account…" : "Create account" }}
			</Button>
		</form>

		<AuthSwitchLink
			before="Already have an account?"
			link-text="Sign in"
			route-name="signIn"
		/>
	</AuthShell>
</template>
