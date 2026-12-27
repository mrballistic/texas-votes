<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <main id="main" class="text">
    <header>
      <h1>{{ title }}</h1>
      <p class="lede"><slot name="lede" /></p>
      <slot name="nav" />
    </header>
    <article><slot /></article>
  </main>
</template>

<style scoped>
header { position: relative; margin-top: calc(-1 * var(--header)); padding: calc(var(--header) + 40px) 28px 44px; color: var(--sky-ink); }
header::before, header::after { content: ''; position: absolute; inset: 0; transition: opacity var(--sunset); }
header::before { background: linear-gradient(#170f3d, #35206f 50%, #6d3789 82%, #c0637f 94%, #f59a86); }
header::after { background: linear-gradient(#8b9ff0, #c9c3f5 62%, #ffe3cf); }
[data-theme='dusk'] header::after, [data-theme='day'] header::before { opacity: 0; }
header > * { position: relative; z-index: 1; }
header :deep(a) { color: inherit; }
h1 { font-size: 2.625rem; font-weight: 750; letter-spacing: -0.025em; }
.lede { margin-top: 10px; font-size: 1.125rem; }
header :deep(nav) { display: flex; flex-wrap: wrap; gap: 0 24px; margin-top: 16px; }
header :deep(nav a) { min-height: 44px; display: inline-flex; align-items: center; font-weight: 500; }
article { padding: 12px 28px 72px; }
article :deep(section) { padding-top: 40px; scroll-margin-top: 0; }
article :deep(h2) { font-size: 1.625rem; font-weight: 720; margin-bottom: 12px; }
article :deep(p) { max-width: 56ch; margin-bottom: 14px; line-height: 1.6; }
article :deep(ul) { max-width: 56ch; margin-bottom: 14px; padding-left: 1.2em; list-style: disc; line-height: 1.6; }
@media (max-width: 47.4375em) { header, article { padding-inline: 14px; } h1 { font-size: 2rem; } }
</style>
