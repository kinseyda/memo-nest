<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "@/lib/utils"

defineOptions({
  inheritAttrs: false,
})

const model = defineModel<string | number>()

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()
</script>

<template>
  <input
    data-slot="input"
    v-model="model"
    v-bind="$attrs"
    :class="cn('input', props.class)"
  />
</template>