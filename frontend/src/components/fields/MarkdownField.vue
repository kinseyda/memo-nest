<script lang="ts">
import { defineComponent } from "vue";
import { Textarea } from "@/components/ui/textarea";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import fieldMixin from "./fieldMixin";
import { renderMarkdown } from "@/lib/markdown";
import type { MarkdownFieldConfiguration } from "@shared/types";

type MarkdownMode = "write" | "preview";

// The rendered surface shared by the preview pane and the read-only row. The
// prose modifier is what gives headings, lists and code blocks their spacing;
// `max-w-none` stops the plugin capping the measure, since the field already
// decides the width. Colors come from the app's own theme tokens via the
// --tw-prose-* overrides in style.css, so every theme (and dark mode) renders
// markdown in its own palette rather than the plugin's fixed slate.
const RENDERED_CLASS = "prose prose-sm max-w-none";

// Long-form free text written as Markdown. The editable side is a plain
// textarea with a Write/Preview switch, and the read-only side renders the
// stored source as HTML. The mode is local UI state rather than part of the
// field, so it is deliberately not persisted: reopening an entry starts in
// Write, where editing is expected to begin.
export default defineComponent({
	name: "MarkdownField",
	components: { SegmentedToggle, Textarea },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => MarkdownFieldConfiguration,
			required: true,
		},
	},
	data() {
		return {
			mode: "write" as MarkdownMode,
			modeOptions: [
				{ value: "write", label: "Write" },
				{ value: "preview", label: "Preview" },
			],
		};
	},
	computed: {
		source(): string {
			return String(this.inputModelValue ?? "");
		},
		// renderMarkdown sanitizes, so the result is safe to hand to v-html.
		html(): string {
			return renderMarkdown(this.source);
		},
		renderedClass(): string {
			return RENDERED_CLASS;
		},
	},
	methods: {
		setMode(mode: string) {
			this.mode = mode as MarkdownMode;
		},
	},
});
</script>

<template>
	<div v-if="readonly" class="w-full text-left">
		<!-- An empty answer falls back to the same em dash the other field
		     types use for an unset value. The HTML is sanitized by
		     renderMarkdown. -->
		<div v-if="html" :class="renderedClass" v-html="html"></div>
		<p v-else class="text-sm text-foreground">—</p>
	</div>

	<!-- The toggle floats over the surface it switches between, so it holds one
	     position in both modes instead of sitting in a row above. The extra top
	     padding on the textarea and the preview pane keeps the first line of
	     content clear of it — that also means nothing renders underneath the
	     buttons, which matters because the active button's fill is translucent. -->
	<div v-else class="relative w-full">
		<SegmentedToggle
			:model-value="mode"
			:options="modeOptions"
			compact
			class="absolute right-2 top-2 z-10"
			@update:model-value="setMode"
		/>
		<Textarea
			v-if="mode === 'write'"
			:id="id"
			:model-value="source"
			rows="8"
			class="w-full resize-y pt-10 text-left"
			placeholder="Write your notes…"
			@update:model-value="updateValue"
		/>
		<!-- The field label points `for` at the textarea, which preview mode
		     hides, so this pane is named as a group instead. -->
		<div
			v-else
			role="group"
			:aria-label="field.label"
			class="min-h-40 rounded-lg border border-input p-3 pt-10"
		>
			<!-- renderMarkdown sanitizes before this point. -->
			<div v-if="html" :class="renderedClass" v-html="html"></div>
			<p v-else class="text-sm text-muted-foreground">
				Nothing to preview yet.
			</p>
		</div>
	</div>
</template>
