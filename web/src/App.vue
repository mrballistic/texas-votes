<script setup lang="ts">
import { watch } from 'vue'
import { useTheme } from 'vuetify'
import SkyHeader from '@/components/SkyHeader.vue'
import { useAtlasTheme } from '@/composables/useTheme'

const { theme } = useAtlasTheme()
const vuetify = useTheme()
watch(theme, (name) => { void vuetify.change(name) }, { immediate: true })
</script>

<template>
  <v-app>
    <SkyHeader />
    <router-view />
  </v-app>
</template>
