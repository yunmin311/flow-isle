try {
  document.documentElement.dataset.colorMode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.themeId = 'liquid';
} catch {}
