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

router.afterEach((to) => {
  if (typeof to.meta.title === 'string') document.title = `${to.meta.title} | Texas Votes Atlas`
})
