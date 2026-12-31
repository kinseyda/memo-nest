<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import {
	Bookmark as BookmarkIcon,
	ChevronRight as ChevronRightIcon,
	Library as LibraryIcon,
	MoreVertical as MoreVerticalIcon,
	Trash2 as Trash2Icon,
} from "@lucide/vue";
import { errorMessage } from "@/lib/errors";
import { FORM_KIND_OPTIONS } from "@/lib/formConfig";
import type { FormKind } from "@/lib/formConfig";
import { useFormConfigStore } from "@/stores/formConfig";
import FormIcon from "@/components/FormIcon.vue";
import FormPresetPanel from "@/components/config/FormPresetPanel.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import JournalCardGrid from "@/components/journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import type { FormConfiguration, JournalListItem } from "@shared/types";

// The configuration entry point. Without a journal id it is the picker; with
// one it is that journal's forms overview. Both routes share this view so the
// journal list is loaded once and "Change journal" only drops the id.
export default defineComponent({
	name: "FormConfigView",
	components: {
		AlertDialog,
		AlertDialogAction,
		AlertDialogCancel,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogFooter,
		AlertDialogHeader,
		AlertDialogTitle,
		BookmarkIcon,
		Button,
		ChevronRightIcon,
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger,
		ErrorState,
		FormIcon,
		FormPresetPanel,
		Input,
		JournalCardGrid,
		Label,
		LibraryIcon,
		LoadingState,
		MoreVerticalIcon,
		PageHeader,
		PageTransition,
		SegmentedToggle,
		Trash2Icon,
	},
	data() {
		// Deleting starts from a menu item that is gone by the time the
		// confirmation is answered, so the journal being confirmed is held here.
		return {
			store: useFormConfigStore(),
			kind: "daily" as FormKind,
			deleteTarget: null as JournalListItem | null,
			deleteOpen: false,
			deleting: false,
		};
	},
	computed: {
		journalId(): string | null {
			const id = this.$route.params.journalId;
			return typeof id === "string" && id !== "" ? id : null;
		},
		isOverview(): boolean {
			return this.journalId !== null;
		},
		journal() {
			return this.store.journal;
		},
		forms(): FormConfiguration[] {
			return this.store.formsOf(this.kind);
		},
		dirtyIds(): string[] {
			return this.store.dirtyFormIds(this.kind);
		},
		dirtyForms(): FormConfiguration[] {
			return this.forms.filter((form) => this.dirtyIds.includes(form.id));
		},
		// The kind switch carries the counts so each side says how much it holds.
		kindOptions(): { value: string; label: string }[] {
			return FORM_KIND_OPTIONS.map((option) => ({
				value: option.value,
				label: `${option.label} · ${
					option.value === "daily"
						? this.store.dailyForms.length
						: this.store.quickForms.length
				}`,
			}));
		},
		// What the chosen kind is for, in the words the journal itself uses.
		kindHint(): string {
			return this.kind === "daily"
				? "One entry each day. You can edit today's answers until the daily reset time."
				: "One entry every time you add it. Use it for things that happen more than once a day.";
		},
		kindLabel(): string {
			return this.kind === "daily" ? "Daily" : "Quick";
		},
		hasUnsavedChanges(): boolean {
			return (
				this.dirtyForms.length > 0 ||
				(this.kind === "daily" && this.store.dailyResetTimeDirty)
			);
		},
		unsavedText(): string {
			const count = this.dirtyForms.length;
			const resetDirty =
				this.kind === "daily" && this.store.dailyResetTimeDirty;
			if (count === 0) {
				return resetDirty
					? "The daily reset time has changes that are not saved."
					: "";
			}
			const formsText =
				count === 1
					? "1 form has changes that are not saved."
					: `${count} forms have changes that are not saved.`;
			return resetDirty
				? `${formsText} The daily reset time also has changes that are not saved.`
				: formsText;
		},
		saving(): boolean {
			return this.store.saving === this.kind;
		},
		journalMeta(): string {
			const daily = this.store.dailyForms.length;
			const quick = this.store.quickForms.length;
			return `${daily} daily ${daily === 1 ? "form" : "forms"} · ${quick} quick ${
				quick === 1 ? "form" : "forms"
			}`;
		},
		loading(): boolean {
			return this.isOverview ? this.store.loadingConfig : false;
		},
	},
	watch: {
		// The same view serves both routes, so opening another journal (or
		// returning to the picker) is a prop-level change rather than a mount.
		journalId: {
			immediate: true,
			handler(id: string | null) {
				if (id) void this.store.load(id);
				else void this.store.loadJournals();
			},
		},
	},
	mounted() {
		void this.store.loadJournals();
	},
	methods: {
		openJournal(journal: JournalListItem) {
			void this.$router.push({
				name: "formConfig",
				params: { journalId: journal.id },
			});
		},
		changeJournal() {
			void this.$router.push({ name: "config", query: { all: "1" } });
		},
		goToPicker() {
			void this.$router.replace({ name: "config", query: { all: "1" } });
		},
		selectKind(value: string) {
			if (value === "daily" || value === "quick") this.kind = value;
		},
		openForm(form: FormConfiguration) {
			this.openFormById(form.id);
		},
		openFormById(formId: string) {
			if (!this.journalId) return;
			void this.$router.push({
				name: "formEditor",
				params: {
					journalId: this.journalId,
					kind: this.kind,
					formId,
				},
			});
		},
		// A new form is not saved until the editor's Save runs, so the only
		// thing to do here is open it.
		create(presetKey: string | null) {
			const formId =
				presetKey === null
					? this.store.addBlankForm(this.kind)
					: this.store.addPresetForm(this.kind, presetKey);
			if (formId) this.openFormById(formId);
		},
		deleteForm(form: FormConfiguration) {
			this.store.deleteForm(this.kind, form.id);
		},
		setDailyResetTime(value: string | number | undefined) {
			if (value === undefined) return;
			this.store.setDailyResetTime(String(value));
		},
		// Saving writes the whole kind, so a form that fails validation is
		// opened where its fields can be fixed.
		async save() {
			const resetOnly =
				this.kind === "daily" &&
				this.store.dailyResetTimeDirty &&
				this.dirtyForms.length === 0;
			const result = await this.store.save(this.kind);
			if (!result.ok) {
				toast.error(result.message);
				if (result.formId) this.openFormById(result.formId);
				return;
			}
			toast.success(
				resetOnly
					? "Daily reset time saved."
					: `${this.kindLabel} forms saved.`,
			);
		},
		formName(form: FormConfiguration): string {
			return form.name.trim() || "Untitled form";
		},
		formMeta(form: FormConfiguration): string {
			const groups = form.groups.length;
			const fields = form.groups.reduce(
				(total, group) => total + group.fields.length,
				0,
			);
			return `${groups} ${groups === 1 ? "group" : "groups"} · ${fields} ${
				fields === 1 ? "field" : "fields"
			}`;
		},
		isDirty(form: FormConfiguration): boolean {
			return this.dirtyIds.includes(form.id);
		},
		isSaved(form: FormConfiguration): boolean {
			return this.store.isSaved(this.kind, form.id);
		},
		askDeleteJournal(journal: JournalListItem) {
			this.deleteTarget = journal;
			this.deleteOpen = true;
		},
		closeDelete() {
			this.deleteOpen = false;
		},
		async confirmDelete() {
			// Read the target before clearing it: the dialog closes itself
			// before this handler runs.
			const target = this.deleteTarget;
			this.deleteTarget = null;
			this.deleteOpen = false;
			if (!target) return;
			const wasOpen = this.store.journal?.id === target.id;
			this.deleting = true;
			try {
				await this.store.deleteJournal(target.id);
				toast.success(`Journal "${target.name}" deleted.`);
				if (wasOpen) this.goToPicker();
			} catch (error) {
				toast.error(errorMessage(error));
			} finally {
				this.deleting = false;
			}
		},
		async retry() {
			if (this.journalId) {
				await this.store.load(this.journalId);
			} else {
				await this.store.loadJournals();
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page page--wide -mx-3 md:mx-auto">
		<PageHeader :title="isOverview ? 'Form configuration' : 'Journals'" />

		<!-- Picker: the journal is chosen once and remembered; ?all=1 is the
		     explicit request to see this grid again. -->
		<template v-if="!isOverview">
			<ErrorState
				v-if="store.loadError"
				:error="store.loadError"
				action-label="Try again"
				@action="retry"
			/>
			<JournalCardGrid
				v-else
				:journals="store.journals"
				:loading="store.loadingJournals"
				:deleting-id="deleting ? (deleteTarget?.id ?? null) : null"
				:configurable="true"
				empty-text="No journals yet. Create one from the journal screen first."
				@delete="askDeleteJournal"
				@configure="openJournal"
			/>
		</template>

		<!-- Overview: the journal card, then one card holding the kind switch
		     and that kind's forms, with the new-form panel beside them. -->
		<template v-else>
			<LoadingState v-if="loading && !journal" text="Loading configuration…" />

			<ErrorState
				v-else-if="!journal"
				:error="store.loadError ?? 'This journal is not available.'"
				action-label="Back to journals"
				@action="goToPicker"
			/>

			<template v-else>
				<!-- The actions hold a line of their own until the card is wide
				     enough to keep the journal name readable beside them. -->
				<div
					class="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-xl border border-border bg-card p-4 sm:gap-x-4"
					data-tour="config-journal"
				>
					<div
						class="grid size-10 shrink-0 place-items-center rounded-lg bg-muted"
					>
						<BookmarkIcon class="size-4 text-muted-foreground" />
					</div>
					<div class="min-w-0 flex-1">
						<p class="eyebrow">Journal</p>
						<p class="truncate text-sm font-semibold">{{ journal.name }}</p>
						<p class="truncate text-xs text-muted-foreground">
							{{ journalMeta }}
						</p>
					</div>
					<div class="flex items-center gap-2 sm:gap-3">
						<Button variant="outline" size="sm" @click="changeJournal">
							<LibraryIcon />
							Change journal
						</Button>
						<DropdownMenu>
							<DropdownMenuTrigger as-child>
								<Button
									variant="ghost"
									size="icon-sm"
									:disabled="deleting"
									:aria-label="`Journal actions for ${journal.name}`"
								>
									<MoreVerticalIcon />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" class="min-w-40">
								<DropdownMenuItem
									variant="destructive"
									@click="askDeleteJournal(journal)"
								>
									<Trash2Icon />
									Delete journal
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>

				<div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
					<!-- One card for the whole kind: the switch, what that kind
					     means, the unsaved bar and the forms it holds. -->
					<section
						class="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5"
					>
						<div class="flex flex-col gap-3" data-tour="config-kind">
							<h2 class="heading">Forms</h2>
							<SegmentedToggle
								:model-value="kind"
								:options="kindOptions"
								variant="filled"
								@update:model-value="selectKind"
							/>
							<p class="text-xs text-muted-foreground">{{ kindHint }}</p>
						</div>

						<!-- The daily reset time shifts which day a daily form belongs
						     to; quick forms always use the calendar day. -->
						<div
							v-if="kind === 'daily'"
							class="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
							data-tour="config-reset-time"
						>
							<div class="min-w-0">
								<Label
									for="daily-reset-time"
									class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
									>Daily reset time</Label
								>
								<p class="mt-1.5 text-xs text-muted-foreground">
									Daily forms move to the next day at this time. Set it
									after midnight to keep late-night entries on the
									previous day, or before midnight to start the next day
									early.
								</p>
							</div>
							<Input
								id="daily-reset-time"
								type="time"
								class="w-32 shrink-0"
								:model-value="store.dailyResetTime"
								@update:model-value="setDailyResetTime"
							/>
						</div>

						<!-- The forms are saved as one kind, so the save control
						     stands above the list it writes. -->
						<div
							v-if="hasUnsavedChanges"
							class="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-accent/50 px-3 py-2"
						>
							<p class="min-w-0 flex-1 text-xs text-accent-foreground">
								{{ unsavedText }}
							</p>
							<Button size="sm" :disabled="saving" @click="save">
								{{ saving ? "Saving…" : "Save" }}
							</Button>
						</div>

						<ul class="flex flex-col gap-1" data-tour="config-forms">
							<li v-for="form in forms" :key="form.id">
								<div
									class="flex items-center gap-1 rounded-lg p-1 transition-colors hover:bg-accent/40"
								>
									<button
										type="button"
										class="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
										@click="openForm(form)"
									>
										<div
											class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted"
										>
											<FormIcon
												:icon="form.icon"
												class="size-4 text-muted-foreground"
											/>
										</div>
										<div class="min-w-0 flex-1">
											<p class="truncate text-sm font-semibold">
												{{ formName(form) }}
											</p>
											<p class="text-xs text-muted-foreground">
												{{ formMeta(form) }}
											</p>
										</div>
										<span
											v-if="isDirty(form)"
											class="hidden shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-accent-foreground sm:inline"
										>
											{{ isSaved(form) ? "Unsaved changes" : "Not saved yet" }}
										</span>
										<ChevronRightIcon
											class="size-4 shrink-0 text-muted-foreground"
										/>
									</button>

									<DropdownMenu>
										<DropdownMenuTrigger as-child>
											<Button
												variant="ghost"
												size="icon-sm"
												:aria-label="`Form actions for ${formName(form)}`"
											>
												<MoreVerticalIcon />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end" class="min-w-40">
											<DropdownMenuItem
												variant="destructive"
												:disabled="forms.length <= 1"
												@click="deleteForm(form)"
											>
												<Trash2Icon />
												Delete form
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							</li>
						</ul>
					</section>

					<FormPresetPanel
						:kind="kind"
						data-tour="config-new"
						@create="create"
					/>
				</div>
			</template>
		</template>

		<AlertDialog :open="deleteOpen" @update:open="closeDelete">
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle
						>Delete "{{ deleteTarget?.name }}"?</AlertDialogTitle
					>
					<AlertDialogDescription>
						This will permanently delete the journal and all of its days.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction @click="confirmDelete">Delete</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	</PageTransition>
</template>
