<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import Sortable from "sortablejs";
import { moveItem, reorderStatus } from "@/lib/sortable";

// Shared presentation for a drag handle. sortablejs is pointed at the class
// rather than at an element, because the handle sits inside each slotted item.
const GRIP_CLASS =
	"drag-grip flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing";

// The attributes a caller spreads onto its handle button: the class sortablejs
// matches on, the label naming the item being moved, and the keyboard moves
// that are the accessible path to reordering.
interface GripAttributes {
	type: "button";
	class: string;
	"aria-label": string;
	onKeydown: (event: KeyboardEvent) => void;
}

export default defineComponent({
	name: "SortableList",
	inheritAttrs: false,
	props: {
		// The form's own array (its groups, or one group's fields). The list
		// moves items in place, like the rest of the configurator.
		items: {
			// The list renders whatever its caller passes, and an Options API
			// component cannot carry a slot's generic through to the template, so
			// each caller's slot re-narrows the item to its own type.
			type: Array as PropType<any[]>,
			required: true,
		},
		// The element the list renders as; each slot must render an <li>.
		tag: { type: String, default: "ul" },
		// Singular noun for the items, used in labels and announcements.
		noun: { type: String, required: true },
		// The item's display name; an unnamed item is announced as untitled.
		label: {
			type: Function as PropType<(item: any) => string>,
			required: true,
		},
		disabled: { type: Boolean, default: false },
	},
	emits: ["move"],
	data() {
		return {
			announcement: "",
			sortable: null as Sortable | null,
		};
	},
	watch: {
		disabled(value: boolean) {
			this.sortable?.option("disabled", value);
		},
	},
	mounted() {
		this.sortable = Sortable.create(this.$refs.list as HTMLElement, {
			// Only the grip starts a drag; the rest of a row is inputs.
			handle: ".drag-grip",
			animation: 150,
			// sortablejs applies state classes with classList.add, which rejects a
			// string holding several utilities, so each state is one class defined
			// in style.css.
			ghostClass: "drag-ghost",
			chosenClass: "drag-chosen",
			fallbackClass: "drag-fallback",
			// Native HTML5 drag events never fire on touch, so the fallback drag is
			// forced everywhere. Its clone goes on the body to escape the
			// scrolling container and its clipping.
			forceFallback: true,
			fallbackOnBody: true,
			// Slack before a touch becomes a drag, so a plain tap still lands.
			fallbackTolerance: 4,
			disabled: this.disabled,
			onEnd: (event) => {
				const { oldIndex, newIndex } = event;
				if (oldIndex === undefined || newIndex === undefined) return;
				this.commit(oldIndex, newIndex);
			},
		});
	},
	beforeUnmount() {
		this.sortable?.destroy();
		this.sortable = null;
	},
	methods: {
		commit(from: number, to: number) {
			if (!moveItem(this.items, from, to)) return;
			this.announcement = reorderStatus(
				this.noun,
				this.label(this.items[to]),
				to,
				this.items.length,
			);
			this.$emit("move", { from, to });
		},
		gripFor(index: number, item: unknown): GripAttributes {
			const name = this.label(item).trim();
			return {
				type: "button",
				class: GRIP_CLASS,
				"aria-label": name
					? `Reorder ${this.noun} "${name}"`
					: `Reorder untitled ${this.noun}`,
				onKeydown: (event: KeyboardEvent) => this.onGripKeydown(event, index),
			};
		},
		onGripKeydown(event: KeyboardEvent, index: number) {
			const last = this.items.length - 1;
			let target: number;
			switch (event.key) {
				case "ArrowUp":
					target = index - 1;
					break;
				case "ArrowDown":
					target = index + 1;
					break;
				case "Home":
					target = 0;
					break;
				case "End":
					target = last;
					break;
				default:
					return;
			}
			// Moving the row is what these keys do here, so the page must not
			// scroll instead.
			event.preventDefault();
			this.commit(index, Math.min(last, Math.max(0, target)));
		},
	},
});
</script>

<template>
	<div>
		<component :is="tag" ref="list" v-bind="$attrs">
			<template v-for="(item, index) in items" :key="item.id">
				<slot :item="item" :index="index" :grip="gripFor(index, item)" />
			</template>
		</component>
		<p role="status" aria-live="polite" class="sr-only">{{ announcement }}</p>
	</div>
</template>
