<script lang="ts">
import { defineComponent } from "vue";
import { initAuth, keycloak } from "./lib/auth";
import { trpc } from "./lib/trpc";
import { MePayload } from "../../shared/router";
import HorizontalLayout from "./components/layouts/HorizontalLayout.vue";
import VerticalLayout from "./components/layouts/VerticalLayout.vue";
import { Toaster } from "@/components/ui/sonner";
import "vue-sonner/style.css";

type AuthState = "initializing" | "authenticated" | "error";

export default defineComponent({
	components: { HorizontalLayout, VerticalLayout, Toaster },
	data() {
		return {
			state: "initializing" as AuthState,
			layout: "horizontal" as "horizontal" | "vertical",
			me: null as MePayload | null,
			meError: null as string | null,
		};
	},
	computed: {
		currentLayout() {
			return this.layout === "vertical" ? VerticalLayout : HorizontalLayout;
		},
	},
	mounted() {
		this.updateLayout();
		window.addEventListener("resize", this.updateLayout);
		this.authenticate();
	},
	beforeUnmount() {
		window.removeEventListener("resize", this.updateLayout);
	},
	methods: {
		updateLayout() {
			// Portrait phone screens get the bottom-docked vertical layout;
			// landscape and wide screens use the top header/nav layout.
			this.layout =
				window.innerHeight > window.innerWidth ? "vertical" : "horizontal";
		},
		async authenticate() {
			try {
				const authenticated = await initAuth();
				this.state = authenticated ? "authenticated" : "error";
				if (authenticated) {
					await this.loadMe();
				}
			} catch (error) {
				console.error("Authentication initialization failed:", error);
				this.state = "error";
			}
		},
		async loadMe() {
			this.meError = null;
			this.me = null;
			try {
				this.me = await trpc.me.query();
			} catch (error) {
				console.error("Failed to load auth data:", error);
				this.meError =
					error instanceof Error ? error.message : String(error);
			}
		},
		async tryAgain() {
			await keycloak.login();
		},
		signOut() {
			void keycloak.logout({ redirectUri: window.location.origin });
		},
	},
});
</script>

<template>
<div class="min-h-screen bg-slate-950">
		<div v-if="state === 'initializing'" class="flex min-h-screen items-center justify-center">
			<p class="text-lg text-slate-400">Redirecting to sign-in…</p>
		</div>

    <div
      v-else-if="state === 'error'"
		class="flex min-h-screen flex-col items-center justify-center gap-6 text-center"
    >
      <div>
        <h1 class="text-3xl font-bold text-slate-50">Sign-in failed</h1>
        <p class="mt-3 max-w-md text-slate-400">
          We could not authenticate you with the sign-in server. Please try
          again.
        </p>
      </div>
      <button
        class="rounded-lg bg-indigo-500 px-6 py-2.5 font-medium text-white transition hover:bg-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
        @click="tryAgain"
      >
        Try again
      </button>
    </div>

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
						{{ me.username ?? me.email ?? me.id }}
					</span>
					<button
						class="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
						@click="signOut">
						Sign out
					</button>
				</template>
				<RouterView />
			</component>
		</div>

		<Toaster position="top-center" richColors />
	</div>
</template>
