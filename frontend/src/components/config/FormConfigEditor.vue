<script lang="ts">
import { defineComponent } from "vue";
import { PlusIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Panel from "@/components/Panel.vue";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { hasOptions, moodScale } from "@/lib/formConfig";
import { FieldType } from "@shared/types";
import type {
	FieldGroup,
	FormConfiguration,
	FormFieldConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "FormConfigEditor",
	components: {
		Button,
		Checkbox,
		Input,
		Label,
		Panel,
		PlusIcon,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Trash2Icon,
	},
	props: {
		// The config lives in a single object edited in place (including a
		// type switch on fields); options drafts are kept in optionTexts,
		// keyed by field id, and only folded into options on save.
		form: {
			type: Object as () => FormConfiguration,
			required: true,
		},
		optionTexts: {
			type: Object as () => Record<string, string>,
			required: true,
		},
	},
	data() {
		return {
			FieldType,
			moodScale,
			fieldTypeOptions: [
				{ value: FieldType.Text, label: "Text" },
				{ value: FieldType.Number, label: "Number" },
				{ value: FieldType.Boolean, label: "Boolean" },
				{ value: FieldType.Multiselect, label: "Multiselect" },
				{ value: FieldType.Mood, label: "Mood" },
				{ value: FieldType.PillBox, label: "Pill box" },
				{ value: FieldType.Markdown, label: "Markdown" },
			],
			hasOptions,
		};
	},
	methods: {
		addGroup() {
			this.form.groups.push({ id: crypto.randomUUID(), name: "", fields: [] });
		},
		removeGroup(group: FieldGroup) {
			const index = this.form.groups.findIndex((g) => g.id === group.id);
			if (index !== -1) this.form.groups.splice(index, 1);
		},
		addField(group: FieldGroup) {
			group.fields.push({
				id: crypto.randomUUID(),
				name: "",
				label: "",
				summary: false,
				type: FieldType.Text,
			});
		},
		removeField(group: FieldGroup, field: FormFieldConfiguration) {
			const index = group.fields.findIndex((f) => f.id === field.id);
			if (index !== -1) group.fields.splice(index, 1);
		},
		setFieldType(field: FormFieldConfiguration, value: unknown) {
			// The discriminant arrives from reka-ui as a loose union; coerce it
			// so switching types stays valid for subsequent serialization.
			if (typeof value !== "string") return;
			if (!Object.values(FieldType).includes(value as FieldType)) return;
			field.type = value as FormFieldConfiguration["type"];
		},
		setSummary(
			field: FormFieldConfiguration,
			value: boolean | "indeterminate",
		) {
			field.summary = value === true;
		},
		setMoodScale(field: FormFieldConfiguration, event: Event) {
			const parsed = Number((event.target as HTMLInputElement).value);
			if (!Number.isFinite(parsed)) return;
			// The discriminant switches fields in place, so the mood scale is
			// written through a permissive cast; serialization normalizes it.
			(field as { max?: number }).max = parsed;
		},
	},
});
</script>

<template>
	<div class="flex flex-col gap-4">
		<ul v-if="form.groups.length" class="flex flex-col gap-3">
			<Panel
				v-for="group in form.groups"
				:key="group.id"
				as="li"
				variant="group"
			>
				<div class="flex items-center gap-3">
					<p class="eyebrow shrink-0">Group</p>
					<div class="min-w-0 flex-1">
						<Label :for="`group-name-${group.id}`" class="mb-2 block">
							Name
						</Label>
						<Input
							:id="`group-name-${group.id}`"
							v-model="group.name"
							type="text"
							placeholder="Group name"
							class="w-full"
						/>
					</div>
					<Button
						variant="ghost"
						size="sm"
						class="shrink-0"
						aria-label="Remove group"
						@click="removeGroup(group)"
					>
						<Trash2Icon />
					</Button>
				</div>

				<ul v-if="group.fields.length" class="flex flex-col gap-2">
					<Panel
						v-for="field in group.fields"
						:key="field.id"
						as="li"
						variant="field"
					>
						<Button
							variant="ghost"
							size="sm"
							class="absolute right-2 top-2"
							aria-label="Remove field"
							@click="removeField(group, field)"
						>
							<Trash2Icon />
						</Button>
						<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
							<div class="min-w-0 flex-1 basis-48">
								<Label :for="`field-name-${field.id}`" class="mb-2 block">
									Name
								</Label>
								<Input
									:id="`field-name-${field.id}`"
									v-model="field.name"
									type="text"
									placeholder="Field name"
									class="w-full"
								/>
							</div>
							<div class="shrink-0">
								<Label :for="`field-type-${field.id}`" class="mb-2 block">
									Type
								</Label>
								<Select
									:model-value="field.type"
									@update:model-value="setFieldType(field, $event)"
								>
									<SelectTrigger :id="`field-type-${field.id}`" class="w-40">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem
											v-for="option in fieldTypeOptions"
											:key="option.value"
											:value="option.value"
										>
											{{ option.label }}
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<label
								class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"
							>
								<Checkbox
									:model-value="field.summary"
									@update:model-value="setSummary(field, $event)"
								/>
								Summary
							</label>
						</div>
						<div v-if="hasOptions(field)">
							<Label :for="`field-options-${field.id}`" class="mb-2 block">
								Options
							</Label>
							<Input
								:id="`field-options-${field.id}`"
								v-model="optionTexts[field.id]"
								type="text"
								placeholder="Options, comma-separated"
								class="w-full"
							/>
						</div>
						<div v-if="field.type === FieldType.Mood">
							<Label :for="`field-scale-${field.id}`" class="mb-2 block">
								Scale
							</Label>
							<input
								:id="`field-scale-${field.id}`"
								:value="moodScale(field)"
								@input="setMoodScale(field, $event)"
								type="number"
								min="2"
								placeholder="Rating out of"
								:aria-label="`Mood rating scale for ${field.name || 'this field'}`"
								class="input w-full"
							/>
						</div>
					</Panel>
				</ul>

				<Button
					variant="outline"
					size="sm"
					class="self-start"
					@click="addField(group)"
				>
					<PlusIcon />
					Add field
				</Button>
			</Panel>
		</ul>

		<Button variant="outline" class="self-start" @click="addGroup">
			<PlusIcon />
			Add group
		</Button>
	</div>
</template>
