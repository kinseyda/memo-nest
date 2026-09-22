<script lang="ts">
import { defineComponent } from "vue";
import * as repository from "@/lib/repository";
import { getPref, setPref } from "@/lib/preferences";
import { syncEngine } from "@/lib/sync";
import { Button } from "@/components/ui/button";
import { Sun, Zap } from "@lucide/vue";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	DISPLAY_MODES,
	DISPLAY_MODE_PREF_KEY,
	resolveDisplayMode,
} from "../journals/displayModes";
import type { DayRecordPayload, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalDetailView",
	components: {
		Button,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Sun,
		Zap,
	},
	props: {
		journalId: { type: String, required: true },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			journals: [] as JournalConfiguration[],
			entries: [] as DayRecordPayload[],
			loading: false,
			error: null as string | null,
			displayModeId: DISPLAY_MODES[0].id,
		};
	},
	computed: {
		displayModes() {
			return DISPLAY_MODES;
		},
		displayMode() {
			return resolveDisplayMode(this.displayModeId);
		},
	},
	watch: {
		journalId: {
			immediate: true,
			handler() {
				void this.loadJournal();
			},
		},
	},
	mounted() {
		void this.restoreDisplayMode();
	},
	methods: {
		// Restore the persisted display mode the user last picked.
		async restoreDisplayMode() {
			this.displayModeId = await getPref(
				DISPLAY_MODE_PREF_KEY,
				DISPLAY_MODES[0].id,
			);
		},
		async loadJournal() {
			this.loading = true;
			this.journal = null;
			this.error = null;
			try {
				// Converge with the server before reading the local store so
				// entries added elsewhere appear here; a no-op on the web.
				await syncEngine.syncNow();
				this.journals = await repository.listJournals();
				this.journal = await repository.getJournalConfig({
					journalId: this.journalId,
				});
				this.entries = await repository.listDayRecords({
					journalId: this.journalId,
				});
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
		// The select value arrives as reka-ui's loose model value union; coerce
		// rather than fight the emitted type.
		switchJournal(value: unknown) {
			const journalId = typeof value === "string" ? value : "";
			if (journalId === "" || journalId === this.journalId) return;
			this.$router.push({
				name: "journalEntries",
				params: { journalId },
			});
		},
		async changeDisplayMode(value: unknown) {
			if (typeof value !== "string") return;
			this.displayModeId = value;
			await setPref(DISPLAY_MODE_PREF_KEY, value);
		},
		backToJournals() {
			this.$router.push({ name: "entries" });
		},
		openForm(entryType: "daily" | "quick") {
			this.$router.push({
				name: "journalForm",
				params: { journalId: this.journalId, entryType },
			});
		},
		async deleteEntry(entry: DayRecordPayload) {
			if (!this.journal) return;
			this.loading = true;
			this.error = null;
			try {
				await repository.deleteDayRecord({
					dayRecordId: entry.id,
				});
				this.entries = this.entries.filter((e) => e.id !== entry.id);
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
	},
});
</script>

<template>
	<section class="page">
		<header v-if="journals.length > 0" class="flex flex-wrap items-center gap-3">
			<Select :model-value="journalId" @update:model-value="switchJournal">
				<SelectTrigger class="min-w-44" aria-label="Journal">
					<SelectValue placeholder="Select journal" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem v-for="journal in journals" :key="journal.id" :value="journal.id">
						{{ journal.name }}
					</SelectItem>
				</SelectContent>
			</Select>

			<Select :model-value="displayModeId" @update:model-value="changeDisplayMode">
				<SelectTrigger class="min-w-40" aria-label="Display mode">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem v-for="mode in displayModes" :key="mode.id" :value="mode.id">
						{{ mode.label }}
					</SelectItem>
				</SelectContent>
			</Select>

			<div class="ml-auto flex items-center gap-3">
				<span v-if="journal" class="muted">
					{{ entries.length }} {{ entries.length === 1 ? "entry" : "entries" }}
				</span>
				<Button variant="outline" @click="backToJournals">
					Back to journals
				</Button>
			</div>
		</header>

		<p v-if="loading" class="muted">Loading journal…</p>

		<div v-else-if="error" class="panel--error">
			<p>{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournals">
				Back to journals
			</Button>
		</div>

		<template v-else-if="journal">
			<component :is="displayMode.component" :journal="journal" :entries="entries" @delete="deleteEntry" />
		</template>

		<!-- Floating action buttons stay visible regardless of load state. Anchored to
		     the layout's content container (SidebarInset on the horizontal layout,
		     the relative wrapper in VerticalLayout), so they stay inside the view
		     area, clear of the sidebar and nav dock. -->
		<Button size="icon" class="absolute bottom-4 left-4 m-4 z-40 size-16 rounded-full shadow-lg"
			aria-label="Add daily form entry" @click="openForm('daily')">
			<Sun class="size-8" />
		</Button>
		<Button size="icon" class="absolute bottom-4 right-4 m-4 z-40 size-16 rounded-full shadow-lg"
			aria-label="Add quick form entry" @click="openForm('quick')">
			<Zap class="size-8" />
		</Button>
	</section>
</template>