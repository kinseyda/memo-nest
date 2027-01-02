<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { ChevronRight as ChevronRightIcon, GripVertical as GripVerticalIcon } from "@lucide/vue";
import { HIDDEN, VISIBLE, MotionLi, staggerTransition } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { fieldTypeLabel } from "@/lib/formConfig";
import type { FormFieldConfiguration } from "@shared/types";

// One line in a group: the reorder grip, the field's name, its type, its
// day preview badge and the chevron into the inspector. The row selects the
// field; every input lives in the inspector so the outline stays scannable.
export default defineComponent({
	name: "FormConfigFieldRow",
	components: { ChevronRightIcon, GripVerticalIcon, MotionLi },
	props: {
		field: {
			type: Object as PropType<FormFieldConfiguration>,
			required: true,
		},
		selected: { type: Boolean, default: false },
		// The drag and keyboard reordering attributes for this row's grip,
		// supplied by the list it sits in.
		grip: {
			type: Object as PropType<Record<string, unknown>>,
			default: null,
		},
	},
	emits: ["select"],
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// A field added from its group's header rises into place; rows already
		// in the list keep their keys and are left alone.
		entrance(): Transition | undefined {
			return staggerTransition(0);
		},
		fieldLabel(): string {
			return this.field.name.trim();
		},
		typeLabel(): string {
			return fieldTypeLabel(this.field.type);
		},
	},
});
</script>

<template>
	<MotionLi
		:initial="hidden"
		:animate="visible"
		:transition="entrance"
		class="flex items-center gap-1 rounded-md pr-1 transition-colors"
		:class="selected ? 'bg-accent/70' : 'hover:bg-muted/60'"
	>
		<button
			v-if="grip"
			v-bind="grip"
			class="shrink-0"
			@click.stop
		>
			<GripVerticalIcon class="size-5" />
		</button>

		<button
			type="button"
			class="flex min-w-0 flex-1 items-center gap-2 rounded-md py-2 pl-1 pr-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
			:aria-current="selected ? 'true' : undefined"
			@click="$emit('select')"
		>
			<span
				class="min-w-0 flex-1 truncate text-sm"
				:class="[
					selected ? 'font-semibold' : '',
					fieldLabel ? '' : 'text-muted-foreground',
				]"
			>
				{{ fieldLabel || "Untitled field" }}
			</span>
			<span
				class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
			>
				{{ typeLabel }}
			</span>
			<span
				v-if="field.summary"
				class="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-accent-foreground"
			>
				Day preview
			</span>
			<ChevronRightIcon
				class="size-4 shrink-0"
				:class="selected ? 'text-primary' : 'text-muted-foreground'"
			/>
		</button>
	</MotionLi>
</template>
