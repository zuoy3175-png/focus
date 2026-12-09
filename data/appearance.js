/* Appearance preferences are independent of learning progress and tab ownership. */
(function (win) {
  'use strict';
  var key = 'cet6-appearance-v1', theme = 'light';
  try { var saved = win.localStorage.getItem(key);
    if (saved === 'light' || saved === 'dark') theme = saved; } catch (_) {}
  function sync() {
    win.document.documentElement.dataset.theme = theme;
    var button = win.document.getElementById('btnTheme');
    if (!button) return;
    var label = theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    button.setAttribute('aria-label', label); button.title = label;
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (theme === 'dark' ?
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>' :
      '<path d="M20 14a8 8 0 0 1-10-10 8 8 0 1 0 10 10Z"/>') + '</svg>';
  }
  sync();
  win.document.addEventListener('click', function (event) {
    if (!event.target.closest || !event.target.closest('#btnTheme')) return;
    theme = theme === 'dark' ? 'light' : 'dark'; sync();
    try { win.localStorage.setItem(key, theme); } catch (_) {}
  });
  win.document.addEventListener('DOMContentLoaded', sync, {once:true});
  win.StudyAppearance = {sync:sync};
})(window);
