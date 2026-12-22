// The theme is set before the page is drawn, so the page does not flash in the wrong colour (the same logic
// as in src/constants/theme.ts). A file of its own instead of an inline script, so that the Content Security
// Policy (CSP) can forbid all inline scripts.
(function () {
  var pref = 'system';
  try { pref = localStorage.getItem('bowl-theme') || 'system'; } catch (e) {}
  var theme = pref === 'light' || pref === 'dark' ? pref : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = theme;
  if (theme === 'light') document.querySelector('meta[name="theme-color"]').setAttribute('content', '#ECEEE3');
})();
