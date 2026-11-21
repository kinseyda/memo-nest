<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { GripVerticalIcon, PlusIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FormConfigFieldRow from "@/components/config/FormConfigFieldRow.vue";
import SortableList from "@/components/config/SortableList.vue";
import { HIDDEN, VISIBLE, MotionLi, staggerTransition } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { FieldType } from "@shared/types";
import type { FieldGroup, FormFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "FormConfigGroup",
	components: {
		Button,
		FormConfigFieldRow,
		GripVerticalIcon,
		Input,
		Label,
		MotionLi,
		PlusIcon,
		SortableList,
		Trash2Icon,
	},
	props: {
		group: { type: Object as PropType<FieldGroup>, required: true },
		optionTexts: {
			type: Object as PropType<Record<string, string>>,
			required: true,
		},
		// The drag and keyboard reordering attributes for the group's own grip,
		// supplied by the group list it sits in.
		grip: { type: Object as PropType<Record<string, unknown>>, required: true },
	},
	emits: ["remove"],
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// A group added from the button below rises into place. Existing groups
		// keep their keys and so are left alone; the motion seam resolves this
		// to the instant swap while animations are disabled.
		entrance(): Transition | undefined {
			return staggerTransition(0);
		},
		groupLabel(): string {
			return this.group.name.trim();
		},
		removeLabel(): string {
			return this.groupLabel
				? `Remove group "${this.groupLabel}"`
				: "Remove group";
		},
		fieldCountLabel(): string {
			const count = this.group.fields.length;
			return `${count} ${count === 1 ? "field" : "fields"}`;
		},
	},
	methods: {
		fieldLabel(field: FormFieldConfiguration): string {
			return field.name;
		},
		addField() {
			this.group.fields.push({
				id: crypto.randomUUID(),
				name: "",
				label: "",
				summary: false,
				type: FieldType.Text,
			});
		},
		removeField(field: FormFieldConfiguration) {
			const index = this.group.fields.findIndex((f) => f.id === field.id);
			if (index !== -1) this.group.fields.splice(index, 1);
		},
	},
});
</script>

<template>
	<!-- overflow-clip trims the header to the card's rounded corners; clip
	     rather than hidden, which would turn the card into a scroll container
	     and stop the header sticking to the dialog body. -->
	<MotionLi
		:initial="hidden"
		:animate="visible"
		:transition="entrance"
		class="overflow-clip rounded-lg border border-border bg-muted/40"
	>
		<!-- The header sticks to the top of the scrolling dialog body, so a long
		     group keeps its name and actions in view while its fields scroll. -->
		<div
			class="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 border-b border-border/60 bg-muted py-1.5 pl-1.5 pr-2"
		>
			<button v-bind="grip" class="shrink-0">
				<GripVerticalIcon class="size-5" />
			</button>

			<!-- The group name and its field count stack vertically on smaller
			     screens so the count tucks under the name instead of wrapping to
			     the end of the row; the rest of the header stays on one row. -->
			<div
				class="min-w-24 flex-1 flex flex-col gap-0.5 md:flex-row md:items-center md:gap-2"
			>
				<div class="flex-1">
					<Label :for="`group-name-${group.id}`" class="sr-only">
						Group name
					</Label>
					<Input
						:id="`group-name-${group.id}`"
						v-model="group.name"
						type="text"
						placeholder="Group name"
						class="h-8 w-full border-transparent bg-transparent px-2 text-sm font-semibold hover:border-input"
					/>
				</div>

				<span class="px-2 text-xs text-muted-foreground md:px-0 md:shrink-0">
					{{ fieldCountLabel }}
				</span>
			</div>

			<Button
				variant="ghost"
				size="sm"
				class="shrink-0"
				:aria-label="`Add field to ${groupLabel || 'this group'}`"
				@click="addField"
			>
				<PlusIcon />
				<span class="hidden sm:inline">Field</span>
			</Button>

			<Button
				variant="ghost"
				size="icon-sm"
				class="shrink-0 text-muted-foreground hover:text-destructive"
				:aria-label="removeLabel"
				@click="$emit('remove')"
			>
				<Trash2Icon />
			</Button>
		</div>

		<div class="px-2 pb-2">
			<SortableList
				v-if="group.fields.length"
				:items="group.fields"
				noun="field"
				:label="fieldLabel"
				class="divide-y divide-border/60"
			>
				<template #default="{ item, grip: fieldGrip }">
					<FormConfigFieldRow
						:field="item"
						:option-texts="optionTexts"
						:grip="fieldGrip"
						@remove="removeField(item)"
					/>
				</template>
			</SortableList>

			<p v-else class="px-2 py-2 text-xs text-muted-foreground">
				No fields yet. Add a field to start this group.
			</p>
		</div>
	</MotionLi>
</template>
