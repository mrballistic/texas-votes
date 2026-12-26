// Runs before first paint so the page never flashes the wrong theme.
;(function () {
  var saved = null
  try { saved = localStorage.getItem('txvotes.theme') } catch (e) { /* storage is blocked */ }
  var dark = matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme = saved === 'dusk' || saved === 'day' ? saved : dark ? 'dusk' : 'day'
})()
