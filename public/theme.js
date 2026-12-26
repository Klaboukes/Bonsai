// Sets light or dark before the first paint, so the page does not flash. The app keeps it up to date after that.
(function () {
  var t = 'auto'; try { t = JSON.parse(localStorage.getItem('bonsai.settings') || '{}').theme || 'auto'; } catch (e) { /* storage is optional */ }
  document.documentElement.classList.toggle('day', t === 'light' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches));
})();
