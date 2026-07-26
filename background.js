chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});

// Handle API requests from content scripts (proxy to bypass CORS)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'API_REQUEST') {
    fetch(request.url, {
      method: request.method || 'POST',
      headers: request.headers || {},
      body: request.body ? JSON.stringify(request.body) : undefined,
    })
    .then(response => {
      if (!response.ok) {
        return response.text().then(text => {
          let errorMsg;
          try {
            const errData = JSON.parse(text);
            errorMsg = errData.error?.message || errData.error || text;
          } catch {
            errorMsg = text || response.statusText;
          }
          throw new Error(`HTTP ${response.status}: ${errorMsg}`);
        });
      }
      return response.json();
    })
    .then(data => {
      sendResponse({ success: true, data: data });
    })
    .catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true; // async response
  }
});
