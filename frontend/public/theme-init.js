// Teema asetetaan heti ennen sivun piirtoa, ettei sivu välähdä väärän värisenä
// (sama logiikka kuin src/constants/theme.ts). Oma tiedosto eikä inline-skripti, jotta
// sisältöturvakäytäntö (CSP) voi kieltää kaikki inline-skriptit.
(function () {
  var pref = 'system';
  try { pref = localStorage.getItem('bowl-theme') || 'system'; } catch (e) {}
  var theme = pref === 'light' || pref === 'dark' ? pref : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = theme;
  if (theme === 'light') document.querySelector('meta[name="theme-color"]').setAttribute('content', '#F4F4F0');
})();
