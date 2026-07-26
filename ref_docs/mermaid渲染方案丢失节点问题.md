从你提供的 Mermaid 代码看，`v_employee_details` 节点定义和样式都是完整的。如果使用 `mermaid-diagram-pan-zoom` 后该节点未显示，通常是 **渲染区域 / 缩放适配** 问题，而非代码语法问题。

请按以下步骤排查：

---

### 🔍 第一步：确认节点是否“渲染了但被裁剪”

`mermaid-diagram-pan-zoom` 默认会**适配容器宽度**，但不会自动适配高度。如果图表整体高度超出容器，顶部或底部节点可能被裁剪。

**快速验证**：右键点击图表区域 → 选择 `检查`（打开开发者工具），在 DOM 树中查找 `v_emp` 对应的 SVG 元素。

- 如果存在但不可见 → 被容器裁剪。
- 如果不存在 → 渲染过程中被丢弃（概率极低）。

---

### 🛠️ 第二步：调整容器尺寸与适配模式

确保你的 Mermaid 容器（如 `<div class="mermaid">`）有**足够的高度**，并在渲染后调用适配方法。

```javascript
import { init, enhance, zoomToFit } from 'mermaid-diagram-pan-zoom';

// 初始化时，建议开启自动适配
init({
  containerSelector: '.mermaid',
  enableWheelZoom: true,
  // 关键：开启后会自动适配内容
  fitOnRender: true,      
  // 或使用以下方式手动适配
  // panZoomConfig: { fit: true }
});

// 渲染完成后，额外调用一次适配
setTimeout(() => {
  zoomToFit('.mermaid');  // 或 zoomToFit()
}, 500); // 等待渲染完成
```

---

### 📐 第三步：检查 CSS 是否限制了容器高度

很多时候，容器高度未设置或设为 `auto`，导致 SVG 被压缩。

```css
/* 确保容器有明确高度 */
.mermaid-container {
  width: 100%;
  height: 600px;          /* 或者 min-height: 500px */
  overflow: auto;         /* 允许滚动查看 */
}

/* 或让 SVG 本身占满容器 */
.mermaid-container svg {
  width: 100%;
  height: 100%;
}
```

---

### 🧪 第四步：临时用官方 Live Editor 验证

将你的完整 Mermaid 代码粘贴到 [Mermaid Live Editor](https://mermaid.live)：

- 如果节点完整显示 → 说明代码本身没问题，问题出在 `mermaid-diagram-pan-zoom` 的适配/裁剪。
- 如果节点也缺失 → 可能是 Mermaid 版本兼容问题（但概率极低）。

---

### ⚙️ 第五步：检查 `mermaid-diagram-pan-zoom` 版本与配置

- 确保你使用的库版本支持你当前的 Mermaid 版本（两者需兼容）。
- 检查初始化配置中是否有 `zoomLevel` 或 `minZoom` 等参数误设为较大值，导致图表缩小后节点溢出。

---

### 💎 最可能的解决方案

综合来看，**最可能的原因是容器高度不足导致顶部节点被裁剪**。

**最快解决**：在 `init` 中启用 `fitOnRender: true`，并确保容器有足够高度。

```javascript
init({
  containerSelector: '.mermaid',
  fitOnRender: true,
  enableWheelZoom: true,
  enableExpand: true,     // 允许全屏查看，也能帮助定位
});
```

如果仍不显示，请检查你的 `mermaid.initialize()` 配置中是否有 `maxTextSize` 等影响布局的参数。

---

需要的话，你可以提供你的实际 `init` 配置和容器 CSS，我可以帮你进一步排查。