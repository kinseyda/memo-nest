<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { getPref, setPref } from "@/lib/preferences";
import { seedJournalDays } from "@/lib/seedDebugData";
import { useDebugModeStore } from "@/stores/debugMode";
import { Button } from "@/components/ui/button";
import { Bug, Library, Sun, Zap } from "@lucide/vue";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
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
import type {
	DayRecordListItem,
	JournalConfiguration,
	JournalListItem,
} from "@shared/types";

export default defineComponent({
	name: "JournalEntriesView",
	components: {
		Button,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Library,
		Sun,
		Zap,
		Bug,
		FloatingActionButton,
		LoadingState,
		ErrorState,
		PageTransition,
		FadeTransition,
	},
	props: {
		journalId: { type: String, required: true },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			journals: [] as JournalListItem[],
			entries: [] as DayRecordListItem[],
			loading: false,
			seeding: false,
			error: null as string | null,
			displayModeId: DISPLAY_MODES[0].id,
			debugStore: useDebugModeStore(),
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
				// Repository reads converge with the server before the local
				// store is read, so entries added elsewhere appear here. The
				// three reads are independent, so they are issued together:
				// httpBatchLink coalesces them into a single round-trip instead
				// of paying one per read.
				const [journals, journal, entries] = await Promise.all([
					repository.listJournals(),
					repository.getJournalConfig({ journalId: this.journalId }),
					repository.listDayRecords({ journalId: this.journalId }),
				]);
				this.journals = journals;
				this.journal = journal;
				this.entries = entries;
			} catch (error) {
				this.error = errorMessage(error);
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
		backToJournal() {
			// all=1 opts out of the journals entry's resume so this lands on the
			// grid instead of the journal being left behind.
			this.$router.push({ name: "entries", query: { all: "1" } });
		},
		openForm(entryType: "daily" | "quick") {
			this.$router.push({
				name: "journalForm",
				params: { journalId: this.journalId, entryType },
			});
		},
		async deleteEntry(entry: DayRecordListItem) {
			if (!this.journal) return;
			this.loading = true;
			this.error = null;
			try {
				await repository.deleteDayRecord({
					dayRecordId: entry.id,
				});
				this.entries = this.entries.filter((e) => e.id !== entry.id);
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
		// Debug-only: backfills a year of days (today and the preceding ones)
		// with randomly generated entries. Days that already have data are
		// skipped.
		async seedDebugData() {
			if (!this.journal) return;
			this.seeding = true;
			this.error = null;
			try {
				const existingDates = new Set(this.entries.map((e) => e.date));
				const seeded = await seedJournalDays(
					this.journalId,
					this.journal,
					existingDates,
				);
				toast.success(
					seeded > 0
						? `Seeded ${seeded} day${seeded === 1 ? "" : "s"} of data.`
						: "Every day already has an entry.",
				);
				await this.loadJournal();
			} catch (error) {
				const message = errorMessage(error);
				this.error = message;
				toast.error(`Could not seed data: ${message}`);
			} finally {
				this.seeding = false;
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page">
		<!-- Sticky to the scroller in AppLayout's <main>, so the journal and
		     display-mode selects stay reachable while the entries scroll
		     beneath; the opaque background keeps them from showing through. -->
		<header
			v-if="journals.length > 0"
			class="sticky top-0 z-10 flex w-full flex-nowrap items-start gap-3 bg-background py-4"
		>
			<Button
				variant="outline"
				size="icon"
				aria-label="Back to journals"
				@click="backToJournal"
			>
				<Library />
			</Button>

			<div class="flex min-w-0 flex-1 flex-col items-start gap-1">
				<Select :model-value="journalId" @update:model-value="switchJournal">
					<SelectTrigger class="w-full" aria-label="Journal">
						<SelectValue placeholder="Select journal" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem
							v-for="journal in journals"
							:key="journal.id"
							:value="journal.id"
						>
							{{ journal.name }}
						</SelectItem>
					</SelectContent>
				</Select>
			</div>

			<div class="flex min-w-0 flex-1 items-start justify-end gap-3">
				<Button
					v-if="debugStore.enabled && journal"
					variant="outline"
					class="shrink-0"
					:disabled="seeding"
					@click="seedDebugData"
				>
					<Bug class="size-4" />
					{{ seeding ? "Seeding…" : "Seed a year" }}
				</Button>

				<div class="min-w-0 flex-1">
					<Select
						:model-value="displayModeId"
						@update:model-value="changeDisplayMode"
					>
						<SelectTrigger class="w-full" aria-label="Display mode">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem
								v-for="mode in displayModes"
								:key="mode.id"
								:value="mode.id"
							>
								{{ mode.label }}
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>
		</header>

		<template v-if="loading">
			<FadeTransition>
				<LoadingState text="Loading journal…" />
			</FadeTransition>
		</template>

		<template v-else-if="error">
			<FadeTransition>
				<ErrorState
					:error="error"
					action-label="Back to journals"
					@action="backToJournal"
				/>
			</FadeTransition>
		</template>

		<template v-else-if="journal">
			<FadeTransition :key="displayModeId">
				<component
					:is="displayMode.component"
					:journal="journal"
					:entries="entries"
					@delete="deleteEntry"
				/>
			</FadeTransition>
		</template>
		<!-- Anchored to the layout's content container (SidebarInset) through
		     PageTransition's overlay slot, so the buttons stay inside the view
		     area, clear of the sidebar and nav dock, and outside the animated
		     section whose transform would otherwise become their containing
		     block. Kept visible regardless of load state. -->
		<template #overlay>
			<FloatingActionButton
				label="Add daily form entry"
				position="left"
				@click="openForm('daily')"
			>
				<Sun class="size-8" />
			</FloatingActionButton>
			<FloatingActionButton
				label="Add quick form entry"
				@click="openForm('quick')"
			>
				<Zap class="size-8" />
			</FloatingActionButton>
		</template>
	</PageTransition>
</template>
