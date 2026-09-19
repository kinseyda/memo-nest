<script lang="ts">
import { defineComponent } from "vue";
import { getBackendUrl, signUpErrorText, signUpUser } from "@/lib/auth";
import { saveServerUrlForNextBoot } from "@/lib/serverConfig";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ServerAddressField from "@/components/ServerAddressField.vue";
import { isNative, unlockLocalStore } from "@/lib/localApi";
import { isNetworkFailure } from "@/lib/errors";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default defineComponent({
	name: "SignUpView",
	components: { Button, Input, Label, ServerAddressField },
	data() {
		return {
			username: "",
			email: "",
			password: "",
			confirmPassword: "",
			// Pre-filled with the active backend; on native the user can point
			// the app at a different instance (web renders no field for it).
			serverUrl: getBackendUrl(),
			submitting: false,
		};
	},
	methods: {
		async submit() {
			this.submitting = true;
			try {
				// A changed server address takes effect on the next boot, so
				// persist it and reload instead of submitting to the old server.
				const connection = await saveServerUrlForNextBoot(this.serverUrl);
				if (connection.error) {
					toast.error(connection.error);
					return;
				}
				if (connection.reload) return;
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
				const result = await signUpUser({
					username,
					email: email.length > 0 ? email : undefined,
					password: this.password,
				});
				if (result.status === "OK") {
					// Unlock the device journal store before the router leaves the
					// public shell, or the first view hits a locked local store.
					// App.vue later enriches the local user with the profile and
					// persists the offline-account record.
					await unlockLocalStore();
					await this.$router.push({ name: "entries" });
					return;
				}
				toast.error(signUpErrorText(result));
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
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
	<div class="flex min-h-screen items-center justify-center px-4 py-10">
		<div class="w-full max-w-sm">
			<header class="mb-8 text-center">
				<h1 class="text-2xl font-bold tracking-tight text-foreground">MemoNest</h1>
				<p class="mt-1 text-sm text-muted-foreground">Start journaling today</p>
			</header>

			<form @submit.prevent="submit" class="panel space-y-4">
				<ServerAddressField v-model="serverUrl" :disabled="submitting" />
				<div>
					<Label for="username" class="mb-2 block">Username</Label>
					<Input
						id="username"
						v-model="username"
						type="text"
						required
						minlength="3"
						maxlength="32"
						autocomplete="username"
						placeholder="Username"
						:disabled="submitting"
					/>
					<p class="mt-1 text-xs text-muted-foreground">
						3–32 characters; letters, numbers, dots, underscores, or dashes.
					</p>
				</div>
				<div>
					<Label for="email" class="mb-2 block">Email (optional)</Label>
					<Input
						id="email"
						v-model="email"
						type="email"
						autocomplete="email"
						placeholder="you@example.com"
						:disabled="submitting"
					/>
					<p class="mt-1 text-xs text-muted-foreground">
						Optional. Accounts without an email cannot recover a forgotten
						password.
					</p>
				</div>
				<div>
					<Label for="password" class="mb-2 block">Password</Label>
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
					{{ submitting ? "Creating account…" : "Create account" }}
				</Button>
			</form>

			<p class="mt-4 text-center text-sm text-muted-foreground">
				Already have an account?
				<RouterLink :to="{ name: 'signIn' }" class="text-primary hover:underline">
					Sign in
				</RouterLink>
			</p>
		</div>
	</div>
</template>