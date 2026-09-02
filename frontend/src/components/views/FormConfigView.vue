<script lang="ts">
import { defineComponent } from "vue";

type FieldType = "boolean" | "text" | "numeric" | "picker";

interface ConfigField {
  name: string;
  type: FieldType;
  options?: string[];
}

interface ConfigGroup {
  name: string;
  description: string;
  fields: ConfigField[];
}

interface FormSection {
  key: string;
  title: string;
  description: string;
  groups: ConfigGroup[];
}

export default defineComponent({
  data() {
    return {
      forms: [
        {
          key: "daily",
          title: "Daily form",
          description:
            "Shown once per day; resets clean when the next day rolls around.",
          groups: [
            {
              name: "Wellbeing",
              description: "How the body and mind are doing today.",
              fields: [
                { name: "Mood", type: "picker", options: ["Low", "Okay", "Good", "Great"] },
                { name: "Sleep quality", type: "picker", options: ["Poor", "Fair", "Good"] },
                { name: "Medication taken", type: "boolean" },
              ],
            },
            {
              name: "Admin",
              description: "Household and planning chores.",
              fields: [
                { name: "Steps", type: "numeric" },
                { name: "Daily notes", type: "text" },
              ],
            },
          ],
        },
        {
          key: "quick",
          title: "Quick form",
          description:
            "Blank each time it opens; submissions are tied to the day they were made.",
          groups: [
            {
              name: "At a glance",
              description: "Drop-in thoughts during the day.",
              fields: [
                { name: "Activity", type: "picker", options: ["Walk", "Run", "Bike", "Sit"] },
                { name: "Note", type: "text" },
              ],
            },
          ],
        },
      ] as FormSection[],
    };
  },
});
</script>

<template>
  <section class="mx-auto flex w-full max-w-4xl flex-col gap-8">
    <header>
      <h1 class="text-3xl font-bold text-slate-50">Form configuration</h1>
      <p class="mt-1 text-sm text-slate-400">
        Customize the daily and quick forms
      </p>
    </header>

    <div
      v-for="form in forms"
      :key="form.key"
      class="flex flex-col gap-4"
    >
      <div>
        <h2 class="text-lg font-semibold text-slate-100">{{ form.title }}</h2>
        <p class="mt-1 text-sm text-slate-400">{{ form.description }}</p>
      </div>

      <div class="flex flex-col gap-4">
        <div
          v-for="group in form.groups"
          :key="group.name"
          class="rounded-xl border border-slate-800 bg-slate-900/60 p-5"
        >
          <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Group · {{ group.name }}
          </p>
          <p class="mt-1 text-sm text-slate-400">{{ group.description }}</p>

          <ul class="mt-4 flex flex-col gap-3">
            <li
              v-for="field in group.fields"
              :key="field.name"
              class="flex items-center justify-between gap-4 rounded-lg border border-slate-800/60 bg-slate-950/40 px-4 py-2.5"
            >
              <div class="flex items-center gap-3">
                <span class="text-sm font-medium text-slate-200">
                  {{ field.name }}
                </span>
                <span
                  v-if="field.options?.length"
                  class="text-xs text-slate-500"
                >
                  {{ field.options.length }} options
                </span>
              </div>
              <span
                class="rounded-md bg-slate-800 px-2 py-0.5 text-xs capitalize text-slate-300"
              >
                {{ field.type }}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>