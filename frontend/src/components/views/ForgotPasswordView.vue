<script lang="ts">
import { defineComponent } from "vue";
import {
  redeemRecoveryCode,
  resetEmailErrorText,
  sendResetPasswordEmail,
} from "@/lib/auth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;

export default defineComponent({
	name: "ForgotPasswordView",
	components: { Button, Input, Label },
	data() {
		return {
			identifier: "",
			mode: "email" as "email" | "recovery",
			submitting: false,
			sent: false,
			username: "",
			code: "",
			newPassword: "",
			confirmPassword: "",
		};
	},
	methods: {
		switchMode(mode: "email" | "recovery") {
			this.mode = mode;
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
				const message = error instanceof Error ? error.message : String(error);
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
				const message = error instanceof Error ? error.message : String(error);
				toast.error(`Could not use the recovery code: ${message}`);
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
				<p class="mt-1 text-sm text-muted-foreground">Reset your password</p>
			</header>

			<div v-if="!sent" class="panel space-y-4">
				<div class="grid grid-cols-2 gap-2">
					<button
						type="button"
						class="rounded-lg border px-3 py-2 text-sm font-medium transition"
						:class="
							mode === 'email'
								? 'border-primary bg-primary/10 text-primary'
								: 'border-border text-muted-foreground hover:text-foreground'
						"
						@click="switchMode('email')"
					>
						Via email
					</button>
					<button
						type="button"
						class="rounded-lg border px-3 py-2 text-sm font-medium transition"
						:class="
							mode === 'recovery'
								? 'border-primary bg-primary/10 text-primary'
								: 'border-border text-muted-foreground hover:text-foreground'
						"
						@click="switchMode('recovery')"
					>
						Recovery code
					</button>
				</div>

				<form v-if="mode === 'email'" @submit.prevent="submitEmail" class="space-y-4">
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
						<p class="mt-1 text-xs text-muted-foreground">
							Only accounts created with an email address can use this option.
						</p>
					</div>
					<Button type="submit" variant="default" class="w-full" :disabled="submitting">
						{{ submitting ? "Sending link…" : "Send reset link" }}
					</Button>
				</form>

				<form
					v-else
					@submit.prevent="submitRecovery"
					class="space-y-4"
				>
					<div>
						<Label for="recovery-username" class="mb-2 block">Username</Label>
						<Input
							id="recovery-username"
							v-model="username"
							type="text"
							required
							autocomplete="username"
							placeholder="Username"
							:disabled="submitting"
						/>
					</div>
					<div>
						<Label for="recovery-code" class="mb-2 block">Recovery code</Label>
						<Input
							id="recovery-code"
							v-model="code"
							type="text"
							required
							autocomplete="off"
							placeholder="xxxx-xxxx-xxxx"
							:disabled="submitting"
						/>
						<p class="mt-1 text-xs text-muted-foreground">
							Set up recovery codes from Account settings while signed in.
						</p>
					</div>
					<div>
						<Label for="recovery-password" class="mb-2 block">New password</Label>
						<Input
							id="recovery-password"
							v-model="newPassword"
							type="password"
							required
							minlength="8"
							autocomplete="new-password"
							:disabled="submitting"
						/>
					</div>
					<div>
						<Label for="recovery-confirm-password" class="mb-2 block">
							Confirm new password
						</Label>
						<Input
							id="recovery-confirm-password"
							v-model="confirmPassword"
							type="password"
							required
							minlength="8"
							autocomplete="new-password"
							:disabled="submitting"
						/>
					</div>
					<Button type="submit" variant="default" class="w-full" :disabled="submitting">
						{{ submitting ? "Updating password…" : "Reset password" }}
					</Button>
				</form>
			</div>

			<div v-else class="panel space-y-4">
				<p class="text-sm text-foreground">
					If an account exists for <span class="font-medium">{{ identifier }}</span>,
					a reset link has been sent.
				</p>
				<p class="text-xs text-muted-foreground">
					Your email provider may not be configured yet, so the link is also
					printed to the backend console in development.
				</p>
			</div>

			<p class="mt-4 text-center text-sm text-muted-foreground">
				Remembered your password?
				<RouterLink :to="{ name: 'signIn' }" class="text-primary hover:underline">
					Sign in
				</RouterLink>
			</p>
		</div>
	</div>
</template>