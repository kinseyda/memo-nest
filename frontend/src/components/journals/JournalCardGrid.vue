<script lang="ts">
import { defineComponent } from "vue";
import { Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import SelectableCard from "@/components/journals/SelectableCard.vue";
import LoadingState from "@/components/LoadingState.vue";
import EmptyState from "@/components/EmptyState.vue";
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
import type { JournalConfiguration } from "@shared/types";

export default defineComponent({
	name: "JournalCardGrid",
	components: {
		Button,
		Trash2Icon,
		SelectableCard,
		LoadingState,
		EmptyState,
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
		selectJournal(journal: JournalConfiguration) {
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
		<LoadingState
			v-if="loading && journals.length === 0"
			text="Loading journals…"
		/>

		<EmptyState
			v-else-if="journals.length === 0"
			text="No journals yet. Create your first journal above."
		/>

		<div v-else class="flex flex-col gap-4">
			<SelectableCard
				v-for="journal in journals"
				:key="journal.id"
				as="article"
				:aria-label="`Select journal ${journal.name}`"
				@select="selectJournal(journal)"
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
									<Trash2Icon />{{
										deletingId === journal.id ? "Deleting…" : "Delete"
									}}
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle
										>Delete "{{ journal.name }}"?</AlertDialogTitle
									>
									<AlertDialogDescription>
										This will permanently delete the journal and all of its
										entries.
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
			</SelectableCard>
		</div>
	</div>
</template>
