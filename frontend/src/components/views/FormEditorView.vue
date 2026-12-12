<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import {
			ChevronLeft as ChevronLeftIcon,
		ChevronRight as ChevronRightIcon,
		CircleAlert as CircleAlertIcon,
	MoreVertical as MoreVerticalIcon,
	Trash2 as Trash2Icon,
} from "@lucide/vue";
import { getFormPreset } from "@/lib/formPresets";
import type { FormKind } from "@/lib/formConfig";
import { useFormConfigStore } from "@/stores/formConfig";
import type { FieldContext } from "@/stores/formConfig";
import FormIcon from "@/components/FormIcon.vue";
import FormConfigEditor from "@/components/config/FormConfigEditor.vue";
import FormConfigInspector from "@/components/config/FormConfigInspector.vue";
import FormDetailsCard from "@/components/config/FormDetailsCard.vue";
import FormEditorRail from "@/components/config/FormEditorRail.vue";
import FormPresetPanel from "@/components/config/FormPresetPanel.vue";
import ErrorState from "@/components/ErrorState.vue";
import LoadingState from "@/components/LoadingState.vue";
import PageTransition from "@/components/PageTransition.vue";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { FormConfiguration } from "@shared/types";

// The form editor. From xl it is a sticky rail, a scrolling outline and a
// sticky inspector; from lg the rail drops away and the outline shares the row
// with the inspector; below lg the same pieces are three stacked screens
// (outline, details, field) selected by the URL rather than by local state.
// The split starts at lg because the nav sidebar already claims 16rem of the
// viewport from md up.
export default defineComponent({
	name: "FormEditorView",
	components: {
		Button,
		ChevronLeftIcon,
		ChevronRightIcon,
		CircleAlertIcon,
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger,
		ErrorState,
		FormConfigEditor,
		FormConfigInspector,
		FormDetailsCard,
		FormEditorRail,
		FormIcon,
		FormPresetPanel,
		LoadingState,
		MoreVerticalIcon,
		PageTransition,
		Trash2Icon,
	},
	props: {
		journalId: { type: String, required: true },
		kind: { type: String, required: true },
		formId: { type: String, required: true },
	},
	data() {
		return { store: useFormConfigStore() };
	},
	computed: {
		formKind(): FormKind | null {
			return this.kind === "daily" || this.kind === "quick"
				? this.kind
				: null;
		},
		// The preset panel only renders for a new form, which always has a kind;
		// this keeps that guarantee visible to the template.
		presetKind(): FormKind {
			return this.formKind ?? "daily";
		},
		kindLabel(): string {
			return this.kind === "quick" ? "Quick" : "Daily";
		},
		journalName(): string {
			return this.store.journal?.name ?? "";
		},
		form(): FormConfiguration | null {
			return this.formKind
				? this.store.formById(this.formKind, this.formId)
				: null;
		},
		forms(): FormConfiguration[] {
			return this.formKind ? this.store.formsOf(this.formKind) : [];
		},
		savedIds(): string[] {
			return this.formKind
				? this.store.savedOf(this.formKind).map((form) => form.id)
				: [];
		},
		dirtyIds(): string[] {
			return this.formKind ? this.store.dirtyFormIds(this.formKind) : [];
		},
		dirty(): boolean {
			return this.formKind ? this.store.dirty(this.formKind) : false;
		},
		saving(): boolean {
			return this.store.saving === this.formKind;
		},
		// A draft with no saved counterpart is the "NOT SAVED YET" case: it
		// exists only until the next Save writes the whole kind.
		isNew(): boolean {
			return (
				this.formKind !== null &&
				this.form !== null &&
				!this.store.isSaved(this.formKind, this.formId)
			);
		},
		fieldId(): string | null {
			const field = this.$route.query.field;
			return typeof field === "string" && field !== "" ? field : null;
		},
		context(): FieldContext | null {
			if (!this.formKind || !this.fieldId) return null;
			return this.store.fieldContext(this.formKind, this.formId, this.fieldId);
		},
		detailsLayer(): boolean {
			return this.$route.query.details === "1";
		},
		// On a phone one layer shows at a time; the outline is the base screen.
		mobileLayer(): boolean {
			return this.fieldId !== null || this.detailsLayer;
		},
		loading(): boolean {
			return this.store.loadingConfig;
		},
		groupsCount(): number {
			return this.form?.groups.length ?? 0;
		},
	},
	watch: {
		journalId() {
			void this.boot();
		},
		formId() {
			this.syncRoute();
		},
		kind() {
			this.syncRoute();
		},
		context(value: FieldContext | null) {
			// A deleted field (or a hand-typed id) drops the query instead of
			// rendering an empty inspector.
			if (this.fieldId && !value) this.closeField();
		},
	},
	mounted() {
		void this.boot();
	},
	methods: {
		async boot() {
			await this.store.load(this.journalId);
			this.syncRoute();
		},
		// Every id in the URL is validated against the store; an invalid one
		// replaces to the nearest screen rather than rendering an empty editor.
		syncRoute() {
			if (this.loading || this.store.loadError) return;
			if (this.store.journal?.id !== this.journalId) return;
			if (!this.formKind || !this.form) {
				this.leaveEditor();
				return;
			}
			if (this.fieldId && !this.context) this.closeField();
		},
		leaveEditor() {
			if (this.$route.name !== "formEditor") return;
			void this.$router.replace({
				name: "formConfig",
				params: { journalId: this.journalId },
			});
		},
		backToForms() {
			void this.$router.push({
				name: "formConfig",
				params: { journalId: this.journalId },
			});
		},
		changeJournal() {
			void this.$router.push({ name: "config", query: { all: "1" } });
		},
		editorRoute(formId: string, kind?: FormKind) {
			return {
				name: "formEditor" as const,
				params: {
					journalId: this.journalId,
					kind: kind ?? this.presetKind,
					formId,
				},
			};
		},
		selectKind(value: string) {
			if (value !== "daily" && value !== "quick") return;
			if (value === this.kind) return;
			const next = this.store.formsOf(value)[0];
			if (!next) {
				this.backToForms();
				return;
			}
			void this.$router.push(this.editorRoute(next.id, value));
		},
		openForm(formId: string) {
			void this.$router.push(this.editorRoute(formId));
		},
		create(presetKey: string | null) {
			if (!this.formKind) return;
			const formId =
				presetKey === null
					? this.store.addBlankForm(this.formKind)
					: this.store.addPresetForm(this.formKind, presetKey);
			if (formId) this.openForm(formId);
		},
		deleteForm(formId: string) {
			if (!this.formKind) return;
			if (!this.store.deleteForm(this.formKind, formId)) return;
			if (formId === this.formId) this.backToForms();
		},
		// The field layer is pushed so the hardware back gesture closes it; the
		// close button replaces the entry, so back from the outline does not
		// immediately reopen the inspector.
		openField(fieldId: string) {
			void this.$router.push({
				name: "formEditor",
				params: {
					journalId: this.journalId,
					kind: this.presetKind,
					formId: this.formId,
				},
				query: { field: fieldId },
			});
		},
		closeField() {
			const query = { ...this.$route.query };
			delete query.field;
			void this.$router.replace({
				name: "formEditor",
				params: {
					journalId: this.journalId,
					kind: this.presetKind,
					formId: this.formId,
				},
				query,
			});
		},
		openDetails() {
			void this.$router.push({
				name: "formEditor",
				params: {
					journalId: this.journalId,
					kind: this.presetKind,
					formId: this.formId,
				},
				query: { details: "1" },
			});
		},
		closeDetails() {
			void this.$router.replace({
				name: "formEditor",
				params: {
					journalId: this.journalId,
					kind: this.presetKind,
					formId: this.formId,
				},
			});
		},
		removeField() {
			const context = this.context;
			if (!context) return;
			const fieldId = context.field.id;
			const index = context.group.fields.findIndex(
				(field) => field.id === fieldId,
			);
			if (index !== -1) context.group.fields.splice(index, 1);
			this.closeField();
		},
		applyPreset(presetKey: string | null) {
			if (!presetKey) return;
			const form = this.form;
			if (!form) return;
			const preset = getFormPreset(presetKey);
			if (!preset) return;
			const built = preset.build();
			form.name = built.name;
			form.icon = built.icon;
			form.groups.splice(0, form.groups.length, ...built.groups);
			toast.success(`Started from "${built.name}".`);
		},
		async save() {
			if (!this.formKind) return;
			const kind = this.formKind;
			const result = await this.store.save(kind);
			if (!result.ok) {
				toast.error(result.message);
				if (result.formId && result.formId !== this.formId) {
					void this.$router.replace(this.editorRoute(result.formId, kind));
				}
				return;
			}
			toast.success(`${this.kindLabel} form saved.`);
		},
	},
});
</script>

<template>
	<PageTransition class="page max-w-none -mx-3 pb-24 md:pb-0 lg:mx-0">
		<!-- The header sits on the same raised surface as the journal screen's
		     controls, so the form's identity and its Save control read as one
		     band above the outline rather than as loose text on the page. -->
		<header
			class="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-sm"
		>
			<div class="flex items-center gap-2">
				<Button variant="ghost" size="sm" @click="backToForms">
					<ChevronLeftIcon />
					Forms
				</Button>

				<template v-if="form">
					<div
						class="hidden size-8 shrink-0 place-items-center rounded-lg bg-muted lg:grid"
					>
						<FormIcon
							:icon="form.icon"
							class="size-4 text-muted-foreground"
						/>
					</div>

					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-semibold md:text-base">
							{{ form.name.trim() || "Untitled form" }}
						</p>
						<p class="truncate text-[11px] uppercase tracking-wide text-muted-foreground">
							{{ journalName }} · {{ kindLabel }} form
							<span v-if="isNew"> · not saved yet</span>
						</p>
					</div>

					<span
						v-if="dirty"
						class="hidden shrink-0 rounded-full bg-accent px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-accent-foreground md:inline"
					>
						Unsaved changes
					</span>

					<Button
						class="hidden md:inline-flex"
						:disabled="!dirty || saving"
						@click="save"
					>
						{{ saving ? "Saving…" : "Save" }}
					</Button>

					<!-- The text chip needs room the narrow header does not have, so
					     below md the unsaved state is carried by a mark beside the
					     form menu. -->
					<span
						v-if="dirty"
						class="grid shrink-0 place-items-center md:hidden"
						role="img"
						aria-label="Unsaved changes"
					>
						<CircleAlertIcon class="size-4 text-accent-foreground" />
					</span>

					<div class="lg:hidden">
						<DropdownMenu>
							<DropdownMenuTrigger as-child>
								<Button variant="ghost" size="icon-sm" aria-label="Form actions">
									<MoreVerticalIcon />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" class="min-w-44">
								<DropdownMenuItem @click="changeJournal">
									Change journal
								</DropdownMenuItem>
								<DropdownMenuSeparator />
								<DropdownMenuItem
									variant="destructive"
									:disabled="forms.length <= 1"
									@click="deleteForm(formId)"
								>
									<Trash2Icon />
									Delete form
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</template>
			</div>
		</header>

		<LoadingState v-if="loading && !form" text="Loading form…" />

		<ErrorState
			v-else-if="store.loadError"
			:error="store.loadError"
			action-label="Back to forms"
			@action="backToForms"
		/>

		<div
			v-else-if="form"
			class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[16rem_minmax(0,1fr)_20rem]"
		>
			<FormEditorRail
				class="hidden xl:flex xl:sticky xl:top-0"
				:journal-name="journalName"
				:kind="presetKind"
				:forms="forms"
				:active-form-id="formId"
				:dirty-ids="dirtyIds"
				:saved-ids="savedIds"
				@update:kind="selectKind"
				@open-form="openForm"
				@delete-form="deleteForm"
				@create="create"
				@change-journal="changeJournal"
			/>

			<section
				class="flex min-w-0 flex-col gap-4"
				:class="mobileLayer ? 'hidden lg:flex' : 'flex'"
			>
				<button
					type="button"
					class="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left lg:hidden"
					@click="openDetails"
				>
					<div class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
						<FormIcon
							:icon="form.icon"
							class="size-4 text-muted-foreground"
						/>
					</div>
					<div class="min-w-0 flex-1">
						<p class="text-sm font-semibold">Form details</p>
						<p class="text-xs text-muted-foreground">Name and icon</p>
					</div>
					<ChevronRightIcon class="size-4 text-muted-foreground" />
				</button>

				<FormDetailsCard :form="form" class="hidden lg:block" />

				<div class="flex flex-wrap items-baseline gap-2">
					<h2 class="heading flex-1">Groups</h2>
					<span
						class="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
					>
						{{ groupsCount }}
					</span>
				</div>

				<FormConfigEditor
					:form="form"
					:selected-field-id="fieldId"
					@select-field="openField"
				/>
			</section>

			<!-- The right column is the inspector, the preset panel for a form
			     that has no saved counterpart yet, or the empty selection hint. -->
			<aside class="hidden lg:sticky lg:top-0 lg:flex lg:flex-col lg:gap-4">
				<FormConfigInspector
					v-if="context"
					:context="context"
					variant="panel"
					@close="closeField"
					@remove="removeField"
				/>
				<FormPresetPanel
					v-else-if="isNew"
					:kind="presetKind"
					variant="editor"
					@create="applyPreset"
				/>
				<div
					v-else
					class="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground"
				>
					Select a field to edit.
				</div>
			</aside>

			<div v-if="context" class="flex flex-col gap-4 lg:hidden">
				<FormConfigInspector
					:context="context"
					variant="screen"
					@close="closeField"
					@remove="removeField"
				/>
				<Button variant="outline" class="h-10" @click="closeField">Done</Button>
			</div>

			<div v-else-if="detailsLayer" class="flex flex-col gap-4 lg:hidden">
				<FormDetailsCard :form="form" variant="screen" id-prefix="mobile" />
				<Button variant="outline" class="h-10" @click="closeDetails">
					Done
				</Button>
			</div>
		</div>

		<!-- The phone's Save bar is pinned above the nav dock, so it stays
		     reachable however short the form is; the page keeps matching bottom
		     padding so the last control can scroll clear of it. -->
		<div
			v-if="form"
			class="fixed inset-x-0 bottom-[4.75rem] z-20 border-t border-border bg-background/95 px-3 py-3 backdrop-blur md:hidden"
		>
			<Button class="h-10 w-full" :disabled="!dirty || saving" @click="save">
				{{ saving ? "Saving…" : "Save" }}
			</Button>
		</div>
	</PageTransition>
</template>
