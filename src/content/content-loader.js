(async () => {
  try {
    await import(chrome.runtime.getURL('dist/content/index.js'));
  } catch (err) {
    console.error('[ChatNote Studio] Failed to load content module:', err);
  }
})();
