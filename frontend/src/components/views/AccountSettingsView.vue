<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  data() {
    return {
      settings: [
        { label: "Email", value: "—" },
        { label: "Display name", value: "—" },
        { label: "Language", value: "English" },
      ],
    };
  },
});
</script>

<template>
  <section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <header>
      <h1 class="text-3xl font-bold text-slate-50">Account settings</h1>
      <p class="mt-1 text-sm text-slate-400">
        Account details and preferences
      </p>
    </header>

    <div class="flex flex-col gap-4">
      <div
        v-for="setting in settings"
        :key="setting.label"
        class="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-5 py-4"
      >
        <span class="text-sm font-medium text-slate-200">
          {{ setting.label }}
        </span>
        <span class="text-sm text-slate-400">{{ setting.value }}</span>
      </div>
    </div>
  </section>
</template>