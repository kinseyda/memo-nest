<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import {
	ChevronDown as ChevronDownIcon,
	ChevronRight as ChevronRightIcon,
	GripVertical as GripVerticalIcon,
	Plus as PlusIcon,
	X as XIcon,
} from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FormConfigFieldRow from "@/components/config/FormConfigFieldRow.vue";
import SortableList from "@/components/config/SortableList.vue";
import { HIDDEN, VISIBLE, MotionLi, staggerTransition } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { FieldType } from "@shared/types";
import type { FieldGroup, FormFieldConfiguration } from "@shared/types";
import { randomUUID } from "@shared/uuid";

// A group is a heading with its fields beneath it. The header stays in view
// while the group scrolls, and collapses to a single row so a long form stays
// readable.
export default defineComponent({
	name: "FormConfigGroup",
	components: {
		Button,
		ChevronDownIcon,
		ChevronRightIcon,
		FormConfigFieldRow,
		GripVerticalIcon,
		Input,
		Label,
		MotionLi,
		PlusIcon,
		SortableList,
		XIcon,
	},
	props: {
		group: { type: Object as PropType<FieldGroup>, required: true },
		selectedFieldId: {
			type: String as PropType<string | null>,
			default: null,
		},
		// The drag and keyboard reordering attributes for the group's own grip,
		// supplied by the group list it sits in.
		grip: { type: Object as PropType<Record<string, unknown>>, required: true },
	},
	emits: ["remove", "select-field"],
	data() {
		return { collapsed: false };
	},
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// A group added from the button below rises into place; existing groups
		// keep their keys and are left alone.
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
		fieldCount(): number {
			return this.group.fields.length;
		},
	},
	methods: {
		fieldLabel(field: FormFieldConfiguration): string {
			return field.name;
		},
		addField() {
			const field: FormFieldConfiguration = {
				id: randomUUID(),
				name: "",
				label: "",
				summary: false,
				type: FieldType.Text,
			};
			this.group.fields.push(field);
			// A field added while collapsed would be invisible; open the group so
			// the new row can be selected.
			this.collapsed = false;
		},
		isSelected(field: FormFieldConfiguration): boolean {
			return field.id === this.selectedFieldId;
		},
	},
});
</script>

<template>
	<!-- overflow-clip trims the header to the card's rounded corners; clip
	     rather than hidden, which would turn the card into a scroll container
	     and stop the header sticking to the page's scroll area. -->
	<MotionLi
		:initial="hidden"
		:animate="visible"
		:transition="entrance"
		class="overflow-clip rounded-xl border border-border bg-card"
	>
		<!-- The header sticks to the top of the scrolling page, so a long group
		     keeps its name and actions in view while its fields scroll. -->
		<div
			class="sticky top-0 z-10 flex flex-wrap items-center gap-1 border-b border-border/70 bg-muted/80 py-1.5 pl-1 pr-2 backdrop-blur"
		>
			<button v-bind="grip" class="shrink-0" type="button">
				<GripVerticalIcon class="size-5" />
			</button>

			<!-- The collapse toggle sits beside the group name so the whole row
			     reads as one heading. -->
			<Button
				variant="ghost"
				size="icon-sm"
				class="shrink-0"
				:aria-label="collapsed ? 'Expand group' : 'Collapse group'"
				:aria-expanded="!collapsed"
				@click="collapsed = !collapsed"
			>
				<ChevronRightIcon v-if="collapsed" />
				<ChevronDownIcon v-else />
			</Button>

			<div class="min-w-24 flex-1">
				<Label :for="`group-name-${group.id}`" class="sr-only"
					>Group name</Label
				>
				<Input
					:id="`group-name-${group.id}`"
					v-model="group.name"
					type="text"
					placeholder="Group name"
					maxlength="1024"
					class="h-8 w-full border-transparent bg-transparent px-2 text-sm font-semibold hover:border-input"
				/>
			</div>

			<span
				class="shrink-0 rounded-full bg-background px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
			>
				{{ fieldCount }} {{ fieldCount === 1 ? "field" : "fields" }}
			</span>

			<Button
				variant="ghost"
				size="icon-sm"
				class="shrink-0"
				:aria-label="`Add field to ${groupLabel || 'this group'}`"
				@click="addField"
			>
				<PlusIcon />
			</Button>

			<Button
				variant="ghost"
				size="icon-sm"
				class="shrink-0 text-muted-foreground hover:text-destructive"
				:aria-label="removeLabel"
				@click="$emit('remove')"
			>
				<XIcon />
			</Button>
		</div>

		<div v-if="!collapsed" class="px-1.5 py-1.5">
			<SortableList
				v-if="group.fields.length"
				:items="group.fields"
				noun="field"
				:label="fieldLabel"
				class="flex flex-col"
			>
				<template #default="{ item, grip: fieldGrip }">
					<FormConfigFieldRow
						:field="item"
						:selected="isSelected(item)"
						:grip="fieldGrip"
						@select="$emit('select-field', item.id)"
					/>
				</template>
			</SortableList>

			<button
				v-else
				type="button"
				class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-muted/60 hover:text-foreground"
				@click="addField"
			>
				<PlusIcon class="size-4" />
				Add the first field
			</button>
		</div>
	</MotionLi>
</template>
