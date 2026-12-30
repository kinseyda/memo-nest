<script lang="ts">
import { defineComponent } from "vue";
import { MoreVerticalIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import SelectableCard from "@/components/journals/SelectableCard.vue";
import EmptyState from "@/components/EmptyState.vue";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { DayRecordListItem, JournalConfiguration } from "@shared/types";

export default defineComponent({
	name: "JournalEntryList",
	components: {
		Button,
		MoreVerticalIcon,
		Trash2Icon,
		SelectableCard,
		EmptyState,
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger,
		AlertDialog,
		AlertDialogAction,
		AlertDialogCancel,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogFooter,
		AlertDialogHeader,
		AlertDialogTitle,
	},
	props: {
		journal: {
			type: Object as () => JournalConfiguration,
			required: true,
		},
		entries: {
			type: Array as () => DayRecordListItem[],
			default: () => [],
		},
	},
	emits: ["delete"],
	data() {
		// Deleting starts from a menu item, which is gone by the time the
		// confirmation is answered, so the record being confirmed is held here
		// and the dialog is opened from state rather than by a trigger button.
		// Visibility is deliberately not derived from the target:
		// AlertDialogAction closes the dialog before the click handler we pass
		// it runs (the component's own handler is merged ahead of the fallthrough
		// attr), so a shared flag would clear the target before the confirm
		// handler could read it and the delete would silently do nothing.
		return {
			deleteTarget: null as DayRecordListItem | null,
			deleteOpen: false,
		};
	},
	methods: {
		// The row's slot in the entrance stagger. Entries read oldest first, so
		// the slot counts back from the newest entry and the cascade starts at
		// the most recent row.
		entranceStep(index: number): number {
			return this.entries.length - 1 - index;
		},
		openEntry(entry: DayRecordListItem) {
			// journalId is passed explicitly: the detail view uses it to scope the
			// record lookup to this journal.
			this.$router.push({
				name: "journalEntryDetail",
				params: { journalId: this.journal.id, dayRecordId: entry.id },
			});
		},
		askDelete(entry: DayRecordListItem) {
			this.deleteTarget = entry;
			this.deleteOpen = true;
		},
		closeDelete() {
			this.deleteOpen = false;
		},
		confirmDelete() {
			// Read the target before clearing it: this handler can run after the
			// dialog has already closed itself.
			const entry = this.deleteTarget;
			this.deleteTarget = null;
			this.deleteOpen = false;
			if (!entry) return;
			this.$emit("delete", entry);
		},
		dailyLabel(entry: DayRecordListItem): string {
			return `${entry.dailyCount} daily ${
				entry.dailyCount === 1 ? "entry" : "entries"
			}`;
		},
		quickLabel(entry: DayRecordListItem): string {
			return `${entry.quickCount} quick ${
				entry.quickCount === 1 ? "entry" : "entries"
			}`;
		},
	},
});
</script>

<template>
	<EmptyState v-if="entries.length === 0" text="No days yet." />

	<!-- pb-24 reserves the band the form FABs occupy (2rem offset plus their
	     4rem height) so the last rows can always be scrolled clear of them
	     instead of being permanently covered. -->
	<ul v-else class="flex flex-col gap-2 pb-24">
		<SelectableCard
			v-for="(entry, index) in entries"
			:key="entry.id"
			as="li"
			variant="row"
			:entrance-index="entranceStep(index)"
			@select="openEntry(entry)"
		>
			<span class="shrink-0 text-sm text-foreground">{{ entry.date }}</span>

			<!-- What the day holds, named so the counts are not bare numbers. -->
			<span
				v-if="entry.dailyCount > 0"
				class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
			>
				{{ dailyLabel(entry) }}
			</span>
			<span
				v-if="entry.quickCount > 0"
				class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
			>
				{{ quickLabel(entry) }}
			</span>

			<!-- Always rendered: the flex-1 here is what holds the actions menu
			     against the right edge, so conditionally dropping the element
			     would move the menu up against the date. An entry with no
			     summary leaves an empty spacer instead. -->
			<span class="min-w-0 flex-1 truncate text-sm text-muted-foreground">
				{{ entry.summary }}
			</span>

			<DropdownMenu>
				<DropdownMenuTrigger as-child>
					<Button
						variant="ghost"
						size="icon-sm"
						:aria-label="`Day actions for ${entry.date}`"
						@click.stop
						@keydown.stop
					>
						<MoreVerticalIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" class="min-w-40">
					<DropdownMenuItem variant="destructive" @click="askDelete(entry)">
						<Trash2Icon />
						Delete
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</SelectableCard>
	</ul>

	<AlertDialog :open="deleteOpen" @update:open="closeDelete">
		<AlertDialogContent>
			<AlertDialogHeader>
				<AlertDialogTitle
					>Delete the day for {{ deleteTarget?.date }}?</AlertDialogTitle
				>
				<AlertDialogDescription>
					This deletes the day and all of its entries. You cannot undo this.
				</AlertDialogDescription>
			</AlertDialogHeader>
			<AlertDialogFooter>
				<AlertDialogCancel>Cancel</AlertDialogCancel>
				<AlertDialogAction @click="confirmDelete">Delete</AlertDialogAction>
			</AlertDialogFooter>
		</AlertDialogContent>
	</AlertDialog>
</template>
