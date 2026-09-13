<script lang="ts">
import { defineComponent } from "vue";
import { signInErrorText, signInUser } from "@/lib/auth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default defineComponent({
	name: "LoginView",
	components: { Button, Input, Label },
	data() {
		return {
			identifier: "",
			password: "",
			submitting: false,
		};
	},
	methods: {
		async submit() {
			this.submitting = true;
			try {
				const result = await signInUser(this.identifier, this.password);
				if (result.status === "OK") {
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
	},
});
</script>

<template>
	<div class="flex min-h-screen items-center justify-center px-4 py-10">
		<div class="w-full max-w-sm">
			<header class="mb-8 text-center">
				<h1 class="text-2xl font-bold tracking-tight text-white">MemoNest</h1>
				<p class="mt-1 text-sm text-slate-400">Sign in to your journal</p>
			</header>

			<form @submit.prevent="submit" class="panel space-y-4">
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
				<Button type="submit" variant="indigo" class="w-full" :disabled="submitting">
					{{ submitting ? "Signing in…" : "Sign in" }}
				</Button>
			</form>

			<p class="mt-4 text-center text-sm text-slate-400">
				No account?
				<RouterLink :to="{ name: 'signUp' }" class="text-indigo-400 hover:underline">
					Create one
				</RouterLink>
			</p>
			<p class="mt-2 text-center text-sm">
				<RouterLink
					:to="{ name: 'forgotPassword' }"
					class="text-slate-400 hover:text-slate-200 hover:underline"
				>
					Forgot password?
				</RouterLink>
			</p>
		</div>
	</div>
</template>