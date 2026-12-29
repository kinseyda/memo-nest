<script lang="ts">
import { defineComponent } from "vue";
import { newPasswordErrorText, submitNewPassword } from "@/lib/auth";
import { getResetToken } from "@/lib/router";
import { errorMessage } from "@/lib/errors";
import { confirmPasswordError } from "@shared/validation";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import AuthShell from "@/components/auth/AuthShell.vue";

function clearResetTokenFromUrl() {
	// The token stays in the hash query while submitNewPassword reads it; once
	// the flow completes, drop it so the router guard stops redirecting here.
	const { pathname, search } = window.location;
	window.history.replaceState(null, "", `${pathname}${search}#/reset-password`);
}

export default defineComponent({
	name: "ResetPasswordView",
	components: { Button, Input, FormFieldGroup, AuthShell },
	data() {
		return {
			password: "",
			confirmPassword: "",
			submitting: false,
		};
	},
	computed: {
		hasToken(): boolean {
			return Boolean(getResetToken());
		},
	},
	methods: {
		async submit() {
			const passwordError = confirmPasswordError(
				this.password,
				this.confirmPassword,
			);
			if (passwordError) {
				toast.error(passwordError);
				return;
			}
			this.submitting = true;
			try {
				const result = await submitNewPassword(this.password);
				if (result.status === "OK") {
					clearResetTokenFromUrl();
					toast.success("Password updated. Please sign in.");
					await this.$router.push({ name: "signIn" });
					return;
				}
				toast.error(newPasswordErrorText(result));
				if (result.status === "RESET_PASSWORD_INVALID_TOKEN_ERROR") {
					clearResetTokenFromUrl();
					await this.$router.push({ name: "forgotPassword" });
				}
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not reset the password: ${message}`);
			} finally {
				this.submitting = false;
			}
		},
	},
});
</script>

<template>
	<AuthShell subtitle="Choose a new password">
		<form v-if="hasToken" @submit.prevent="submit" class="panel space-y-4">
			<FormFieldGroup label="New password" for="password">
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
				{{ submitting ? "Updating password…" : "Update password" }}
			</Button>
		</form>

		<div v-else class="panel space-y-4">
			<p class="text-sm text-foreground">
				This reset link is invalid or has expired.
			</p>
			<RouterLink
				:to="{ name: 'forgotPassword' }"
				class="text-sm text-primary hover:underline"
			>
				Request a new link
			</RouterLink>
		</div>
	</AuthShell>
</template>
