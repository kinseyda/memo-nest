<script lang="ts">
import { defineComponent } from "vue";
import { getRecoveryCodes, signOutUser } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { clearOfflineAccount } from "@/lib/offlineAuth";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session";
import { useThemeStore } from "@/stores/theme";
import PageHeader from "@/components/PageHeader.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import SettingsSection from "@/components/settings/SettingsSection.vue";

export default defineComponent({
	name: "AccountSettingsView",
	components: { Button, PageHeader, SettingsRow, SettingsSection },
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
				const message = errorMessage(error);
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
		<PageHeader
			title="Account settings"
			lead="Account details and preferences"
		/>

		<div class="flex flex-col gap-4">
			<SettingsRow label="Username">{{ username ?? "—" }}</SettingsRow>
			<SettingsRow label="Email">{{ email ?? "—" }}</SettingsRow>
			<SettingsRow label="Language">English</SettingsRow>

			<SettingsSection
				title="Theme"
				description="Pick how MemoNest looks. The choice is stored on this device and is not synced to your account."
			>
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
			</SettingsSection>

			<SettingsSection
				title="Recovery codes"
				description="One-time codes that can reset your password if you ever forget it. Generating a new set invalidates the previous one. They are shown only once — store them somewhere safe."
			>
				<template #actions>
					<Button
						variant="outline-muted"
						:disabled="generating"
						@click="generate"
					>
						{{ generating ? "Generating…" : "Generate codes" }}
					</Button>
				</template>

				<ul v-if="codes" class="space-y-1">
					<li v-for="code in codes" :key="code" class="recovery-code">
						{{ code }}
					</li>
				</ul>
				<p v-else class="text-xs text-muted-foreground">
					No recovery codes set up yet.
				</p>
			</SettingsSection>

			<SettingsSection
				title="Sign out"
				description="Sign out of MemoNest on this device."
			>
				<template #actions>
					<Button variant="destructive" @click="signOut">Sign out</Button>
				</template>
			</SettingsSection>
		</div>
	</section>
</template>
