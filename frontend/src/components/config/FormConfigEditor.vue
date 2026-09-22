<script lang="ts">
import { defineComponent } from "vue";
import { PlusIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { moodScale } from "@/lib/formConfig";
import { FieldType } from "../../../../shared/types";
import type {
	FieldGroup,
	FormConfiguration,
	FormFieldConfiguration,
} from "../../../../shared/types";

export default defineComponent({
	name: "FormConfigEditor",
	components: { Button, Input, PlusIcon, Trash2Icon },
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
			<li
				v-for="group in form.groups"
				:key="group.id"
				class="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4"
			>
				<div class="flex items-center gap-3">
					<p class="eyebrow shrink-0">
						Group
					</p>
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
					<li
						v-for="field in group.fields"
						:key="field.id"
						class="flex flex-col gap-2 rounded-lg border border-border bg-muted/25 p-3 sm:flex-row sm:items-center"
					>
						<Input
							v-model="field.name"
							type="text"
							placeholder="Field name"
							class="min-w-0 flex-1"
						/>
						<select
							v-model="field.type"
							class="input w-full sm:w-40"
						>
							<option
								v-for="option in fieldTypeOptions"
								:key="option.value"
								:value="option.value"
							>
								{{ option.label }}
							</option>
						</select>
						<label
							class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"
						>
							<input
								v-model="field.summary"
								type="checkbox"
								class="h-4 w-4 rounded border-input bg-background text-primary focus:ring-2 focus:ring-primary"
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
					</li>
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
			</li>
		</ul>

		<Button
			variant="outline"
			class="self-start"
			@click="addGroup"
		>
			<PlusIcon />
			Add group
		</Button>
	</div>
</template>