# Markdown 渲染封装方案（P0-99）

## 一、可行性结论

**完全可以实现。** 当前"文件预览"功能中的 Markdown 渲染管线已经完整，只需将其抽取为共享模块，在消息气泡渲染时复用即可。

---

## 二、现状分析

### 2.1 文件预览的渲染管线（file-preview.js）

```
用户输入 Markdown 文本
       |
       v
marked.parse()  -- 解析为 HTML（含代码高亮、GFM表格）
       |
       v
数学公式保护/恢复  -- KaTeX $$ $ 占位符处理
       |
       v
DOM 插入 #file-preview-content
       |
       v
addCopyButtonsToCodeBlocks()  -- 为 <pre><code> 添加复制按钮+语言标签
       |
       v
renderMermaidBlocksInContent()  -- 异步渲染 mermaid 图表
       |
       v
renderMathInElement()         -- KaTeX 渲染数学公式
```

功能清单：表格渲染、代码块语法高亮+复制、Mermaid 图表（缩放/拖拽/全屏/代码切换）、KaTeX 数学公式。

### 2.2 消息气泡的渲染管线（messages.js）

```
AI 回复纯文本
    |
    v
formatMarkdown(text)
    |
    v
marked.parse(text)  -- 仅做基础 Markdown 解析
    |
    v
innerHTML 直接写入 msg-content
```

功能清单：基础 Markdown（标题、列表、粗体、链接等）。**缺少：代码高亮、复制按钮、Mermaid 图表、数学公式。**

### 2.3 核心差异

| 维度 | 文件预览 | 消息气泡 |
|------|---------|---------|
| Markdown 解析 | marked + highlight.js | marked（无高亮） |
| 代码块 | 有 wrapper + 复制按钮 | 无 |
| Mermaid | 有渲染 + 交互 | 无 |
| 数学公式 | KaTeX 支持 | 无 |
| 表格 | GFM 表格 | 基础表格 |
| XSS 防护 | 无（本地文件可信） | 无（AI 回复应可信，但需注意） |

---

## 三、设计方案

### 3.1 架构：抽取共享渲染器

新建 `js/markdown-renderer.js` 模块，导出两个函数：

```javascript
// 导出
export {
  renderMarkdownHTML,   // 同步：marked + highlight.js -> HTML 字符串
  postProcessMermaid,   // 异步：在 DOM 中查找 mermaid 代码块并渲染
  postProcessMath       // 同步：KaTeX 渲染
};
```

#### renderMarkdownHTML(text, options)

封装 `marked.setOptions()` + `marked.parse()` + 数学公式保护/恢复逻辑。

参数：
- `text`: Markdown 原始文本
- `options.highlight`: 可选，自定义高亮函数（默认使用 hljs）

返回值：HTML 字符串

#### postProcessMermaid(container)

在已插入 DOM 的容器中扫描 `<pre><code class="language-mermaid">` 元素，逐个调用 `mermaid.render()` 并用 `createMermaidWrapper()` 替换。

参数：
- `container`: HTMLElement，已包含渲染后的 HTML

返回值：Promise<void>

#### postProcessMath(container)

调用 KaTeX `renderMathInElement()` 渲染数学公式。

参数：
- `container`: HTMLElement

### 3.2 消息气泡集成

修改 `messages.js` 中的 `appendMessage()` 函数：

```javascript
// 旧代码（第169行附近）
} else if (role === 'ai') {
    avatar.textContent = '⚡';
    content.innerHTML = formatMarkdown(text);
}

// 新代码
} else if (role === 'ai') {
    avatar.textContent = '⚡';
    
    // 检查全局开关：是否对 AI 回复进行 Markdown 渲染
    if (markdownRenderEnabled) {
        const html = renderMarkdownHTML(text);
        content.innerHTML = html;
        
        // 异步后处理：Mermaid + 复制按钮 + 数学公式
        addCopyButtonsToCodeBlocks(content);
        postProcessMermaid(content).then(() => {
            if (typeof renderMathInElement !== 'undefined') {
                renderMathInElement(content, { ... });
            }
        });
    } else {
        // 关闭渲染：直接显示原始文本
        content.textContent = text;
    }
}
```

**关键点：** Mermaid 渲染是异步的，需要在 bubble 插入 DOM 后再执行。由于大模型回复是一次性返回（非流式），所以不存在"部分渲染"的问题，只需要等待 mermaid.render() 完成即可。

### 3.3 控制开关设计

#### 全局开关（推荐方案）

在"插件设置"页面（copyright-view）新增一个开关：

```html
<div class="form-group">
    <label class="checkbox-label">
        <input type="checkbox" id="markdown-render-toggle">
        <span>AI 回复启用 Markdown 渲染</span>
    </label>
    <p class="form-hint">开启后，AI 回复将渲染为富文本（代码高亮、表格、Mermaid 图表等）；关闭则显示原始文本。</p>
</div>
```

存储到 `chrome.storage.local`：

```javascript
// 保存
chrome.storage.local.set({ flexichat_markdown_render_enabled: true });

// 读取
chrome.storage.local.get(['flexichat_markdown_render_enabled'], (result) => {
    markdownRenderEnabled = result.flexichat_markdown_render_enabled !== false;
});
```

**优点：** 简单直接，用户一键切换；不影响历史消息的渲染决策（历史消息在加载时已决定渲染方式）。

#### 补充：单条消息切换（可选增强）

在每条 AI 消息的操作栏（复制/删除按钮旁）增加一个"切换渲染"按钮：

```
[📋] [📝] [🔄 渲染/原文] [✕]
```

点击后切换当前这条消息的显示模式（渲染 <-> 原文），不改变全局设置。

**实现方式：** 在 `appendMessage()` 时将原始文本存入 `div.dataset.rawMarkdown`，切换时清空 content 并重新填充。

### 3.4 样式适配

消息气泡的 `.msg-content` 有固定宽度限制（max-width: 70%），需要确保渲染后的内容不会溢出：

```css
/* 消息气泡内的 Markdown 内容 */
.message.ai .msg-content h1,
.message.ai .msg-content h2 { font-size: 14px; }
.message.ai .msg-content h3 { font-size: 13px; }
.message.ai .msg-content p { font-size: 12px; line-height: 1.5; }
.message.ai .msg-content pre { 
    max-width: 100%; 
    overflow-x: auto; 
    font-size: 11px;
}
.message.ai .msg-content table { 
    font-size: 11px; 
    width: auto;
    max-width: 100%;
    overflow-x: auto;
}
.message.ai .code-block-wrapper {
    margin: 0.5em 0;
}
```

注意：代码块和 Mermaid 图表可能需要横向滚动，因为它们可能比气泡宽。

---

## 四、实施步骤

### Phase 1：抽取共享模块

1. 创建 `js/markdown-renderer.js`
   - 将 `file-preview.js` 中 `renderMarkdown()` 的核心逻辑抽离为 `renderMarkdownHTML()`
   - 将 `addCopyButtonsToCodeBlocks()` 导出为公共函数
   - 将 `renderMermaidBlocksInContent()` 拆分为 `postProcessMermaid(container)`
   - 将 KaTeX 渲染逻辑封装为 `postProcessMath(container)`
   - 保留 `createMermaidWrapper()` 和 `openMermaidFullscreen()` 作为内部函数

2. 在 `sidebar.html` 中引入新模块（放在 libs 之后、业务模块之前）

### Phase 2：集成到消息气泡

3. 修改 `messages.js` 的 `appendMessage()` 函数
   - 根据全局开关决定是否调用 `renderMarkdownHTML()`
   - 添加 Mermaid 和 KaTeX 的后处理调用

4. 修改 `messages.js` 的 `loadAssistantHistory()` 函数
   - 历史消息加载时也走同样的渲染管线

### Phase 3：开关 UI

5. 在 `sidebar.html` 的 copyright-view 中添加 Markdown 渲染开关

6. 在 `dom.js` 中缓存开关元素引用

7. 在 `sidebar.js` 中绑定开关事件，读写 chrome.storage

### Phase 4：样式优化

8. 在 `styles.css` 中添加消息气泡内 Markdown 内容的适配样式

### Phase 5：测试验证

9. 测试场景：
   - 开关开启：发送含代码块/Mermaid/表格的消息，验证渲染效果
   - 开关关闭：同消息应显示原始文本
   - 历史消息：切换开关后，重新加载会话是否正确渲染
   - 性能：长文本 + 多个 Mermaid 图表的渲染耗时
   - 边界：空消息、超长消息、嵌套代码块

---

## 五、技术风险与应对

### 风险 1：Mermaid 渲染异步导致闪烁

**现象：** 消息先显示纯 HTML，然后 Mermaid 图表替换进来，可能有视觉跳动。

**应对：** 
- 在 Mermaid 渲染前显示一个占位符（如 `[📊 Mermaid 图表加载中...]`）
- 或使用 `requestAnimationFrame` 批量处理，减少重排

### 风险 2：侧边栏空间有限，渲染内容溢出

**现象：** 代码块或 Mermaid 图表超出气泡宽度。

**应对：**
- 代码块添加 `overflow-x: auto` 横向滚动
- Mermaid 图表容器允许横向滚动
- 限制表格最大宽度

### 风险 3：性能问题

**现象：** 大量 Mermaid 图表同时渲染导致卡顿。

**应对：**
- 串行渲染（已在 `renderMermaidBlocksInContent()` 中实现）
- 限制最大并发渲染数
- 对超长消息提供"折叠"选项

### 风险 4：XSS 安全

**现象：** AI 回复中可能包含恶意脚本。

**应对：**
- marked.js 默认会转义 HTML 标签（除非配置了 `mangle: false`）
- 可在最终 HTML 上运行简单的 DOMPurify 清理（如需）
- 当前项目未使用 DOMPurify，暂保持现状

---

## 六、文件变更清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `js/markdown-renderer.js` | **新建** | 共享 Markdown 渲染模块 |
| `js/file-preview.js` | 修改 | 重构为调用 markdown-renderer，保留 UI 相关逻辑 |
| `js/messages.js` | 修改 | `appendMessage()` 和 `loadAssistantHistory()` 调用共享渲染器 |
| `js/dom.js` | 修改 | 新增 DOM 引用缓存 |
| `sidebar.html` | 修改 | 引入 markdown-renderer.js；添加全局开关 |
| `sidebar.js` | 修改 | 绑定开关事件 |
| `styles.css` | 修改 | 添加消息气泡内 Markdown 适配样式 |

---

## 七、总结

本方案的核心思路是**代码复用**——将文件预览中已验证的渲染管线抽取为独立模块，供消息气泡复用。不需要重新发明轮子，只需做好模块化和接口设计。

关键设计决策：
1. **全局开关**控制是否渲染，而非逐条消息控制（简化 UX）
2. **Mermaid 异步渲染**不影响消息展示流程，先显示 HTML 骨架，再逐步渲染图表
3. **最小侵入**——只修改消息渲染路径，不影响文件预览功能的现有行为

预计工作量：约 200-300 行代码变更，集中在 2 个新文件和 3 个修改文件。
