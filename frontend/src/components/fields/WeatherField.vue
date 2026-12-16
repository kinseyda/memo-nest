<script lang="ts">
import { defineComponent } from "vue";
import { RefreshCw } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import fieldMixin from "./fieldMixin";
import { errorMessage } from "@/lib/errors";
import { fetchCurrentWeather, weatherConditionIcon } from "@/lib/weather";
import {
	WEATHER_SUB_FIELDS,
	formatWeatherValue,
	parseWeatherReading,
	serializeWeatherReading,
} from "@shared/weather";
import type { WeatherSubFieldDefinition } from "@shared/weather";
import type {
	WeatherFieldConfiguration,
	WeatherReading,
	WeatherSubFieldKey,
} from "@shared/types";

// A weather log in one of two modes. Manual mode renders the enabled
// sub-fields as editable inputs; API mode renders the same sub-fields as a
// read-only readout with a Refresh button that fills them from the current
// location. Read-only entry views show the stored values without a Refresh
// button.
export default defineComponent({
	name: "WeatherField",
	components: { Button, Input, Label, RefreshCw },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => WeatherFieldConfiguration,
			required: true,
		},
	},
	data() {
		return {
			loading: false,
			error: null as string | null,
		};
	},
	computed: {
		visibleSubFields(): WeatherSubFieldDefinition[] {
			return WEATHER_SUB_FIELDS.filter(
				(definition) => this.field.subFields[definition.key]?.enabled,
			);
		},
		reading(): WeatherReading {
			return parseWeatherReading(this.modelValue);
		},
		conditionsIcon() {
			return weatherConditionIcon(this.reading.conditions);
		},
	},
	methods: {
		inputId(key: WeatherSubFieldKey): string {
			return `${this.id ?? this.field.id}-${key}`;
		},
		unitLabel(definition: WeatherSubFieldDefinition): string {
			if (definition.kind !== "number") return "";
			const unit =
				this.field.subFields[definition.key]?.unit ?? definition.defaultUnit;
			return (
				definition.units.find((option) => option.value === unit)?.label ?? unit
			);
		},
		displayValue(key: WeatherSubFieldKey): string {
			const raw = this.reading[key];
			if (!raw) return "—";
			return formatWeatherValue(this.field, key, raw);
		},
		setValue(key: WeatherSubFieldKey, value: string | number | undefined) {
			const next: WeatherReading = {
				...this.reading,
				[key]: String(value ?? ""),
			};
			this.$emit("update:modelValue", serializeWeatherReading(next));
		},
		async refresh() {
			if (this.loading) return;
			this.loading = true;
			this.error = null;
			try {
				const reading = await fetchCurrentWeather(this.field);
				this.$emit("update:modelValue", serializeWeatherReading(reading));
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
	},
});
</script>

<template>
	<!-- Read-only entry views show the stored readings for whichever
	     sub-fields are enabled, in the same compact readout as API mode. -->
	<div v-if="readonly" class="w-full">
		<dl
			v-if="visibleSubFields.length"
			class="grid grid-cols-2 gap-x-4 gap-y-2"
		>
			<div v-for="definition in visibleSubFields" :key="definition.key">
				<dt
					class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
				>
					{{ definition.label }}
				</dt>
				<dd class="flex items-center gap-1.5 text-sm text-foreground">
					<component
						:is="conditionsIcon"
						v-if="definition.key === 'conditions' && conditionsIcon"
						class="size-4 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>
					<span>{{ displayValue(definition.key) }}</span>
				</dd>
			</div>
		</dl>
		<p v-else class="text-sm text-foreground">—</p>
	</div>

	<!-- API mode: read-only readout with the Refresh button that queries the
	     current location's weather. -->
	<div
		v-else-if="field.mode === 'api'"
		:id="id"
		role="group"
		:aria-label="field.label"
		class="flex w-full flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3"
	>
		<div class="flex items-center justify-between gap-2">
			<span
				class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
			>
				Current weather
			</span>
			<Button
				type="button"
				size="sm"
				variant="outline"
				class="shrink-0"
				:disabled="loading"
				@click="refresh"
			>
				<RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
				{{ loading ? "Refreshing…" : "Refresh" }}
			</Button>
		</div>
		<dl
			v-if="visibleSubFields.length"
			class="grid grid-cols-2 gap-x-4 gap-y-2"
		>
			<div v-for="definition in visibleSubFields" :key="definition.key">
				<dt
					class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
				>
					{{ definition.label }}
				</dt>
				<dd class="flex items-center gap-1.5 text-sm text-foreground">
					<component
						:is="conditionsIcon"
						v-if="definition.key === 'conditions' && conditionsIcon"
						class="size-4 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>
					<span>{{ displayValue(definition.key) }}</span>
				</dd>
			</div>
		</dl>
		<p v-else class="text-sm text-muted-foreground">
			No weather details are enabled for this field.
		</p>
		<p v-if="error" class="text-xs text-destructive">{{ error }}</p>
	</div>

	<!-- Manual mode: editable inputs for the enabled sub-fields. Conditions
	     spans the full row so its text keeps a readable width. -->
	<div
		v-else
		:id="id"
		role="group"
		:aria-label="field.label"
		class="grid w-full grid-cols-2 gap-3"
	>
		<template v-if="visibleSubFields.length">
			<div
				v-for="definition in visibleSubFields"
				:key="definition.key"
				class="flex min-w-0 flex-col gap-1"
				:class="definition.key === 'conditions' ? 'col-span-2' : ''"
			>
				<Label
					:for="inputId(definition.key)"
					class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>
					{{ definition.label }}
				</Label>
				<div class="relative">
					<Input
						:id="inputId(definition.key)"
						:model-value="reading[definition.key] ?? ''"
						:type="definition.kind === 'number' ? 'number' : 'text'"
						:inputmode="definition.kind === 'number' ? 'decimal' : undefined"
						:placeholder="definition.placeholder"
						:class="
							unitLabel(definition)
								? 'w-full pr-12 text-right'
								: 'w-full'
						"
						@update:model-value="(value) => setValue(definition.key, value)"
					/>
					<span
						v-if="unitLabel(definition)"
						class="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-muted-foreground"
					>
						{{ unitLabel(definition) }}
					</span>
				</div>
			</div>
		</template>
		<p v-else class="col-span-2 text-sm text-muted-foreground">
			No weather details are enabled for this field.
		</p>
	</div>
</template>
