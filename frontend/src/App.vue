<script lang="ts">
import { defineComponent, onBeforeUnmount } from "vue";
import { onSessionExpired, signOutUser } from "./lib/auth";
import { trpc } from "./lib/trpc";
import { useLayoutStore } from "./stores/layout";
import type { MePayload } from "../../shared/router";
import HorizontalLayout from "./components/layouts/HorizontalLayout.vue";
import VerticalLayout from "./components/layouts/VerticalLayout.vue";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import "vue-sonner/style.css";

type AuthState = "initializing" | "ready";

export default defineComponent({
	components: { HorizontalLayout, VerticalLayout, Toaster, Button },
	data() {
		return {
			state: "initializing" as AuthState,
			me: null as MePayload | null,
			meError: null as string | null,
		};
	},
	computed: {
		currentLayout() {
			const layoutStore = useLayoutStore();
			return layoutStore.layout === "vertical" ? VerticalLayout : HorizontalLayout;
		},
		isPublicRoute() {
			return this.$route.meta.public === true;
		},
		displayName() {
			return (
				this.me?.username ??
				this.me?.fullName ??
				this.me?.email ??
				this.me?.id ??
				"Account"
			);
		},
	},
	watch: {
		// After signing in (or back), fetch the profile for the layout header.
		"$route.meta.public"(isPublic: boolean | undefined) {
			if (!isPublic && !this.me) {
				this.loadMe();
			}
		},
	},
	mounted() {
		const layoutStore = useLayoutStore();
		layoutStore.update();
		const onResize = () => layoutStore.update();
		window.addEventListener("resize", onResize);
		onBeforeUnmount(() => {
			window.removeEventListener("resize", onResize);
		});

		onSessionExpired(() => {
			this.me = null;
			this.$router.push({ name: "signIn" });
		});

		this.bootstrap();
	},
	methods: {
async bootstrap() {
		// initAuth already ran in main.ts before the app was mounted.
		this.state = "ready";
		if (this.$route.meta.public !== true) {
			await this.loadMe();
		}
	},
		async loadMe() {
			this.meError = null;
			this.me = null;
			try {
				this.me = await trpc.me.query();
			} catch (error) {
				console.error("Failed to load auth data:", error);
				this.meError = error instanceof Error ? error.message : String(error);
			}
		},
		async signOut() {
			try {
				await signOutUser();
			} finally {
				this.me = null;
				this.$router.push({ name: "signIn" });
			}
		},
	},
});
</script>

<template>
<div class="min-h-screen bg-slate-950">
		<div v-if="state === 'initializing'" class="flex min-h-screen items-center justify-center">
			<p class="text-lg text-slate-400">Loading…</p>
		</div>

		<div v-else>
			<!-- Public pages (sign-in, sign-up, reset) render their own shell. -->
			<RouterView v-if="isPublicRoute" />

			<div v-else class="flex min-h-screen flex-col">
				<div
					v-if="meError"
					class="border-b border-amber-700/50 bg-amber-950/40 px-6 py-3 text-sm text-amber-300"
				>
					Could not load auth data from the API: {{ meError }}
				</div>

				<component :is="currentLayout">
					<template #header-actions>
						<span v-if="me" class="text-sm text-slate-400">
							{{ displayName }}
						</span>
						<Button
							variant="outline-muted"
							@click="signOut">
							Sign out
						</Button>
					</template>
					<RouterView />
				</component>
			</div>
		</div>

		<Toaster position="top-center" richColors />
	</div>
</template>