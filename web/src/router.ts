import { reactive, ref } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import ExploreView from './views/ExploreView.vue'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'explore', component: ExploreView },
    { path: '/districts', name: 'districts', meta: { title: 'Districts' }, component: () => import('./views/DistrictsView.vue') },
    { path: '/about', name: 'about', meta: { title: 'Sources and methods' }, component: () => import('./views/AboutView.vue') },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

/** The address each view last had, so the header returns to it. */
export const lastSeen = reactive<Record<string, string>>({})

router.afterEach((to) => {
  lastSeen[to.path] = to.fullPath
  unreachable.value = null
  if (typeof to.meta.title === 'string') document.title = `${to.meta.title} | Texas Votes Atlas`
})

/** A page whose code could not load, after a lost connection or a new release. */
export const unreachable = ref<string | null>(null)
router.onError((error, to) => {
  console.error('A page failed to load', error)
  unreachable.value = to.fullPath
})
