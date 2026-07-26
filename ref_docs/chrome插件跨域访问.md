这个错误很典型，是因为你在**Content Script（内容脚本）** 中直接发起了跨域请求。

即使你在 `manifest.json` 里声明了 `optional_host_permissions`，**Content Script 依然会受到浏览器同源策略的限制，无法直接调用外部 API**。这是 Chrome 扩展 Manifest V3 的安全机制。

解决这个问题的核心思路是：**将 API 请求从 Content Script 转移到 Background Script（Service Worker）中执行**。

### 🛠️ 解决方案：通过 Background Script 代理请求

Background Script (Service Worker) 拥有更高的权限，只要声明了对应的 `host_permissions`，就可以不受 CORS 限制地发起跨域请求。

具体操作分为三步：

#### 1. 在 `manifest.json` 中配置权限

确保 `host_permissions` 或 `optional_host_permissions` 包含了你要请求的 API 地址。

```json
{
  "manifest_version": 3,
  ...
  "background": {
    "service_worker": "background.js"
  },
  "host_permissions": [
    "https://integrate.api.nvidia.com/v1/*",
    "https://apihub.agnes-ai.com/v1/*"
  ],
  "optional_host_permissions": [
    "https://*/*"
  ]
}
```

> **注意**：如果 API 地址是用户在运行时动态输入的，那么 `optional_host_permissions` 是正确且唯一的选择。如果 API 地址是固定的，建议直接写在 `host_permissions` 里，这样用户安装时就能清楚权限需求。

#### 2. 在 Background Script (background.js) 中监听并处理请求

在 Service Worker 中监听来自 Content Script 的消息，并代为发起 fetch 请求。

```javascript
// background.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // 检查消息类型，确认是 API 请求
  if (request.type === 'API_REQUEST') {
    // 发起 fetch 请求，此时不受 CORS 限制
    fetch(request.url, {
      method: request.method || 'GET',
      headers: request.headers || {},
      body: request.body ? JSON.stringify(request.body) : undefined,
    })
    .then(response => response.json())
    .then(data => {
      // 将成功获取的数据发回给 Content Script
      sendResponse({ success: true, data: data });
    })
    .catch(error => {
      // 将错误信息发回
      sendResponse({ success: false, error: error.message });
    });

    // 返回 true 表示会异步调用 sendResponse
    return true;
  }
});
```

#### 3. 在 Content Script (content.js) 中发送消息

在 Content Script 中，不再直接使用 `fetch`，而是通过 `chrome.runtime.sendMessage` 将请求委托给 Background Script。

```javascript
// content.js
function callExternalApi(url, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({
      type: 'API_REQUEST',
      url: url,
      method: method,
      body: data
    }, (response) => {
      if (response && response.success) {
        resolve(response.data);
      } else {
        reject(new Error(response ? response.error : 'Unknown error'));
      }
    });
  });
}

// 使用示例
callExternalApi('https://integrate.api.nvidia.com/v1/chat/completions', 'POST', { /* 你的数据 */ })
  .then(data => console.log('API 调用成功', data))
  .catch(err => console.error('API 调用失败', err));
```

### 🚫 为什么不推荐其他方法？

*   **`mode: 'no-cors'`**：虽然可以发出请求，但会返回一个“不透明”的响应，你**无法读取**其中的任何数据或状态码，对于 API 调用没有实际意义。
*   **第三方 CORS 代理**：将请求转发到第三方服务器会引入额外的延迟和安全隐患，通常不推荐在生产环境中使用。

通过 Background Script 代理请求是处理 Chrome 扩展中 CORS 问题的标准且可靠的做法。它利用了 Service Worker 的特权，将跨域请求从受限的 Content Script 中分离出来，从而绕过了 CORS 限制。