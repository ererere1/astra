(() => {
  const marker = "__astraNetflowBridgeV1";
  if (window[marker]) return;
  window[marker] = true;

  const Api = window.NetflowApi;
  const Core = window.NetflowReaderCore;
  if (!Api && !Core) return;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const type = String(message?.type || "");
    if (!type.startsWith("NETFLOW_")) return;
    (async () => {
      if (type === "NETFLOW_DETECT") return Core ? Core.detect() : Api.detect();
      if (type === "NETFLOW_READ_GROUPS") return Core ? await Core.readGroups(message.query || "") : await Api.searchGroups(message.query || "");
      if (type === "NETFLOW_READ_RESOLVE") return Core ? await Core.readResolve() : await Api.readResolve({ groupId: message.groupId, groupName: message.groupName });
      if (type === "NETFLOW_API_DETECT") return await Api.detect();
      if (type === "NETFLOW_API_SEARCH_GROUPS") return await Api.searchGroups(message.query || "");
      if (type === "NETFLOW_API_READ_RESOLVE") return await Api.readResolve({ groupId: message.groupId, groupName: message.groupName });
      return { ok: false, error: `Unknown action: ${type}` };
    })().then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err), code: err?.code || null });
    });
    return true;
  });
})();
