<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import {
	ChevronDown as ChevronDownIcon,
	MoreVertical as MoreVerticalIcon,
	Plus as PlusIcon,
	Trash2 as Trash2Icon,
} from "@lucide/vue";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import FormIcon from "@/components/FormIcon.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import { FORM_KIND_OPTIONS } from "@/lib/formConfig";
import type { FormKind } from "@/lib/formConfig";
import { FORM_PRESETS } from "@/lib/formPresets";
import type { FormPreset } from "@/lib/formPresets";
import type { FormConfiguration } from "@shared/types";

// The editor's left column: which journal and kind are open, the forms in that
// kind, and a way to add one. It stays in view while the outline scrolls.
export default defineComponent({
	name: "FormEditorRail",
	components: {
		Button,
		ChevronDownIcon,
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuLabel,
		DropdownMenuSeparator,
		DropdownMenuTrigger,
		FormIcon,
		MoreVerticalIcon,
		PlusIcon,
		SegmentedToggle,
		Trash2Icon,
	},
	props: {
		journalName: { type: String, required: true },
		kind: { type: String as PropType<FormKind>, required: true },
		forms: {
			type: Array as PropType<FormConfiguration[]>,
			required: true,
		},
		activeFormId: { type: String, required: true },
		dirtyIds: {
			type: Array as PropType<string[]>,
			default: () => [],
		},
		savedIds: {
			type: Array as PropType<string[]>,
			default: () => [],
		},
	},
	emits: {
		"update:kind": (_kind: FormKind) => true,
		"open-form": (_formId: string) => true,
		"delete-form": (_formId: string) => true,
		create: (_presetKey: string | null) => true,
		"change-journal": () => true,
	},
	data() {
		return { kindOptions: FORM_KIND_OPTIONS };
	},
	computed: {
		presets(): FormPreset[] {
			return FORM_PRESETS.filter((preset) => preset.kind === this.kind);
		},
	},
	methods: {
		selectKind(value: string) {
			if (value !== "daily" && value !== "quick") return;
			if (value !== this.kind) this.$emit("update:kind", value);
		},
		formName(form: FormConfiguration): string {
			return form.name.trim() || "Untitled form";
		},
		isDirty(form: FormConfiguration): boolean {
			return this.dirtyIds.includes(form.id);
		},
		statusLabel(form: FormConfiguration): string {
			return this.savedIds.includes(form.id)
				? "Unsaved changes"
				: "Not saved yet";
		},
	},
});
</script>

<template>
	<aside class="flex w-full flex-col gap-5">
		<div class="flex flex-col gap-1.5">
			<span class="eyebrow">Journal</span>
			<Button
				variant="outline"
				class="w-full justify-between"
				@click="$emit('change-journal')"
			>
				<span class="truncate">{{ journalName }}</span>
				<ChevronDownIcon class="size-4 shrink-0 opacity-60" />
			</Button>
		</div>

		<div class="flex flex-col gap-2">
			<span class="eyebrow">Forms</span>
			<SegmentedToggle
				:model-value="kind"
				:options="kindOptions"
				variant="filled"
				@update:model-value="selectKind"
			/>

			<ul class="flex flex-col gap-0.5">
				<li v-for="form in forms" :key="form.id">
					<div
						class="flex items-center gap-0.5 rounded-lg p-0.5 transition-colors"
						:class="
							form.id === activeFormId ? 'bg-accent' : 'hover:bg-accent/40'
						"
					>
						<button
							type="button"
							class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
							@click="$emit('open-form', form.id)"
						>
							<FormIcon
								:icon="form.icon"
								class="size-4 shrink-0"
								:class="
									form.id === activeFormId
										? 'text-accent-foreground'
										: 'text-muted-foreground'
								"
							/>
							<span
								class="min-w-0 flex-1 truncate text-sm"
								:class="form.id === activeFormId ? 'font-semibold' : ''"
							>
								{{ formName(form) }}
							</span>
							<span
								v-if="isDirty(form)"
								class="size-1.5 shrink-0 rounded-full bg-primary"
								:title="statusLabel(form)"
								:aria-label="statusLabel(form)"
							/>
						</button>

						<DropdownMenu>
							<DropdownMenuTrigger as-child>
								<Button
									variant="ghost"
									size="icon-xs"
									class="shrink-0"
									:aria-label="`Form actions for ${formName(form)}`"
									@click.stop
								>
									<MoreVerticalIcon />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" class="min-w-40">
								<DropdownMenuItem
									variant="destructive"
									:disabled="forms.length <= 1"
									@click="$emit('delete-form', form.id)"
								>
									<Trash2Icon />
									Delete form
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</li>
			</ul>

			<DropdownMenu>
				<DropdownMenuTrigger as-child>
					<Button variant="ghost" class="w-full justify-start">
						<PlusIcon />
						New form
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" class="max-h-80 min-w-56">
					<DropdownMenuItem @click="$emit('create', null)">
						Blank form
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuLabel>Start from preset</DropdownMenuLabel>
					<DropdownMenuItem
						v-for="preset in presets"
						:key="preset.key"
						:title="preset.description"
						@click="$emit('create', preset.key)"
					>
						<FormIcon
							:icon="preset.icon"
							class="size-4 shrink-0 text-muted-foreground"
						/>
						{{ preset.name }}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	</aside>
</template>
