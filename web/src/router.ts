import { createRouter, createWebHistory } from 'vue-router'
import ExploreView from './views/ExploreView.vue'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'explore', component: ExploreView },
    { path: '/districts', name: 'districts', component: () => import('./views/DistrictsView.vue') },
    { path: '/about', name: 'about', component: () => import('./views/AboutView.vue') },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})
