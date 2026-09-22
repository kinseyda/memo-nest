<script lang="ts">
import { defineComponent } from "vue";
import { Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalList",
	components: {
		Button,
		Trash2Icon,
		AlertDialog,
		AlertDialogAction,
		AlertDialogCancel,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogFooter,
		AlertDialogHeader,
		AlertDialogTitle,
		AlertDialogTrigger,
	},
	props: {
		journals: {
			type: Array as () => JournalConfiguration[],
			required: true,
		},
		loading: { type: Boolean, default: false },
		deletingId: {
			type: String as () => string | null,
			default: null,
		},
	},
	emits: ["select", "delete"],
	methods: {
		selectJournal(journal: JournalConfiguration, event?: KeyboardEvent) {
			// Ignore key events that bubbled up from a nested control (e.g. the
			// delete button); only a direct activation of the box selects.
			if (event && event.target !== event.currentTarget) return;
			this.$emit("select", journal);
		},
		deleteJournal(journal: JournalConfiguration) {
			this.$emit("delete", journal);
		},
	},
});
</script>

<template>
	<div>
		<p v-if="loading && journals.length === 0" class="muted">
			Loading journals…
		</p>

		<p v-else-if="journals.length === 0" class="muted">
			No journals yet. Create your first journal above.
		</p>

		<div v-else class="flex flex-col gap-4">
			<article
				v-for="journal in journals"
				:key="journal.id"
				class="panel cursor-pointer transition duration-150 hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
				role="button"
				tabindex="0"
				:aria-label="`Select journal ${journal.name}`"
				@click="selectJournal(journal)"
				@keydown.enter.prevent="selectJournal(journal, $event)"
				@keydown.space.prevent="selectJournal(journal, $event)"
			>
				<div class="row-between">
					<div>
						<h2 class="heading">{{ journal.name }}</h2>
					</div>
					<div class="flex items-center gap-2">
						<AlertDialog>
							<AlertDialogTrigger as-child>
								<Button
									variant="destructive"
									:disabled="deletingId !== null"
									:aria-label="`Delete journal ${journal.name}`"
									@click.stop
									@keydown.stop
								>
									<Trash2Icon />{{ deletingId === journal.id ? "Deleting…" : "Delete" }}
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>Delete "{{ journal.name }}"?</AlertDialogTitle>
									<AlertDialogDescription>
										This will permanently delete the journal and all of its entries.
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>Cancel</AlertDialogCancel>
									<AlertDialogAction
									:disabled="deletingId === journal.id"
									@click="deleteJournal(journal)"
								>
									Delete
								</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
					</div>
				</div>
			</article>
		</div>
	</div>
</template>