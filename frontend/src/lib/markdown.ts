import DOMPurify from "dompurify";
import { Marked, type Tokens } from "marked";

// Markdown source is authored by the user and rendered as HTML, so the HTML
// is untrusted: marked does not sanitize (it never has) and its default output
// passes raw HTML in the source straight through. Everything therefore goes
// through DOMPurify, which drops script-bearing tags, event handlers, and
// javascript: URLs. Rendering uses v-html, so this sanitize call is the only
// thing standing between a stored entry and script execution in the webview.

// Single newlines become line breaks: in a journal entry people expect the
// line they typed to be the line that renders, rather than CommonMark's
// "paragraph per line" rule. GFM is on for tables, strikethrough and bare
// autolinks.
const MARKED_OPTIONS = {
	gfm: true,
	breaks: true,
} as const;

// marked renders a GFM task-list marker as a disabled <input type="checkbox">,
// which the sanitizing pass below would then strip (see FORBID_TAGS), leaving
// the item text with a stray leading space and no sign it was a to-do. The
// marker is replaced with a glyph here so a task list reads the same in the
// preview pane and the read-only row. The label is static text.
const TASK_MARKERS = { done: "☑", todo: "☐" } as const;

const markdown = new Marked({
	...MARKED_OPTIONS,
	renderer: {
		checkbox({ checked }: Tokens.Checkbox): string {
			const label = checked ? "done" : "not done";
			const glyph = checked ? TASK_MARKERS.done : TASK_MARKERS.todo;
			return `<span role="img" aria-label="${label}">${glyph}</span> `;
		},
	},
});

// DOMPurify's default allowlist includes form controls, because its main use
// case is sanitizing submitted form HTML. A journal entry is prose, never an
// interactive form, so these are dropped to keep rendered markdown from
// putting a credential-shaped form in front of a reader. Children are still
// kept, so only the controls disappear and the text around them survives.
const SANITIZE_CONFIG = {
	FORBID_TAGS: [
		"form",
		"input",
		"button",
		"select",
		"option",
		"textarea",
		"fieldset",
		"legend",
		"label",
	],
};

// Renders Markdown source to sanitized HTML, ready for v-html. An empty or
// whitespace-only source yields an empty string so callers can fall back to
// their own placeholder. `async: false` is passed on every call rather than
// configured once: it is what makes marked's overloads return a plain string
// instead of a promise, since nothing registered here is asynchronous.
export function renderMarkdown(source: string): string {
	if (!source.trim()) return "";
	return DOMPurify.sanitize(
		markdown.parse(source, { ...MARKED_OPTIONS, async: false }),
		SANITIZE_CONFIG,
	);
}
