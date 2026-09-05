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
		<p v-if="loading && journals.length === 0" class="text-sm text-slate-400">
			Loading journals…
		</p>

		<p v-else-if="journals.length === 0" class="text-sm text-slate-400">
			No journals yet. Create your first journal above.
		</p>

		<div v-else class="flex flex-col gap-4">
			<article v-for="journal in journals" :key="journal.id"
				class="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
				<div class="flex items-center justify-between gap-4">
					<div>
						<h2 class="font-semibold text-slate-100">{{ journal.name }}</h2>
						<span class="text-xs uppercase tracking-wider text-slate-500">
							{{ journal.dailyFormConfiguration.groups.length }} daily · {{ journal.quickFormConfiguration.groups.length }} quick
						</span>
					</div>
					<div class="flex items-center gap-2">
						<Button variant="secondary" @click="selectJournal(journal)">
							View entries
						</Button>
						<AlertDialog>
							<AlertDialogTrigger as-child>
								<Button
									variant="destructive"
									:disabled="deletingId !== null"
									:aria-label="`Delete journal ${journal.name}`"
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
										class="bg-destructive text-white hover:bg-destructive/90"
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