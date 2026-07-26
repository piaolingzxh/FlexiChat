针对你的需求，我整理了一套完整的技术方案。核心思路是：**用 `marked.js` 解析 Markdown，用 `highlight.js` 做代码语法高亮并添加复制按钮，用 `mermaid` 渲染图表并用 `mermaid-diagram-pan-zoom` 或 `svg-pan-zoom` 实现缩放、全屏等交互**。

---

## 一、整体技术选型

| 功能模块 | 推荐方案 | 说明 |
|---------|---------|------|
| Markdown 解析 | `marked.js` | 最流行的 Markdown 解析库，支持自定义渲染器 |
| 代码语法高亮 | `highlight.js` | 支持 190+ 语言，轻量高效 |
| 代码复制按钮 | `highlightjs-copy` 或自研 | 官方插件或自行注入按钮 |
| Mermaid 图表渲染 | `mermaid` | 官方库，流程图、时序图、甘特图等全支持 |
| 图表缩放/平移 | `svg-pan-zoom` | 底层 SVG 操作库，轻量灵活 |
| 图表全屏/增强 | `mermaid-diagram-pan-zoom` | 封装好的 SDK，开箱即用 |

---

## 二、核心实现方案

### 1. 项目结构

```
chrome-extension/
├── manifest.json          # 插件配置
├── background.js          # 后台脚本（如需）
├── content.js             # 内容脚本（核心渲染逻辑）
├── popup.html / popup.js  # 弹窗界面（如需）
├── libs/
│   ├── marked.min.js
│   ├── highlight.min.js
│   ├── mermaid.min.js
│   └── svg-pan-zoom.min.js
├── styles/
│   ├── highlight.css      # 代码高亮主题
│   └── custom.css         # 自定义样式
└── icons/
```

### 2. Markdown 解析 + 代码高亮（含复制按钮）

```javascript
// content.js - 核心渲染逻辑
import { marked } from 'marked';
import hljs from 'highlight.js';

// 配置 marked 使用 highlight.js 进行语法高亮
marked.setOptions({
  highlight: function(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang }).value;
    }
    return hljs.highlightAuto(code).value;
  },
  breaks: true,
  gfm: true
});

// 自定义渲染器 - 为代码块添加复制按钮
const renderer = new marked.Renderer();

renderer.code = function(code, language) {
  // 1. 高亮代码
  const validLang = !!(language && hljs.getLanguage(language));
  const highlighted = validLang 
    ? hljs.highlight(code, { language }).value 
    : hljs.highlightAuto(code).value;
  
  // 2. 构建 HTML：代码块 + 语言标签 + 复制按钮
  return `
    <div class="code-block-wrapper">
      <div class="code-block-header">
        <span class="code-lang">${language || 'text'}</span>
        <button class="copy-btn" data-code="${encodeURIComponent(code)}">
          📋 复制
        </button>
      </div>
      <pre><code class="hljs ${language}">${highlighted}</code></pre>
    </div>
  `;
};

// 渲染 Markdown
function renderMarkdown(markdownText) {
  const html = marked(markdownText, { renderer });
  document.getElementById('content').innerHTML = html;
  
  // 绑定复制按钮事件
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      const code = decodeURIComponent(this.dataset.code);
      navigator.clipboard.writeText(code).then(() => {
        this.textContent = '✅ 已复制';
        setTimeout(() => { this.textContent = '📋 复制'; }, 2000);
      });
    });
  });
}
```

**关键点**：
- `marked` 的 `highlight` 选项用于代码高亮
- `renderer.code` 自定义代码块输出结构，注入复制按钮
- 使用 `navigator.clipboard.writeText()` 实现复制

### 3. Mermaid 图表渲染 + 缩放/全屏

#### 方案 A：使用 `mermaid-diagram-pan-zoom`（推荐）

这个 npm 包专门为 Mermaid 图表提供缩放、平移、全屏和复制源码功能。

```javascript
import mermaid from 'mermaid';
import { init, enhance } from 'mermaid-diagram-pan-zoom';
import 'mermaid-diagram-pan-zoom/styles/mermaid-enhancements.css';

// 1. 初始化 Mermaid
mermaid.initialize({
  theme: 'default',
  securityLevel: 'loose',
});

// 2. 渲染 Mermaid 图表
async function renderMermaid(code, containerId) {
  const { svg } = await mermaid.render(`mermaid-${containerId}`, code);
  return svg;
}

// 3. 初始化增强功能（缩放、全屏、复制）
init({
  containerSelector: '.mermaid-container',  // 图表容器选择器
  enableCopy: true,          // 启用复制源码按钮
  enableExpand: true,        // 启用全屏按钮
  enableZoomControls: true,  // 启用缩放控制（+/- 按钮）
  enableWheelZoom: true,     // 启用滚轮缩放
  enableInlineWheelZoom: true // 启用行内滚轮缩放
});

// 4. DOM 变化时重新扫描（SPA 场景）
enhance();
```

**功能清单**：
- 🖱️ 鼠标滚轮缩放
- ✋ 拖拽平移
- 🔲 全屏模态框
- 📋 复制 Mermaid 源码
- 🔍 GitHub 风格的 3x3 控制网格（缩放、复位）

#### 方案 B：使用 `svg-pan-zoom` 自行实现（更灵活）

如果希望完全控制 UI，可以用 `svg-pan-zoom` 自行实现：

```javascript
import svgPanZoom from 'svg-pan-zoom';

function enablePanZoom(svgElement, container) {
  const panZoom = svgPanZoom(svgElement, {
    zoomEnabled: true,
    controlIconsEnabled: true,  // 显示 +/- 缩放按钮
    fit: true,
    center: true,
    minZoom: 0.5,
    maxZoom: 10,
    zoomScaleSensitivity: 0.2
  });

  // 全屏功能：将 SVG 放到模态框中
  function openFullscreen() {
    const modal = document.createElement('div');
    modal.className = 'mermaid-modal';
    modal.innerHTML = `
      <div class="modal-content">
        <button class="modal-close">✕</button>
        <div class="modal-body"></div>
      </div>
    `;
    // 将 SVG 克隆到模态框，重新初始化 svg-pan-zoom
    document.body.appendChild(modal);
    // ... 重新初始化 panZoom
  }

  return panZoom;
}
```

### 4. Mermaid 图表代码/展示模式切换

为每个 Mermaid 图表添加“代码视图”和“图表视图”切换：

```html
<div class="mermaid-wrapper">
  <div class="mermaid-toolbar">
    <button class="toggle-view" data-mode="chart">📊 图表</button>
    <button class="toggle-view" data-mode="code">📝 代码</button>
    <button class="zoom-in">➕</button>
    <button class="zoom-out">➖</button>
    <button class="fullscreen">⛶ 全屏</button>
  </div>
  <div class="mermaid-chart-view"><!-- Mermaid SVG --></div>
  <div class="mermaid-code-view" style="display:none">
    <pre><code><!-- 原始 Mermaid 代码 --></code></pre>
  </div>
</div>
```

```javascript
// 切换视图
document.querySelectorAll('.toggle-view').forEach(btn => {
  btn.addEventListener('click', function() {
    const wrapper = this.closest('.mermaid-wrapper');
    const chartView = wrapper.querySelector('.mermaid-chart-view');
    const codeView = wrapper.querySelector('.mermaid-code-view');
    
    if (this.dataset.mode === 'code') {
      chartView.style.display = 'none';
      codeView.style.display = 'block';
    } else {
      chartView.style.display = 'block';
      codeView.style.display = 'none';
    }
  });
});
```

### 5. Chrome 插件配置（manifest.json）

```json
{
  "manifest_version": 3,
  "name": "AI Markdown Renderer",
  "version": "1.0",
  "permissions": ["activeTab", "clipboardWrite"],
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["libs/marked.min.js", "libs/highlight.min.js", "libs/mermaid.min.js", "content.js"],
      "css": ["styles/highlight.css", "styles/custom.css"]
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["libs/*"],
      "matches": ["<all_urls>"]
    }
  ]
}
```

---

## 三、样式参考（custom.css）

```css
/* 代码块样式 */
.code-block-wrapper {
  position: relative;
  margin: 1em 0;
  border-radius: 8px;
  overflow: hidden;
  background: #1e1e1e;
}

.code-block-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 16px;
  background: #2d2d2d;
  color: #ccc;
  font-size: 13px;
}

.copy-btn {
  background: transparent;
  border: 1px solid #555;
  color: #ccc;
  padding: 4px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
}
.copy-btn:hover {
  background: #444;
  border-color: #888;
}

/* Mermaid 图表容器 */
.mermaid-wrapper {
  position: relative;
  margin: 1.5em 0;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  overflow: hidden;
}

.mermaid-toolbar {
  display: flex;
  gap: 8px;
  padding: 8px 16px;
  background: #f5f5f5;
  border-bottom: 1px solid #e0e0e0;
}

.mermaid-toolbar button {
  background: transparent;
  border: none;
  padding: 4px 12px;
  cursor: pointer;
  font-size: 13px;
  border-radius: 4px;
}
.mermaid-toolbar button:hover {
  background: #e0e0e0;
}

/* 全屏模态框 */
.mermaid-modal {
  position: fixed;
  top: 0; left: 0;
  width: 100vw; height: 100vh;
  background: rgba(0,0,0,0.8);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mermaid-modal .modal-content {
  background: white;
  border-radius: 12px;
  max-width: 90vw;
  max-height: 90vh;
  padding: 20px;
  position: relative;
}

.mermaid-modal .modal-close {
  position: absolute;
  top: 10px; right: 15px;
  font-size: 24px;
  cursor: pointer;
  background: none;
  border: none;
}
```

---

## 四、现有插件参考

以下开源项目可直接参考其实现：

| 项目 | 特点 |
|------|------|
| [mkdn2pdf](https://github.com/IvoryWalk/mkdn2pdf) | Markdown 转 PDF/PNG，支持 Mermaid 和语法高亮 |
| [deepseek-render-extension](https://github.com/yangwenmai/deepseek-render-extension) | DeepSeek 美化渲染器，Mermaid + 代码高亮 + 导出图片 |
| [editmark-chrome](https://github.com/davidcforbes/editmark-chrome) | 完整 Markdown 查看器，GFM + Mermaid + 数学公式 + 9 种主题 |

---

## 五、开发步骤总结

1. **创建 Chrome 插件骨架**：`manifest.json` + `content.js`
2. **集成 marked.js + highlight.js**：实现 Markdown 解析和代码高亮
3. **自定义 marked 渲染器**：为代码块添加复制按钮
4. **集成 Mermaid**：渲染图表
5. **集成 mermaid-diagram-pan-zoom**：实现缩放、平移、全屏
6. **添加视图切换**：图表模式 ↔ 代码模式
7. **样式美化**：深色/浅色主题适配
8. **测试与打包**

这套方案覆盖了你提到的所有功能点，且所有库都支持在浏览器环境（Content Script）中直接使用，无需额外构建工具。如果需要在弹窗（Popup）或独立页面（Side Panel）中展示，也可以复用同样的渲染逻辑。