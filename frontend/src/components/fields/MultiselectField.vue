<script lang="ts">
import { defineComponent } from "vue";
import { Check, ChevronsUpDown } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import {
	Combobox,
	ComboboxAnchor,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
	ComboboxTrigger,
} from "@/components/ui/combobox";
import fieldMixin from "./fieldMixin";
import type { MultiselectFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "MultiselectField",
	components: {
		Button,
		Combobox,
		ComboboxAnchor,
		ComboboxEmpty,
		ComboboxGroup,
		ComboboxInput,
		ComboboxItem,
		ComboboxList,
		ComboboxTrigger,
		Check,
		ChevronsUpDown,
	},
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => MultiselectFieldConfiguration,
			required: true,
		},
	},
	computed: {
		// The model binds as a list of selected options, but a stored value may
		// be a single option string; normalize both to a list.
		selected(): string[] {
			const value = this.modelValue;
			if (Array.isArray(value)) return value;
			return typeof value === "string" && value ? [value] : [];
		},
		triggerText(): string {
			return this.selected.length > 0
				? this.selected.join(", ")
				: "Select options…";
		},
	},
	methods: {
		onChange(value: unknown) {
			const next = Array.isArray(value) ? value : [];
			this.$emit(
				"update:modelValue",
				next.filter((item): item is string => typeof item === "string"),
			);
		},
		isSelected(option: string): boolean {
			return this.selected.includes(option);
		},
	},
});
</script>

<template>
	<p v-if="readonly" class="w-full text-left text-sm text-foreground">
		{{ selected.length > 0 ? selected.join(", ") : "—" }}
	</p>
	<Combobox
		v-else
		:model-value="selected"
		multiple
		@update:model-value="onChange"
	>
		<ComboboxAnchor as-child>
			<ComboboxTrigger as-child>
				<Button
					:id="id"
					type="button"
					variant="outline"
					class="w-full justify-between"
					aria-label="Select options"
				>
					<span class="min-w-0 flex-1 truncate text-right">{{ triggerText }}</span>
					<ChevronsUpDown class="size-4 shrink-0 opacity-50" />
				</Button>
			</ComboboxTrigger>
		</ComboboxAnchor>
		<ComboboxList class="w-52">
			<ComboboxInput placeholder="Search options…" />
			<ComboboxEmpty>No options found.</ComboboxEmpty>
			<ComboboxGroup>
				<ComboboxItem
					v-for="option in field.options"
					:key="option"
					:value="option"
				>
					<span
						class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
						:data-selected="isSelected(option)"
					>
						<Check class="size-3.5 text-current" />
					</span>
					{{ option }}
				</ComboboxItem>
			</ComboboxGroup>
		</ComboboxList>
	</Combobox>
</template>
