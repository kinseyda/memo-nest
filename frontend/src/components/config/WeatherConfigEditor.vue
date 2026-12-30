<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import {
	setWeatherMode,
	setWeatherSubFieldEnabled,
	setWeatherSubFieldUnit,
} from "@/lib/formConfig";
import { WEATHER_SUB_FIELDS } from "@shared/weather";
import type { WeatherSubFieldDefinition } from "@shared/weather";
import type {
	WeatherFieldConfiguration,
	WeatherSubFieldKey,
} from "@shared/types";

// The weather field's configuration block: where the reading comes from
// (manual entry or the weather API), which sub-fields show and the unit each
// one is displayed in.
export default defineComponent({
	name: "WeatherConfigEditor",
	components: {
		Checkbox,
		Label,
		SegmentedToggle,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
	},
	props: {
		field: {
			type: Object as PropType<WeatherFieldConfiguration>,
			required: true,
		},
		// The desktop panel and the mobile screen can both hold a copy of this
		// editor, so input ids are scoped to keep the copies distinct.
		idSuffix: { type: String, default: "panel" },
	},
	emits: {
		"update:field": (_field: WeatherFieldConfiguration) => true,
	},
	data() {
		return {
			modeOptions: [
				{ value: "manual", label: "Manual" },
				{ value: "api", label: "API" },
			],
			definitions: WEATHER_SUB_FIELDS,
		};
	},
	computed: {
		modeHelp(): string {
			return this.field.mode === "api"
				? "Gets the current weather for your location. Use Refresh to update it."
				: "Shows editable sub-fields at entry time; any can be left blank.";
		},
	},
	methods: {
		setMode(mode: string) {
			if (mode !== "manual" && mode !== "api") return;
			this.$emit("update:field", setWeatherMode(this.field, mode));
		},
		setEnabled(
			key: WeatherSubFieldKey,
			value: boolean | "indeterminate",
		) {
			this.$emit(
				"update:field",
				setWeatherSubFieldEnabled(this.field, key, value === true),
			);
		},
		setUnit(key: WeatherSubFieldKey, value: unknown) {
			if (typeof value !== "string") return;
			this.$emit("update:field", setWeatherSubFieldUnit(this.field, key, value));
		},
		checkboxId(key: WeatherSubFieldKey): string {
			return `weather-${key}-${this.field.id}-${this.idSuffix}`;
		},
		subFieldEnabled(definition: WeatherSubFieldDefinition): boolean {
			return this.field.subFields[definition.key]?.enabled === true;
		},
		subFieldUnit(definition: WeatherSubFieldDefinition): string {
			return (
				this.field.subFields[definition.key]?.unit ?? definition.defaultUnit
			);
		},
	},
});
</script>

<template>
	<div
		class="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/60 p-3"
	>
		<div class="flex items-center gap-2">
			<span class="eyebrow">Weather</span>
		</div>

		<div class="flex flex-col gap-1.5">
			<span
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
			>
				Source
			</span>
			<SegmentedToggle
				:model-value="field.mode"
				:options="modeOptions"
				@update:model-value="setMode"
			/>
			<p class="text-xs text-muted-foreground">{{ modeHelp }}</p>
		</div>

		<div class="flex flex-col gap-2">
			<span
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
			>
				Sub-fields and units
			</span>
			<div
				v-for="definition in definitions"
				:key="definition.key"
				class="flex items-center gap-2 rounded-lg border border-border bg-background p-2"
			>
				<Checkbox
					:id="checkboxId(definition.key)"
					:model-value="subFieldEnabled(definition)"
					@update:model-value="(value) => setEnabled(definition.key, value)"
				/>
				<Label
					:for="checkboxId(definition.key)"
					class="min-w-0 flex-1 truncate text-sm font-normal"
				>
					{{ definition.label }}
				</Label>
				<Select
					v-if="definition.units.length > 1"
					:model-value="subFieldUnit(definition)"
					@update:model-value="(value) => setUnit(definition.key, value)"
				>
					<SelectTrigger
						class="h-8 w-24 shrink-0"
						:aria-label="`${definition.label} unit`"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem
							v-for="unit in definition.units"
							:key="unit.value"
							:value="unit.value"
						>
							{{ unit.label }}
						</SelectItem>
					</SelectContent>
				</Select>
				<span
					v-else-if="definition.units.length === 1"
					class="w-24 shrink-0 text-right text-xs text-muted-foreground"
				>
					{{ definition.units[0].label }}
				</span>
				<span
					v-else
					class="w-24 shrink-0 text-right text-xs text-muted-foreground"
				>
					Text
				</span>
			</div>
		</div>
	</div>
</template>
