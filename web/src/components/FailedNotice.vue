<script setup lang="ts">
withDefaults(defineProps<{ action?: string }>(), { action: 'Retry' })
const emit = defineEmits<{ act: [] }>()
</script>

<template>
  <div class="failed" role="alert">
    <span><slot /></span>
    <button type="button" @click="emit('act')">{{ action }}</button>
  </div>
</template>

<style scoped>
.failed {
  position: absolute; z-index: 4; left: 50%; top: calc(var(--header) + 12px); translate: -50% 0; padding: 4px 16px; width: max-content; max-width: calc(100% - 28px);
  display: flex; align-items: center; gap: 12px; background: var(--panel); color: var(--alarm); border-radius: var(--radius); font-weight: 600;
}
button { min-height: 44px; text-decoration: underline; color: var(--link); }
</style>
