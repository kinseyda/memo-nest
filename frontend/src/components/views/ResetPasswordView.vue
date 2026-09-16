<script lang="ts">
import { defineComponent } from "vue";
import { newPasswordErrorText, submitNewPassword } from "@/lib/auth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function clearResetTokenFromUrl() {
  // The token stays in the query string while submitNewPassword reads it;
  // once the flow completes, drop it so the router guard stops redirecting here.
  window.history.replaceState(null, "", window.location.pathname);
}

export default defineComponent({
	name: "ResetPasswordView",
	components: { Button, Input, Label },
	data() {
		return {
			password: "",
			confirmPassword: "",
			submitting: false,
		};
	},
	computed: {
		hasToken(): boolean {
			return Boolean(new URLSearchParams(window.location.search).get("token"));
		},
	},
	methods: {
		async submit() {
			if (this.password !== this.confirmPassword) {
				toast.error("Passwords do not match.");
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
				const message = error instanceof Error ? error.message : String(error);
				toast.error(`Could not reset the password: ${message}`);
			} finally {
				this.submitting = false;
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
				<p class="mt-1 text-sm text-muted-foreground">Choose a new password</p>
			</header>

			<form v-if="hasToken" @submit.prevent="submit" class="panel space-y-4">
				<div>
					<Label for="password" class="mb-2 block">New password</Label>
					<Input
						id="password"
						v-model="password"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
						:disabled="submitting"
					/>
				</div>
				<div>
					<Label for="confirm-password" class="mb-2 block">Confirm password</Label>
					<Input
						id="confirm-password"
						v-model="confirmPassword"
						type="password"
						required
						minlength="8"
						autocomplete="new-password"
						:disabled="submitting"
					/>
				</div>
				<Button type="submit" variant="default" class="w-full" :disabled="submitting">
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
		</div>
	</div>
</template>