<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { CircleQuestionMark, X as XIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import AnswersEditor from "@/components/config/AnswersEditor.vue";
import WeatherConfigEditor from "@/components/config/WeatherConfigEditor.vue";
import FormField from "@/components/fields/FormField.vue";
import type { FieldModelValue } from "@/components/fields/types";
import { FIELD_TYPE_OPTIONS, fieldTypeLabel } from "@/lib/formConfig";
import type { FieldContext } from "@/stores/formConfig";
import { DEFAULT_SCALE_MAX, hasAnswerSet } from "@shared/answerSet";
import { normalizeWeatherSubFields } from "@shared/weather";
import { FieldType } from "@shared/types";
import type {
	AnswerSetFieldConfiguration,
	FormFieldConfiguration,
	WeatherFieldConfiguration,
} from "@shared/types";

// Everything about one field, with a live, interactive field sample above its
// settings. The sample's answer stays local to this component. The desktop
// editor shows it in its own scrolling column; the mobile editor renders the
// same controls as a full screen with the group/form breadcrumb above them.
export default defineComponent({
	name: "FormConfigInspector",
	components: {
		AnswersEditor,
		WeatherConfigEditor,
		Button,
		Checkbox,
		CircleQuestionMark,
		FormField,
		Input,
		Label,
		Popover,
		PopoverContent,
		PopoverTrigger,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		XIcon,
	},
	props: {
		context: {
			type: Object as PropType<FieldContext>,
			required: true,
		},
		variant: {
			type: String as PropType<"panel" | "screen">,
			default: "panel",
		},
	},
	emits: ["close", "remove"],
	data() {
		return {
			typeOptions: FIELD_TYPE_OPTIONS,
			// Local only, so trying the control never marks the form dirty.
			sampleValue: "" as FieldModelValue,
		};
	},
	computed: {
		field(): FormFieldConfiguration {
			return this.context.field;
		},
		// The field as an answer-bearing one, or null for the free-form types.
		answerField(): AnswerSetFieldConfiguration | null {
			const field = this.context.field;
			return hasAnswerSet(field) ? field : null;
		},
		weatherField(): WeatherFieldConfiguration | null {
			return this.context.field.type === FieldType.Weather
				? this.context.field
				: null;
		},
		fieldLabel(): string {
			return this.field.name.trim() || "Untitled field";
		},
		groupLabel(): string {
			return this.context.group.name.trim() || "Untitled group";
		},
		formLabel(): string {
			return this.context.form.name.trim() || "Untitled form";
		},
		typeLabel(): string {
			return fieldTypeLabel(this.field.type);
		},
		// Identifies what the sample shows, so a different field or a type
		// change starts the sample answer empty again.
		sampleKey(): string {
			return `${this.field.id}:${this.field.type}`;
		},
		sampleId(): string {
			return `field-sample-${this.field.id}-${this.variant}`;
		},
		nameId(): string {
			return `field-name-${this.field.id}-${this.variant}`;
		},
		typeId(): string {
			return `field-type-${this.field.id}-${this.variant}`;
		},
	},
	watch: {
		// A different field or type starts the sample over from empty. A page
		// reload remounts the inspector, which starts from the same empty value.
		sampleKey() {
			this.sampleValue = "";
		},
	},
	methods: {
		setSampleValue(value: FieldModelValue) {
			this.sampleValue = value;
		},
		// The type is the field's discriminant, so a switch is an assignment.
		// The properties a chosen type needs are filled in first; properties the
		// new type does not carry are dropped by serialization.
		setFieldType(value: unknown) {
			if (typeof value !== "string") return;
			if (!Object.values(FieldType).includes(value as FieldType)) return;
			const field = this.context.field as unknown as Record<string, unknown>;
			if (field.type === value) return;
			if (value === FieldType.Multiselect || value === FieldType.PillBox) {
				if (!Array.isArray(field.options)) field.options = [];
			}
			if (value === FieldType.Medication) {
				if (!Array.isArray(field.medications)) field.medications = [];
			}
			if (value === FieldType.Mood && typeof field.max !== "number") {
				field.max = DEFAULT_SCALE_MAX;
			}
			if (value === FieldType.Weather) {
				if (field.mode !== "manual" && field.mode !== "api") {
					field.mode = "manual";
				}
				field.subFields = normalizeWeatherSubFields(field.subFields);
			}
			field.type = value;
		},
		setSummary(value: boolean | "indeterminate") {
			this.context.field.summary = value === true;
		},
		// AnswersEditor returns a fresh field, so the draft's slot is replaced
		// rather than mutated; the route still names the field by id.
		replaceField(next: FormFieldConfiguration) {
			const fields = this.context.group.fields;
			const index = fields.findIndex((field) => field.id === next.id);
			if (index !== -1) fields.splice(index, 1, next);
		},
	},
});
</script>

<template>
	<aside class="flex w-full flex-col gap-4">
		<p v-if="variant === 'screen'" class="eyebrow">
			{{ groupLabel }} · {{ formLabel }}
		</p>

		<header class="flex items-center gap-2">
			<h2 class="heading flex-1">Field</h2>
			<span
				class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
			>
				{{ typeLabel }}
			</span>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Close field editor"
				@click="$emit('close')"
			>
				<XIcon />
			</Button>
		</header>

		<p class="text-xs text-muted-foreground">
			Part of "{{ groupLabel }}" in "{{ formLabel }}".
		</p>

		<!-- The field sample renders the real entry control from the live draft
		     on its own dashed, tinted surface, so it reads as a sample and never
		     as another configuration input. -->
		<section
			class="flex flex-col gap-2.5 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-3"
			:aria-label="`Field sample: ${fieldLabel}`"
		>
			<div class="flex items-center gap-2">
				<span class="eyebrow text-primary">Field sample</span>
				<span
					class="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary"
				>
					Entry form
				</span>
			</div>
			<div class="rounded-lg border border-border bg-card p-4 shadow-sm">
				<div class="flex flex-col gap-1.5">
					<Label :for="sampleId" class="block">
						{{ fieldLabel }}
					</Label>
					<FormField
						:id="sampleId"
						:key="sampleKey"
						:field="field"
						:model-value="sampleValue"
						@update:model-value="setSampleValue"
					/>
				</div>
			</div>
		</section>

		<div class="flex flex-col gap-1.5">
			<Label
				:for="nameId"
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>Field name</Label
			>
			<Input
				:id="nameId"
				v-model="field.name"
				type="text"
				maxlength="1024"
				placeholder="Field name"
			/>
		</div>

		<div class="flex flex-col gap-1.5">
			<span
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>Day preview</span
			>
			<div class="flex items-center gap-2">
				<label class="flex flex-1 items-center gap-2 text-sm">
					<Checkbox
						:model-value="field.summary"
						@update:model-value="setSummary"
					/>
					Use as the day preview
				</label>
				<Popover>
					<PopoverTrigger as-child>
						<Button
							variant="ghost"
							size="icon-sm"
							class="shrink-0 text-muted-foreground"
							aria-label="About day preview"
						>
							<CircleQuestionMark />
						</Button>
					</PopoverTrigger>
					<PopoverContent
						side="bottom"
						align="end"
						:side-offset="6"
						class="w-80 max-w-[calc(100vw-2rem)] text-sm text-muted-foreground"
					>
						When checked, this field's value is used on the journal page
						as the day preview. The effect depends on the viewing mode: a
						mood field used as the day preview colours the day's square
						in grid/calendar mode. Only one field per form can be the day
						preview.
					</PopoverContent>
				</Popover>
			</div>
		</div>

		<div class="flex flex-col gap-1.5">
			<Label
				:for="typeId"
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>Field type</Label
			>
			<Select
				v-if="variant === 'panel'"
				:model-value="field.type"
				@update:model-value="setFieldType"
			>
				<SelectTrigger :id="typeId" class="w-full">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem
						v-for="option in typeOptions"
						:key="option.value"
						:value="option.value"
					>
						{{ option.label }}
					</SelectItem>
				</SelectContent>
			</Select>
			<!-- A select is hard to hit on a phone, so the mobile screen lays the
			     field types out as two-column buttons. -->
			<div v-else class="grid grid-cols-2 gap-2">
				<button
					v-for="option in typeOptions"
					:key="option.value"
					type="button"
					class="rounded-lg border px-2.5 py-2 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
					:class="
						field.type === option.value
							? 'border-primary bg-accent font-semibold text-accent-foreground'
							: 'border-border bg-card text-muted-foreground hover:bg-accent/50'
					"
					:aria-pressed="field.type === option.value"
					@click="setFieldType(option.value)"
				>
					{{ option.label }}
				</button>
			</div>
		</div>

		<AnswersEditor
			v-if="answerField"
			:field="answerField"
			:id-suffix="variant"
			@update:field="replaceField"
		/>
		<WeatherConfigEditor
			v-else-if="weatherField"
			:field="weatherField"
			:id-suffix="variant"
			@update:field="replaceField"
		/>
		<p v-else class="text-xs text-muted-foreground">
			This field accepts text or numbers. It has no preset answers.
		</p>

		<Button
			variant="ghost"
			class="justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
			:class="variant === 'screen' ? 'mt-auto' : ''"
			@click="$emit('remove')"
		>
			<XIcon />
			Remove field
		</Button>
	</aside>
</template>
