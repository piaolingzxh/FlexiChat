要在 Chrome 插件中实现点击 Mermaid 绘图放大，主要有两种方式：**使用成熟的第三方库**（更省心）或**自己编写代码**（更灵活）。

### 📦 方案一：使用第三方库（推荐）

这种方式实现起来最快，功能也最完善，通常都带有缩放、拖拽等能力。

1.  **`mermaid-diagram-pan-zoom`**：这是一个与框架无关的 SDK，专门为 Mermaid 图表添加放大、全屏、复制源码等功能。
    *   **安装**：`npm install mermaid-diagram-pan-zoom svg-pan-zoom`
    *   **使用**：在你的插件脚本中引入并初始化即可。
    ```javascript
    import { init, enhance } from 'mermaid-diagram-pan-zoom';
    import 'mermaid-diagram-pan-zoom/styles/mermaid-enhancements.css';

    // 初始化，containerSelector 替换为你存放 Mermaid 图表的容器
    init({
      containerSelector: '.mermaid', 
      enableExpand: true,      // 开启全屏按钮
      enableZoomControls: true,// 开启缩放控件
      enableWheelZoom: true,   // 开启滚轮缩放
    });

    // 在图表渲染完成后调用，以增强新图表
    enhance();
    ```

2.  **`@mostlylucid/mermaid-enhancements`**：功能类似，提供交互式平移/缩放、全屏灯箱、导出 PNG/SVG 等功能。
    *   **安装**：`npm install @mostlylucid/mermaid-enhancements`
    *   **使用**：
    ```javascript
    import mermaid from 'mermaid';
    import { init } from '@mostlylucid/mermaid-enhancements';
    import '@mostlylucid/mermaid-enhancements/styles.css';

    await init();
    ```

### 🛠️ 方案二：自己动手，丰衣足食

如果不想引入额外库，也可以自己实现一个轻量级的“点击放大”功能。

**核心思路**：点击图表时，在一个全屏遮罩层中展示一个更大的图表副本。

**实现步骤**：

1.  **HTML 结构**：在 `sidebar.html` 中添加一个用于放大的模态框。
    ```html
    <!-- 放大模态框 -->
    <div id="mermaid-modal" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:9999; justify-content:center; align-items:center;">
        <div id="mermaid-modal-content" style="max-width:90%; max-height:90%; overflow:auto; background:#fff; padding:20px; border-radius:8px;">
            <!-- 放大的图表将在这里渲染 -->
        </div>
        <button id="mermaid-modal-close" style="position:absolute; top:20px; right:30px; font-size:40px; color:#fff; background:none; border:none; cursor:pointer;">&times;</button>
    </div>
    ```

2.  **JavaScript 逻辑**：
    *   **渲染与事件绑定**：在渲染 Mermaid 图表后，为图表容器添加点击事件监听。
    *   **打开模态框**：点击时，获取当前图表的 SVG 代码或原始 Mermaid 定义，在模态框内容区重新渲染一份更大的图表，然后显示模态框。
    *   **关闭模态框**：为关闭按钮、模态框背景和 `ESC` 键绑定关闭事件。

### 💡 方案选择建议

*   **追求快速实现和丰富交互**：直接选用 **`mermaid-diagram-pan-zoom`** 这类第三方库，这是最高效的方式。
*   **追求极致轻量和定制化**：参考 **方案二** 的思路自行实现。这种方法更灵活，但需要处理更多细节，如图表重新渲染、样式隔离等。

### ⚠️ Chrome 插件环境注意事项

在 Chrome 插件（Manifest V3）中使用这些方法时，需要注意：

*   **CSP（内容安全策略）**：如果通过 CDN 加载第三方库，需要在 `manifest.json` 的 `content_security_policy` 中配置允许的脚本源。不过 Manifest V3 对远程代码限制较严，**更推荐将库文件下载到本地，通过相对路径引用**。
*   **资源加载**：确保所有 JavaScript 和 CSS 文件都已正确打包进插件，并在 `sidebar.html` 或通过 `import` 正确引用。
*   



