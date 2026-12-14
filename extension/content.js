// Content script placeholder for Astranet pages.
// Actual extraction is triggered by the popup via chrome.scripting.executeScript
// so permissions stay minimal and user-initiated.
(() => {
  const marker = "__astraAstranetBridge";
  if (window[marker]) return;
  window[marker] = true;
})();
