<script setup lang="ts">
import { watch } from 'vue'
import { useTheme } from 'vuetify'
import CookieNotice from '@/components/CookieNotice.vue'
import FailedNotice from '@/components/FailedNotice.vue'
import SkyHeader from '@/components/SkyHeader.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import { useAtlasTheme } from '@/composables/useTheme'
import { unreachable } from '@/router'

const { theme } = useAtlasTheme()
// A full load, not a retry: after a release the old file names are gone for good.
const reload = (): void => { if (unreachable.value) location.assign(unreachable.value) }
const vuetify = useTheme()
watch(theme, (name) => { void vuetify.change(name) }, { immediate: true })
</script>

<template>
  <v-app :class="`on-${String($route.name)}`">
    <SkyHeader />
    <CookieNotice />
    <FailedNotice v-if="unreachable" action="Reload" @act="reload">That page failed to load.</FailedNotice>
    <router-view />
    <SiteFooter />
  </v-app>
</template>
