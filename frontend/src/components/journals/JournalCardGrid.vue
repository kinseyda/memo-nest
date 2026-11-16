<script lang="ts">
import { defineComponent } from "vue";
import { MoreVerticalIcon, SquarePenIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import SelectableCard from "@/components/journals/SelectableCard.vue";
import LoadingState from "@/components/LoadingState.vue";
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
import type { JournalListItem } from "@shared/types";

export default defineComponent({
	name: "JournalCardGrid",
	components: {
		Button,
		MoreVerticalIcon,
		SquarePenIcon,
		Trash2Icon,
		SelectableCard,
		LoadingState,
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
		journals: {
			type: Array as () => JournalListItem[],
			required: true,
		},
		loading: { type: Boolean, default: false },
		deletingId: {
			type: String as () => string | null,
			default: null,
		},
		// What the empty state says when there are no journals. The journals
		// list passes an offline-aware message so an empty device store is not
		// read as an account with no journals.
		emptyText: { type: String, default: "No journals yet." },
		// Make a card open the journal's form editor rather than the journal.
		// Used on the form configuration page.
		configurable: { type: Boolean, default: false },
		// The journal whose config dialog is open, so its menu can be
		// disabled while editing.
		configuringId: {
			type: String as () => string | null,
			default: null,
		},
		// Entry count per journal id, shown as a card subtitle when present.
		entryCounts: {
			type: Object as () => Record<string, number>,
			default: () => ({}),
		},
	},
	emits: ["select", "delete", "configure-daily"],
	data() {
		// Deleting starts from a menu item, which is gone by the time the
		// confirmation is answered, so the journal being confirmed is held here
		// and the dialog is opened from state rather than by a trigger button.
		// Visibility is deliberately not derived from the target:
		// AlertDialogAction closes the dialog before the click handler we pass
		// it runs (the component's own handler is merged ahead of the fallthrough
		// attr), so a shared flag would clear the target before the confirm
		// handler could read it and the delete would silently do nothing.
		return {
			deleteTarget: null as JournalListItem | null,
			deleteOpen: false,
		};
	},
	methods: {
		// The whole card is the action: it opens the journal, or that journal's
		// form editor on the configuration page.
		activate(journal: JournalListItem) {
			if (this.configurable) {
				this.$emit("configure-daily", journal);
				return;
			}
			this.$emit("select", journal);
		},
		askDelete(journal: JournalListItem) {
			this.deleteTarget = journal;
			this.deleteOpen = true;
		},
		closeDelete() {
			this.deleteOpen = false;
		},
		confirmDelete() {
			// Read the target before clearing it: this handler can run after the
			// dialog has already closed itself.
			const journal = this.deleteTarget;
			this.deleteTarget = null;
			this.deleteOpen = false;
			if (!journal) return;
			this.$emit("delete", journal);
		},
		// The card subtitle, or null when this journal's count is unknown.
		entryLabel(journal: JournalListItem): string | null {
			const count = this.entryCounts[journal.id];
			if (count === undefined) return null;
			return `${count} ${count === 1 ? "entry" : "entries"}`;
		},
	},
});
</script>

<template>
	<div>
		<LoadingState
			v-if="loading && journals.length === 0"
			text="Loading journals…"
		/>

		<EmptyState v-else-if="journals.length === 0" :text="emptyText" />

		<div v-else class="flex flex-col gap-4">
			<SelectableCard
				v-for="(journal, index) in journals"
				:key="journal.id"
				as="article"
				:entrance-index="index"
				:aria-label="
					configurable
						? `Configure forms for ${journal.name}`
						: `Select journal ${journal.name}`
				"
				@select="activate(journal)"
			>
				<div class="row-between">
					<div>
						<div class="flex items-center gap-2">
							<SquarePenIcon
								v-if="configurable"
								class="size-4 shrink-0 text-muted-foreground"
								aria-hidden="true"
							/>
							<h2 class="heading">{{ journal.name }}</h2>
						</div>
						<p v-if="entryLabel(journal)" class="text-sm text-muted-foreground">
							{{ entryLabel(journal) }}
						</p>
					</div>
					<DropdownMenu>
						<DropdownMenuTrigger as-child>
							<Button
								variant="ghost"
								size="icon-sm"
								:disabled="deletingId !== null || configuringId !== null"
								:aria-label="`Journal actions for ${journal.name}`"
								@click.stop
								@keydown.stop
							>
								<MoreVerticalIcon />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" class="min-w-40">
							<DropdownMenuItem
								variant="destructive"
								@click="askDelete(journal)"
							>
								<Trash2Icon />
								Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</SelectableCard>
		</div>

		<AlertDialog :open="deleteOpen" @update:open="closeDelete">
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle
						>Delete "{{ deleteTarget?.name }}"?</AlertDialogTitle
					>
					<AlertDialogDescription>
						This will permanently delete the journal and all of its entries.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction @click="confirmDelete">Delete</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	</div>
</template>
