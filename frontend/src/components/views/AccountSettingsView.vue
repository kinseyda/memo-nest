<script lang="ts">
import { defineComponent } from "vue";
import { getRecoveryCodes, signOutUser } from "@/lib/auth";
import * as repository from "@/lib/repository";
import { clearOfflineAccount } from "@/lib/offlineAuth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session";
import { useThemeStore } from "@/stores/theme";

export default defineComponent({
	name: "AccountSettingsView",
	components: { Button },
	data() {
		return {
			username: null as string | null,
			email: null as string | null,
			codes: null as string[] | null,
			generating: false,
			themeStore: useThemeStore(),
			sessionStore: useSessionStore(),
		};
	},
	async mounted() {
		try {
			const me = await repository.getMe();
			this.username = me.username;
			this.email = me.email;
		} catch {
			// The header shows who is signed in; settings stay usable without it.
		}
	},
	methods: {
		async generate() {
			this.generating = true;
			try {
				this.codes = await getRecoveryCodes();
				toast.success(
					this.codes && this.codes.length > 0
						? "New recovery codes generated."
						: "No recovery codes were generated.",
				);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				toast.error(`Could not generate recovery codes: ${message}`);
			} finally {
				this.generating = false;
			}
		},
		async signOut() {
			try {
				await signOutUser();
			} finally {
				await clearOfflineAccount();
				this.sessionStore.clearAccount();
				this.$router.push({ name: "signIn" });
			}
		},
	},
});
</script>

<template>
	<section class="page">
		<header>
			<h1 class="page-title">Account settings</h1>
			<p class="page-lead">
				Account details and preferences
			</p>
		</header>

		<div class="flex flex-col gap-4">
			<div class="panel row-between px-5 py-4">
				<span class="text-sm font-medium text-foreground">Username</span>
				<span class="text-sm text-muted-foreground">{{ username ?? "—" }}</span>
			</div>
			<div class="panel row-between px-5 py-4">
				<span class="text-sm font-medium text-foreground">Email</span>
				<span class="text-sm text-muted-foreground">{{ email ?? "—" }}</span>
			</div>
			<div class="panel row-between px-5 py-4">
				<span class="text-sm font-medium text-foreground">Language</span>
				<span class="text-sm text-muted-foreground">English</span>
			</div>

			<div class="panel space-y-4 px-5 py-4">
				<div>
					<h2 class="text-sm font-medium text-foreground">Theme</h2>
					<p class="mt-1 text-xs text-muted-foreground">
						Pick how MemoNest looks. The choice is stored on this device and
						is not synced to your account.
					</p>
				</div>
				<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3">
					<li v-for="theme in themeStore.themeOptions" :key="theme.id">
						<button
							type="button"
							class="w-full rounded-lg border p-3 text-left transition"
							:class="
								theme.id === themeStore.themeId
									? 'border-ring bg-accent/40'
									: 'border-border hover:bg-accent/30'
							"
							:aria-pressed="theme.id === themeStore.themeId"
							@click="themeStore.select(theme.id)"
						>
							<span
								class="mb-2 flex h-8 items-end gap-1 rounded-md border border-border p-1"
								:style="{ backgroundColor: theme.colors.background }"
							>
								<span
									class="h-2 w-6 rounded-sm"
									:style="{ backgroundColor: theme.colors.primary }"
								/>
								<span
									class="h-1.5 w-6 rounded-sm"
									:style="{
										backgroundColor: theme.colors.primary,
										opacity: 0.4,
									}"
								/>
							</span>
							<span class="block text-sm font-medium text-foreground">
								{{ theme.id }}
							</span>
						</button>
					</li>
				</ul>
			</div>

			<div class="panel space-y-4 px-5 py-4">
				<div class="row-between">
					<div>
						<h2 class="text-sm font-medium text-foreground">Recovery codes</h2>
						<p class="mt-1 text-xs text-muted-foreground">
							One-time codes that can reset your password if you ever forget it.
							Generating a new set invalidates the previous one. They are shown
							only once — store them somewhere safe.
						</p>
					</div>
					<Button variant="outline-muted" :disabled="generating" @click="generate">
						{{ generating ? "Generating…" : "Generate codes" }}
					</Button>
				</div>

				<ul v-if="codes" class="space-y-1">
					<li
						v-for="code in codes"
						:key="code"
						class="recovery-code rounded-md bg-muted px-3 py-1.5 font-mono text-sm text-foreground"
					>
						{{ code }}
					</li>
				</ul>
				<p v-else class="text-xs text-muted-foreground">
					No recovery codes set up yet.
				</p>
			</div>

			<div class="panel row-between px-5 py-4">
				<div>
					<h2 class="text-sm font-medium text-foreground">Sign out</h2>
					<p class="mt-1 text-xs text-muted-foreground">
						Sign out of MemoNest on this device.
					</p>
				</div>
				<Button variant="destructive" @click="signOut">Sign out</Button>
			</div>
		</div>
	</section>
</template>