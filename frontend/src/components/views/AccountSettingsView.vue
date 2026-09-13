<script lang="ts">
import { defineComponent } from "vue";
import { getRecoveryCodes } from "@/lib/auth";
import * as repository from "@/lib/repository";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";

export default defineComponent({
	name: "AccountSettingsView",
	components: { Button },
	data() {
		return {
			username: null as string | null,
			email: null as string | null,
			codes: null as string[] | null,
			generating: false,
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
				<span class="text-sm font-medium text-slate-200">Username</span>
				<span class="text-sm text-slate-400">{{ username ?? "—" }}</span>
			</div>
			<div class="panel row-between px-5 py-4">
				<span class="text-sm font-medium text-slate-200">Email</span>
				<span class="text-sm text-slate-400">{{ email ?? "—" }}</span>
			</div>
			<div class="panel row-between px-5 py-4">
				<span class="text-sm font-medium text-slate-200">Language</span>
				<span class="text-sm text-slate-400">English</span>
			</div>

			<div class="panel space-y-4 px-5 py-4">
				<div class="row-between">
					<div>
						<h2 class="text-sm font-medium text-slate-200">Recovery codes</h2>
						<p class="mt-1 text-xs text-slate-500">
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
						class="recovery-code rounded-md bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-100"
					>
						{{ code }}
					</li>
				</ul>
				<p v-else class="text-xs text-slate-600">
					No recovery codes set up yet.
				</p>
			</div>
		</div>
	</section>
</template>