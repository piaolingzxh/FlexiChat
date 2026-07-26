可以的。Chrome插件（Manifest V3）**支持引用本地JS文件**，这也是唯一推荐的方式，因为V3版本出于安全考虑，**已经完全禁止加载远程托管的代码**。

引用本地JS文件有几种不同的方式，具体取决于你的JS文件要在哪个场景下使用。下面是几种常见场景的完整示例。

### ⚙️ 通用规则：文件路径

在 `manifest.json` 和HTML文件中引用JS文件时，路径都是**相对于插件根目录**的相对路径。

```
your-extension/
├── manifest.json
├── libs/
│   └── jquery.min.js        # 第三方库
├── popup.html
├── popup.js                 # 弹窗脚本
├── content.js               # 内容脚本
├── background.js            # 后台服务脚本
└── utils.js                 # 工具模块
```

### 场景一：在弹窗（Popup）或选项页（Options）的HTML中引用

这是最直接的方式，和普通网页一样，在HTML中通过 `<script>` 标签引入。

**1. 目录结构示例**

```
your-extension/
├── manifest.json
├── libs/
│   └── jquery.min.js        # 将jQuery文件放在这里
├── popup.html
└── popup.js
```

**2. `popup.html` 文件**
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
</head>
<body>
  <h1>我的插件</h1>
  <button id="myButton">点击我</button>

  <!-- 使用相对路径引入本地JS文件 -->
  <script src="libs/jquery.min.js"></script>
  <script src="popup.js"></script>
</body>
</html>
```

**3. `popup.js` 文件**
```javascript
// 此时jQuery已加载完毕，可以直接使用
$(document).ready(function() {
    $('#myButton').on('click', function() {
        alert('按钮被点击了！');
    });
});
```

这种方式的优点是简单直观，缺点是 **`<script>` 标签会按顺序同步加载**，如果文件很大可能会阻塞页面渲染。

### 场景二：在 Content Scripts 中引用

Content Scripts 运行在网页的隔离环境中，**不能通过HTML的 `<script>` 标签来加载依赖**。正确的方式是在 `manifest.json` 的 `content_scripts` 中按顺序声明所有依赖文件。

**1. `manifest.json` 配置**
```json
{
  "manifest_version": 3,
  "name": "我的插件",
  "version": "1.0",
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": [
        "libs/jquery.min.js",  // 先加载依赖
        "content.js"           // 再加载你的脚本
      ]
    }
  ]
}
```

**2. `content.js` 文件**
```javascript
// 由于在manifest.json中已按顺序声明，这里可以直接使用jQuery
$(document).ready(function() {
    $('body').css('background-color', 'lightblue');
});
```

### 场景三：在 Background Service Worker 中引用

Manifest V3 使用 Service Worker 作为后台脚本。在 Service Worker 中，可以使用 `importScripts()` 或 ES Module 的 `import` 语句来加载本地JS文件。

#### 方式A：使用 `importScripts()`（传统方式）

**1. `manifest.json` 配置**
```json
{
  "manifest_version": 3,
  "name": "我的插件",
  "version": "1.0",
  "background": {
    "service_worker": "background.js"
  }
}
```

**2. `background.js` 文件**
```javascript
// 使用 importScripts 加载本地工具库
importScripts('utils.js');

// 现在可以使用 utils.js 中定义的函数了
console.log(myUtils.formatDate(new Date()));
```

#### 方式B：使用 ES Module 的 `import`（现代方式）

**1. `manifest.json` 配置**（需要添加 `"type": "module"`）
```json
{
  "manifest_version": 3,
  "name": "我的插件",
  "version": "1.0",
  "background": {
    "service_worker": "background.js",
    "type": "module"
  }
}
```

**2. `background.js` 文件**
```javascript
// 使用ES Module的import语法
import { formatDate } from './utils.js';

console.log(formatDate(new Date()));
```

**3. `utils.js` 文件**（需要导出功能）
```javascript
// 导出函数供其他模块使用
export function formatDate(date) {
    return date.toLocaleString();
}
```

### ⚠️ 一个重要的限制：Content Scripts 不支持 ES Module

需要特别注意：**Content Scripts 目前不支持 `"type": "module"`**。因此，在 Content Scripts 中不能使用 `import/export` 语法，只能通过 `manifest.json` 的 `js` 数组按顺序加载依赖。

### 💎 总结

| 使用场景 | 推荐方式 | 关键配置 |
| :--- | :--- | :--- |
| **Popup / Options 页面** | HTML 中用 `<script>` 标签引入 | 使用相对路径 |
| **Content Scripts** | 在 `manifest.json` 的 `content_scripts` 中声明 | 按依赖顺序列出所有 JS 文件 |
| **Background Service Worker** | 使用 `importScripts()` 或 ES Module `import` | 若用 `import`，需在 manifest 中设置 `"type": "module"` |

核心原则就是**所有JS文件都必须打包在插件目录内，通过相对路径引用**，不能引用任何外部URL。根据你的使用场景选择对应的方式即可。