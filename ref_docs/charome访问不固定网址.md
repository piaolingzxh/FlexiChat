针对“动态网络”（即 API 地址由用户输入或动态生成）的场景，你在 Background Script 中依然遇到跨域拦截，核心原因只有一个：**Background Script 虽然能绕过 CORS，但前提是该域名已被授予 `host_permissions`。对于动态 URL，你必须在发起请求前，先通过 `chrome.permissions.request` 动态申请该域名的权限。**

只要权限到位，Background Script 发起的请求就不会有 CORS 预检报错。以下是完整的标准处理流程：

### 第一步：解析并申请动态域名权限

在发起请求之前，先从完整的 URL 中提取出 `源（Origin）`，然后向用户申请该源的读写权限。

```javascript
// 假设用户输入了动态 API 地址
const dynamicUrl = "https://custom-proxy.example.com/v1/chat/completions";

// 1. 提取 Origin (协议+域名+端口)
const urlObj = new URL(dynamicUrl);
const origin = urlObj.origin; // 结果: "https://custom-proxy.example.com"

// 2. 构造匹配模式 (给该域名下的所有路径授权)
const pattern = origin + "/*"; // "https://custom-proxy.example.com/*"

// 3. 检查是否已有权限，没有则申请
chrome.permissions.contains({ origins: [pattern] }, (hasPermission) => {
  if (!hasPermission) {
    chrome.permissions.request({ origins: [pattern] }, (granted) => {
      if (granted) {
        // 用户点击了"允许"，现在可以安全调用 API
        callDynamicApi(dynamicUrl);
      } else {
        // 用户拒绝了，提示错误
        console.error("用户拒绝了该域名的访问权限");
      }
    });
  } else {
    // 已有权限，直接调用
    callDynamicApi(dynamicUrl);
  }
});
```

### 第二步：Background Script 执行代理请求（无 CORS 拦截）

当权限申请通过后，在 Background Script（Service Worker）中执行 `fetch`。此时，Chrome 会识别出该域名已在权限白名单中，**直接放行，不再校验 CORS 响应头**。

```javascript
// background.js (Service Worker)
function callDynamicApi(fullUrl, options = {}) {
  // 此时 fetch 不会被 CORS 策略拦截
  fetch(fullUrl, {
    method: options.method || 'POST',
    headers: options.headers || { 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined
  })
  .then(res => res.json())
  .then(data => {
    console.log('API 调用成功', data);
    // 将数据返回给 Content Script 或 Popup
  })
  .catch(err => {
    // 如果这里报错，通常是因为网络不通或服务端 5xx 错误，而不再是 CORS
    console.error('请求失败', err);
  });
}
```

---

### ⚠️ 必须确认的 Manifest 配置

请检查你的 `manifest.json`，确保 `optional_host_permissions` 包含**通配符模式**，而不是具体的路径。路径部分必须用 `/*` 结尾，否则无法匹配动态子路径。

```json
{
  "manifest_version": 3,
  "background": {
    "service_worker": "background.js"
  },
  // 动态权限必须放在 optional_host_permissions 中
  "optional_host_permissions": [
    "https://*/*",    // 允许申请所有 HTTPS 域名
    "http://*/*"      // 如果涉及 HTTP 也要加上
  ]
}
```

---

### 为什么依然会报 CORS 错误的常见踩坑点

1. **在 Content Script 中直接 fetch（最常见）**：Content Script 无论如何都受 CORS 限制，必须通过 `chrome.runtime.sendMessage` 把请求委托给 Background Script。请检查你的请求代码是否写在了 Content Script 里。
2. **申请权限时使用了具体路径**：如果你申请的是 `"https://example.com/v1/chat/*"`，但实际请求的是 `"https://example.com/v1/models"`，Chrome 认为权限不完全匹配，请求依然会被 CORS 拦截。**申请时请务必使用 `origin + "/*"`**。
3. **重定向（Redirect）问题**：如果 API 服务端返回了 `302` 重定向到另一个未授权的域名，Chrome 会在重定向时再次校验权限并抛出 CORS 错误。解决方法是使用 `fetch` 的 `redirect: 'manual'` 选项手动处理，或确保动态域名与最终跳转域名一致。

### 💡 终极简便替代方案（不推荐但有效）

如果你觉得向用户申请“读取所有网站数据”的权限弹窗太吓人，且用户可信，你可以在 `manifest.json` 中直接将 `host_permissions` 写为 `"<all_urls>"`。这样所有域名在安装时即获得授权，Background Script 自然永远不会有 CORS 问题，但代价是插件上架审核变严，且用户安装时看到权限警告会流失。

总结：**先申请权限（`chrome.permissions.request`），再发请求（`Background Script + fetch`）**，两者缺一不可，顺序不能颠倒。如果你已经这样做了还报 CORS，请检查 Background Script 的 `fetch` 是否真的执行了（有时会因 Service Worker 休眠导致消息未处理）。