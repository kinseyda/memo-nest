<script lang="ts">
import { defineComponent } from "vue";
import {
	redeemRecoveryCode,
	resetEmailErrorText,
	sendResetPasswordEmail,
} from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import AuthShell from "@/components/auth/AuthShell.vue";
import AuthSwitchLink from "@/components/auth/AuthSwitchLink.vue";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;

export default defineComponent({
	name: "ForgotPasswordView",
	components: {
		Button,
		Input,
		FormFieldGroup,
		SegmentedToggle,
		AuthShell,
		AuthSwitchLink,
	},
	data() {
		return {
			identifier: "",
			mode: "email" as "email" | "recovery",
			modeOptions: [
				{ value: "email", label: "Via email" },
				{ value: "recovery", label: "Recovery code" },
			],
			submitting: false,
			sent: false,
			username: "",
			code: "",
			newPassword: "",
			confirmPassword: "",
		};
	},
	methods: {
		setMode(value: unknown) {
			this.mode = value === "recovery" ? "recovery" : "email";
			this.sent = false;
		},
		async submitEmail() {
			this.submitting = true;
			try {
				const result = await sendResetPasswordEmail(this.identifier);
				if (result.status === "OK") {
					this.sent = true;
					return;
				}
				toast.error(resetEmailErrorText(result));
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not send the reset email: ${message}`);
			} finally {
				this.submitting = false;
			}
		},
		async submitRecovery() {
			const username = this.username.trim();
			if (!USERNAME_PATTERN.test(username)) {
				toast.error(
					"Username must be 3–32 characters and can only contain letters, numbers, dots, underscores, or dashes.",
				);
				return;
			}
			if (this.code.trim().length === 0) {
				toast.error("Enter one of your recovery codes.");
				return;
			}
			if (this.newPassword.length < 8) {
				toast.error("The new password must be at least 8 characters long.");
				return;
			}
			if (this.newPassword !== this.confirmPassword) {
				toast.error("Passwords do not match.");
				return;
			}
			this.submitting = true;
			try {
				const result = await redeemRecoveryCode({
					username,
					code: this.code,
					newPassword: this.newPassword,
				});
				if (result.ok) {
					toast.success("Password updated. Sign in with your new password.");
					await this.$router.push({ name: "signIn" });
					return;
				}
				toast.error(result.error);
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not use the recovery code: ${message}`);
			} finally {
				this.submitting = false;
			}
		},
	},
});
</script>

<template>
	<AuthShell subtitle="Reset your password">
		<div v-if="!sent" class="panel space-y-4">
			<SegmentedToggle
				:model-value="mode"
				:options="modeOptions"
				@update:model-value="setMode"
			/>

			<form
				v-if="mode === 'email'"
				@submit.prevent="submitEmail"
				class="space-y-4"
			>
				<FormFieldGroup
					label="Username"
					for="email"
					hint="Only accounts created with an email address can use this option."
				>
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
				<Button
					type="submit"
					variant="default"
					class="w-full"
					:disabled="submitting"
				>
					{{ submitting ? "Sending link…" : "Send reset link" }}
				</Button>
			</form>

			<form v-else @submit.prevent="submitRecovery" class="space-y-4">
				<FormFieldGroup label="Username" for="recovery-username">
					<template #default="{ inputId }">
						<Input
							:id="inputId"
							v-model="username"
							type="text"
							required
							autocomplete="username"
							placeholder="Username"
							:disabled="submitting"
						/>
					</template>
				</FormFieldGroup>
				<FormFieldGroup
					label="Recovery code"
					for="recovery-code"
					hint="Set up recovery codes from Account settings while signed in."
				>
					<template #default="{ inputId }">
						<Input
							:id="inputId"
							v-model="code"
							type="text"
							required
							autocomplete="off"
							placeholder="xxxx-xxxx-xxxx"
							:disabled="submitting"
						/>
					</template>
				</FormFieldGroup>
				<FormFieldGroup label="New password" for="recovery-password">
					<template #default="{ inputId }">
						<Input
							:id="inputId"
							v-model="newPassword"
							type="password"
							required
							minlength="8"
							autocomplete="new-password"
							:disabled="submitting"
						/>
					</template>
				</FormFieldGroup>
				<FormFieldGroup label="Confirm new password" for="recovery-confirm-password">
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
					{{ submitting ? "Updating password…" : "Reset password" }}
				</Button>
			</form>
		</div>

		<div v-else class="panel space-y-4">
			<p class="text-sm text-foreground">
				If an account exists for
				<span class="font-medium">{{ identifier }}</span
				>, a reset link has been sent.
			</p>
			<p class="text-xs text-muted-foreground">
				Your email provider may not be configured yet, so the link is also
				printed to the backend console in development.
			</p>
		</div>

		<AuthSwitchLink
			before="Remembered your password?"
			link-text="Sign in"
			route-name="signIn"
		/>
	</AuthShell>
</template>
