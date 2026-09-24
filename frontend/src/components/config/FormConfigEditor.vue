<script lang="ts">
import { defineComponent } from "vue";
import { PlusIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import Panel from "@/components/Panel.vue";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { moodScale } from "@/lib/formConfig";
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
		title: { type: String, required: true },
		description: { type: String, required: true },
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
		saving: { type: Boolean, default: false },
	},
	emits: ["save"],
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
			],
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
	<div class="panel">
		<div class="row-between">
			<div>
				<h2 class="heading text-lg">{{ title }}</h2>
				<p class="muted mt-1">{{ description }}</p>
			</div>
			<Button type="button" :disabled="saving" @click="$emit('save')">
				{{ saving ? "Saving…" : "Save" }}
			</Button>
		</div>

		<ul v-if="form.groups.length" class="flex flex-col gap-3">
			<Panel
				v-for="group in form.groups"
				:key="group.id"
				as="li"
				variant="group"
			>
				<div class="flex items-center gap-3">
					<p class="eyebrow shrink-0">Group</p>
					<Input
						v-model="group.name"
						type="text"
						placeholder="Group name"
						class="min-w-0 flex-1"
					/>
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
						<Input
							v-model="field.name"
							type="text"
							placeholder="Field name"
							class="min-w-0 flex-1"
						/>
						<Select
							:model-value="field.type"
							@update:model-value="setFieldType(field, $event)"
						>
							<SelectTrigger class="w-full sm:w-40" aria-label="Field type">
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
						<label
							class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"
						>
							<Checkbox
								:model-value="field.summary"
								@update:model-value="setSummary(field, $event)"
							/>
							Summary
						</label>
						<Input
							v-if="field.type === FieldType.Multiselect"
							v-model="optionTexts[field.id]"
							type="text"
							placeholder="Options, comma-separated"
							class="min-w-0 flex-1"
						/>
						<input
							v-if="field.type === FieldType.Mood"
							:value="moodScale(field)"
							@input="setMoodScale(field, $event)"
							type="number"
							min="2"
							placeholder="Rating out of"
							:aria-label="`Mood rating scale for ${field.name || 'this field'}`"
							class="input min-w-0 flex-1"
						/>
						<Button
							variant="ghost"
							size="sm"
							class="shrink-0"
							aria-label="Remove field"
							@click="removeField(group, field)"
						>
							<Trash2Icon />
						</Button>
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
