// js/markdown-renderer.js — 共享 Markdown 渲染模块
// 职责：提供统一的 Markdown 解析、代码高亮、Mermaid 图表、KaTeX 数学公式渲染能力
// 被文件预览和消息气泡共用，修改一处同步生效
// @depends libs/marked.min.js, libs/highlight.min.js, libs/katex.min.css, libs/mermaid.min.js

/**
 * 全局开关：是否对 AI 回复进行 Markdown 渲染
 * 默认开启，从 chrome.storage 加载后更新
 */
let MARKDOWN_RENDER_ENABLED = true;
let mermaidInitialized = false;

/**
 * 配置 marked 使用 highlight.js 进行语法高亮
 */
function configureMarked() {
  if (typeof marked === 'undefined' || typeof hljs === 'undefined') {
    console.warn('[MarkdownRenderer] marked or hljs not loaded');
    return false;
  }
  
  marked.setOptions({
    highlight: function(code, lang) {
      if (lang && hljs.getLanguage(lang)) {
        try {
          return hljs.highlight(code, { language: lang }).value;
        } catch (e) {
          // Fall through to auto-detect
        }
      }
      return hljs.highlightAuto(code).value;
    },
    breaks: true,
    gfm: true
  });
  return true;
}

/**
 * 将 Markdown 文本解析为 HTML 字符串
 * @param {string} text - Markdown 原始文本
 * @returns {string} HTML 字符串
 */
function renderMarkdownHTML(text) {
  if (!text) return '';
  
  if (!configureMarked()) {
    // Fallback: basic escape + line breaks
    let html = escapeHtml(text);
    html = html.replace(/\n/g, '<br>');
    return html;
  }
  
  // Protect math delimiters from marked.js
  const mathBlocks = [];
  let counter = 0;
  
  // Save $$...$$ display math
  const displayMathRegex = /\$\$([\s\S]*?)\$\$/g;
  let match;
  while ((match = displayMathRegex.exec(text)) !== null) {
    const placeholder = `%%MATHBLOCK${counter}%%`;
    mathBlocks.push({ placeholder, content: match[0] });
    text = text.replace(match[0], placeholder);
    counter++;
  }
  
  // Save $...$ inline math
  const inlineMathRegex = /\$([^\$\n]+?)\$/g;
  while ((match = inlineMathRegex.exec(text)) !== null) {
    const placeholder = `%%MATHBLOCK${counter}%%`;
    mathBlocks.push({ placeholder, content: match[0] });
    text = text.replace(match[0], placeholder);
    counter++;
  }
  
  const html = marked.parse(text);
  
  // Restore math blocks
  let restoredHtml = html;
  for (const block of mathBlocks) {
    restoredHtml = restoredHtml.replace(block.placeholder, block.content);
  }
  
  // Fix display math ($$...$$) that got wrapped in <p> tags
  restoredHtml = restoredHtml.replace(/<p>\s*(\$\$[\s\S]*?\$\$)\s*<\/p>/g, '<div>$1</div>');
  
  // Handle case where $$ is NOT the only content in <p>
  const inlineDisplayMathRegex = /([\s\S]*?)<p>\s*(\$\$[\s\S]*?\$\$)\s*<\/p>([\s\S]*)/g;
  let fallbackMatch;
  while ((fallbackMatch = inlineDisplayMathRegex.exec(restoredHtml)) !== null) {
    const before = fallbackMatch[1];
    const math = fallbackMatch[2];
    const after = fallbackMatch[3];
    restoredHtml = restoredHtml.replace(
      fallbackMatch[0],
      before + '<div>' + math + '</div>' + after
    );
    inlineDisplayMathRegex.lastIndex = 0;
  }
  
  // Remove empty <p> tags left behind
  restoredHtml = restoredHtml.replace(/<p>\s*<\/p>/g, '');
  
  // Fix inline $...$ inside <p>
  restoredHtml = restoredHtml.replace(/<p>\s*(\$[^\$\n]+?\$)\s*<\/p>/g, '<p><span class="katex-inline">$1</span></p>');
  
  // XSS sanitization with DOMPurify
  if (typeof DOMPurify !== 'undefined') {
    restoredHtml = DOMPurify.sanitize(restoredHtml, {
      ALLOWED_TAGS: ['h1','h2','h3','h4','h5','h6','p','br','strong','em','a','ul','ol','li','pre','code','blockquote','hr','table','thead','tbody','tr','th','td','img','div','span','svg','path','rect','defs','linearGradient','stop','circle','line','polygon','polyline','text','g','mark','small','sub','sup','input','button'],
      ALLOWED_ATTR: ['href','target','src','alt','class','id','style','width','height','viewBox','fill','stroke','stroke-width','d','rx','x1','y1','x2','y2','cx','cy','r','points','data*','title','type','name','checked','disabled','max','min','cols','rows','value','placeholder','xmlns','xml:space','version','preserveAspectRatio','transform','translate','scale','rotate','overflow','clip-rule','fill-rule','font-family','font-size','font-weight','font-style','text-anchor','dominant-baseline','opacity','stop-color','offset','gradientUnits','gradientTransform'],
      ADD_ATTR: ['target'],
      ALLOW_DATA_ATTR: true,
      ADD_TAGS: ['use','clipPath','mask','filter','feGaussianBlur','feOffset','feMerge','feMergeNode']
    });
  }
  
  return restoredHtml;
}

/**
 * 为 DOM 容器中所有代码块添加复制按钮和重新高亮
 * @param {HTMLElement} container 
 */
function addCopyButtonsToCodeBlocks(container) {
  const preBlocks = container.querySelectorAll('pre');
  preBlocks.forEach((pre) => {
    // Skip mermaid code blocks (already handled separately)
    if (pre.querySelector('.mermaid-wrapper')) return;
    
    const code = pre.querySelector('code');
    if (!code || code.classList.contains('language-mermaid')) return;
    
    const rawText = code.textContent;
    const langClass = code.className.match(/language-(\w+)/);
    const langName = langClass ? langClass[1] : '';
    
    // Re-highlight with hljs
    let highlightedCode = rawText;
    if (typeof hljs !== 'undefined') {
      if (langName && hljs.getLanguage(langName)) {
        try {
          const result = hljs.highlight(rawText, { language: langName });
          highlightedCode = result.value;
        } catch (e) {}
      }
      if (highlightedCode === rawText) {
        try {
          const result = hljs.highlightAuto(rawText);
          highlightedCode = result.value;
        } catch (e) {}
      }
    }
    
    // Create wrapper div around <pre>
    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';
    wrapper.style.cssText = 'position: relative; margin: 1em 0; border-radius: 8px; overflow: hidden; background: #1e1e2e !important; border: 1px solid #313244;';
    
    pre.parentElement.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);
    
    // Create header bar
    const header = document.createElement('div');
    header.className = 'code-block-header';
    header.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; background: #313244 !important; border-bottom: 1px solid #45475a; font-size: 12px; color: #cdd6f4;';
    
    // Language label
    const langSpan = document.createElement('span');
    langSpan.textContent = langName || 'text';
    langSpan.style.cssText = 'font-family: monospace; text-transform: lowercase; font-weight: 500;';
    
    // Copy button
    const copyBtn = document.createElement('button');
    copyBtn.textContent = '\uD83D\uDCCB \u590D\u5236';
    copyBtn.className = 'code-copy-btn';
    copyBtn.title = '复制此代码';
    copyBtn.style.cssText = 'padding: 3px 10px; border: 1px solid #45475a; border-radius: 4px; background: #313244 !important; cursor: pointer; font-size: 11px; color: #cdd6f4; transition: all 0.2s; display: flex; align-items: center; gap: 4px;';
    copyBtn.addEventListener('mouseenter', () => {
      copyBtn.style.background = '#45475a';
    });
    copyBtn.addEventListener('mouseleave', () => {
      copyBtn.style.background = '#313244';
    });
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(rawText).then(() => {
        copyBtn.textContent = '\u2705 \u5DF2\u590D\u5236';
        setTimeout(() => {
          copyBtn.textContent = '\uD83D\uDCCB \u590D\u5236';
        }, 2000);
      }).catch(() => {
        copyBtn.textContent = '\u274C \u5931\u8D25';
        setTimeout(() => {
          copyBtn.textContent = '\uD83D\uDCCB \u590D\u5236';
        }, 2000);
      });
    });
    
    header.appendChild(langSpan);
    header.appendChild(copyBtn);
    wrapper.insertBefore(header, pre);
    
    // Update code content with highlighted version
    code.innerHTML = highlightedCode;
  });
}

/**
 * 在 DOM 容器中异步渲染 Mermaid 代码块
 * @param {HTMLElement} container 
 * @returns {Promise<void>}
 */
async function postProcessMermaid(container) {
  if (typeof mermaid === 'undefined') {
    console.warn('[MarkdownRenderer] mermaid library not loaded');
    return;
  }
  
  // Initialize mermaid only once
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      securityLevel: 'loose'
    });
    mermaidInitialized = true;
  }
  
  // Collect mermaid code blocks BEFORE modifying DOM
  const codeBlocks = [];
  container.querySelectorAll('pre').forEach(pre => {
    const code = pre.querySelector('code.language-mermaid, code[class*="language-mermaid"]');
    if (code) {
      codeBlocks.push({ pre, code });
    }
  });
  
  if (codeBlocks.length === 0) return;
  
  console.log(`[MarkdownRenderer] Found ${codeBlocks.length} mermaid block(s), rendering...`);
  
  // Process sequentially to avoid ID conflicts
  for (let i = 0; i < codeBlocks.length; i++) {
    const { pre, code } = codeBlocks[i];
    const rawCode = code.textContent.trim();
    
    const renderId = 'mermaid-render-' + Date.now() + '-' + i;
    
    try {
      const { svg } = await mermaid.render(renderId, rawCode);
      createMermaidWrapper(pre, svg, rawCode);
    } catch (err) {
      console.error(`[MarkdownRenderer] Mermaid render failed for block ${i}:`, err.message);
      // 渲染失败时，复用 createMermaidWrapper，传入错误 SVG + 默认代码视图
      const errorSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="60"><text x="20" y="30" fill="#ff4444" font-size="14">Mermaid渲染失败: ${escapeHtml(err.message)}</text></svg>`;
      createMermaidWrapper(pre, errorSvg, rawCode, true);
    }
  }
}

/**
 * 在 DOM 容器中渲染 KaTeX 数学公式
 * @param {HTMLElement} container 
 */
function postProcessMath(container) {
  if (typeof renderMathInElement === 'undefined') {
    console.warn('[MarkdownRenderer] KaTeX not loaded');
    return;
  }
  
  renderMathInElement(container, {
    delimiters: [
      {left: '$$', right: '$$', display: true},
      {left: '$', right: '$', display: false},
      {left: '\\(', right: '\\)', display: false},
      {left: '\\[', right: '\\]', display: true}
    ],
    throwOnError: false
  });
}

/**
 * 创建 Mermaid 图表包装器（含工具栏）
 * @param {HTMLElement} oldElement - 要被替换的原始元素
 * @param {string} svg - 渲染后的 SVG 字符串
 * @param {string} rawCode - 原始 mermaid 代码
 * @param {boolean} [startInCodeView=false] - 是否默认显示代码视图
 */
function createMermaidWrapper(oldElement, svg, rawCode, startInCodeView) {
  const wrapper = document.createElement('div');
  wrapper.className = 'mermaid-wrapper';
  wrapper.style.cssText = 'margin: 1em 0; border-radius: 8px; overflow: hidden; border: 1px solid var(--main-border); background: var(--main-bg);';
  
  // ===== Toolbar =====
  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display: flex; gap: 6px; padding: 8px 12px; background: #f5f5f5; border-bottom: 1px solid var(--main-border); flex-wrap: wrap; align-items: center;';
  
  const iconBtn = createToolbarButton('📊 图表', '#6366f1', 'white');
  const codeBtn = createToolbarButton('📝 代码');
  const zoomInBtn = createToolbarButton('➕');
  const zoomOutBtn = createToolbarButton('➖');
  const resetZoomBtn = createToolbarButton('↺');
  const fullscreenBtn = createToolbarButton('⛶ 全屏');
  const copyBtn = createToolbarButton('📋 复制');
  
  fullscreenBtn.style.marginLeft = 'auto';
  
  toolbar.appendChild(iconBtn);
  toolbar.appendChild(codeBtn);
  toolbar.appendChild(zoomInBtn);
  toolbar.appendChild(zoomOutBtn);
  toolbar.appendChild(resetZoomBtn);
  toolbar.appendChild(fullscreenBtn);
  toolbar.appendChild(copyBtn);
  
  // ===== Chart View =====
  const chartView = document.createElement('div');
  chartView.className = 'mermaid-chart-view';
  chartView.style.cssText = 'padding: 12px; min-height: 80px; overflow: auto; display: flex; justify-content: center;';
  
  // ===== Code View =====
  const codeView = document.createElement('div');
  codeView.className = 'mermaid-code-view';
  codeView.style.cssText = 'display: none; padding: 12px; background: #1e1e1e; color: #d4d4d4; font-family: monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; max-height: 400px; overflow: auto;';
  codeView.textContent = rawCode;
  
  wrapper.appendChild(toolbar);
  wrapper.appendChild(chartView);
  wrapper.appendChild(codeView);
  
  // Insert wrapper before the old element, then remove old element
  oldElement.parentElement.insertBefore(wrapper, oldElement);
  oldElement.remove();
  
  // ===== Interactivity =====
  initMermaidInteractions(chartView, codeView, svg, rawCode, iconBtn, codeBtn, zoomInBtn, zoomOutBtn, resetZoomBtn, fullscreenBtn, copyBtn);
  
  // 如果指定默认显示代码视图（如渲染失败场景），覆盖初始状态
  if (startInCodeView) {
    chartView.style.display = 'none';
    codeView.style.display = 'block';
    iconBtn.style.background = 'white';
    iconBtn.style.color = 'inherit';
    codeBtn.style.background = '#6366f1';
    codeBtn.style.color = 'white';
    wrapper.style.border = '1px solid #ff4444';
  }
}

/**
 * 创建工具栏按钮
 */
function createToolbarButton(text, bg, color) {
  const btn = document.createElement('button');
  btn.textContent = text;
  btn.style.cssText = 'padding: 4px 10px; border: 1px solid var(--sidebar-border, #e2e8f0); border-radius: 4px; background: ' + (bg || 'white') + '; color: ' + (color || 'inherit') + '; cursor: pointer; font-size: 12px; transition: all 0.2s;';
  return btn;
}

/**
 * 初始化 Mermaid 交互功能（缩放、拖拽、全屏、复制、视图切换）
 */
function initMermaidInteractions(chartView, codeView, svg, rawCode, iconBtn, codeBtn, zoomInBtn, zoomOutBtn, resetZoomBtn, fullscreenBtn, copyBtn) {
  let scale = 1;
  let translateX = 0;
  let translateY = 0;
  let isDragging = false;
  let startX, startY;
  
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, 'image/svg+xml');
  const svgEl = doc.documentElement;
  
  function applyTransform() {
    svgEl.setAttribute('transform', `translate(${translateX}, ${translateY}) scale(${scale})`);
  }
  
  zoomInBtn.addEventListener('click', () => {
    scale = Math.min(scale * 1.2, 5);
    applyTransform();
  });
  
  zoomOutBtn.addEventListener('click', () => {
    scale = Math.max(scale / 1.2, 0.2);
    applyTransform();
  });
  
  resetZoomBtn.addEventListener('click', () => {
    scale = 1;
    translateX = 0;
    translateY = 0;
    applyTransform();
  });
  
  chartView.addEventListener('mousedown', (e) => {
    if (e.button === 0 && e.target === svgEl) {
      isDragging = true;
      startX = e.clientX - translateX;
      startY = e.clientY - translateY;
      e.preventDefault();
    }
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    translateX = e.clientX - startX;
    translateY = e.clientY - startY;
    applyTransform();
  });
  
  document.addEventListener('mouseup', () => {
    isDragging = false;
  });
  
  chartView.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      scale = Math.min(scale * 1.1, 5);
    } else {
      scale = Math.max(scale / 1.1, 0.2);
    }
    applyTransform();
  }, { passive: false });
  
  chartView.innerHTML = '';
  chartView.appendChild(svgEl);
  applyTransform();
  
  // ===== 全屏功能：使用浏览器原生 Fullscreen API =====
  fullscreenBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    console.log('[MermaidFullscreen] Button clicked!');
    try {
      toggleMermaidFullscreen(svgEl, chartView);
    } catch (err) {
      console.error('[MermaidFullscreen] Error:', err);
    }
  });
  
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(rawCode).then(() => {
      copyBtn.textContent = '\u2705 \u5DF2\u590D\u5236';
      setTimeout(() => { copyBtn.textContent = '\uD83D\uDCCB \u590D\u5236'; }, 2000);
    }).catch(() => {
      copyBtn.textContent = '\u274C \u5931\u8D25';
      setTimeout(() => { copyBtn.textContent = '\uD83D\uDCCB \u590D\u5236'; }, 2000);
    });
  });
  
  iconBtn.addEventListener('click', () => {
    chartView.style.display = 'flex';
    codeView.style.display = 'none';
    iconBtn.style.background = '#6366f1';
    iconBtn.style.color = 'white';
    codeBtn.style.background = 'white';
    codeBtn.style.color = 'inherit';
  });
  
  codeBtn.addEventListener('click', () => {
    chartView.style.display = 'none';
    codeView.style.display = 'block';
    codeBtn.style.background = '#6366f1';
    codeBtn.style.color = 'white';
    iconBtn.style.background = 'white';
    iconBtn.style.color = 'inherit';
  });
}

/**
 * 切换 Mermaid 全屏 — 自定义覆盖层方案（兼容 Chrome 扩展侧边栏）
 */
function toggleMermaidFullscreen(svgEl, chartView) {
  if (!chartView) return;

  // 如果已经在全屏覆盖层中，则退出
  const existingOverlay = document.getElementById('mermaid-fs-overlay');
  if (existingOverlay) {
    cleanupCustomFullscreen(existingOverlay, chartView);
    return;
  }

  console.log('[MermaidFS] Creating fullscreen overlay...');

  // 保存原始样式
  const originalStyles = {
    display: chartView.style.display,
    background: chartView.style.background,
    alignItems: chartView.style.alignItems,
    justifyContent: chartView.style.justifyContent,
    padding: chartView.style.padding,
    overflow: chartView.style.overflow
  };

  // 创建覆盖层
  const overlay = document.createElement('div');
  overlay.id = 'mermaid-fs-overlay';
  overlay.className = 'mermaid-fs-overlay';

  // 关闭按钮
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕ 退出全屏';
  closeBtn.className = 'mermaid-fs-close-btn';
  closeBtn.addEventListener('click', () => cleanupCustomFullscreen(overlay, chartView));
  overlay.appendChild(closeBtn);

  // ===== 缩放控制栏 =====
  let fsScale = 1;
  let fsTranslateX = 0;
  let fsTranslateY = 0;
  let isFsDragging = false;
  let fsStartX, fsStartY;

  function applyFsTransform() {
    svgEl.setAttribute('transform', `translate(${fsTranslateX}, ${fsTranslateY}) scale(${fsScale})`);
  }

  const fsToolbar = document.createElement('div');
  fsToolbar.className = 'mermaid-fs-toolbar';

  const fsZoomInBtn = document.createElement('button');
  fsZoomInBtn.textContent = '+';
  fsZoomInBtn.style.cssText = 'padding:6px 12px;background:#6366f1;color:white;border:none;border-radius:4px;cursor:pointer;font-size:14px;';
  fsZoomInBtn.addEventListener('click', () => {
    fsScale = Math.min(fsScale * 1.2, 5);
    applyFsTransform();
  });

  const fsZoomOutBtn = document.createElement('button');
  fsZoomOutBtn.textContent = '−';
  fsZoomOutBtn.style.cssText = 'padding:6px 12px;background:#6366f1;color:white;border:none;border-radius:4px;cursor:pointer;font-size:14px;';
  fsZoomOutBtn.addEventListener('click', () => {
    fsScale = Math.max(fsScale / 1.2, 0.2);
    applyFsTransform();
  });

  const fsResetBtn = document.createElement('button');
  fsResetBtn.textContent = '↺';
  fsResetBtn.style.cssText = 'padding:6px 12px;background:#6366f1;color:white;border:none;border-radius:4px;cursor:pointer;font-size:14px;';
  fsResetBtn.addEventListener('click', () => {
    fsScale = 1;
    fsTranslateX = 0;
    fsTranslateY = 0;
    applyFsTransform();
  });

  fsToolbar.appendChild(fsZoomInBtn);
  fsToolbar.appendChild(fsZoomOutBtn);
  fsToolbar.appendChild(fsResetBtn);
  overlay.appendChild(fsToolbar);

  // 内容容器
  const contentContainer = document.createElement('div');
  contentContainer.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%;height:100%;';
  overlay.appendChild(contentContainer);

  // ===== 全屏模式下的拖拽 + 滚轮缩放 =====
  contentContainer.addEventListener('mousedown', (e) => {
    if (e.button === 0 && e.target === svgEl) {
      isFsDragging = true;
      fsStartX = e.clientX - fsTranslateX;
      fsStartY = e.clientY - fsTranslateY;
      e.preventDefault();
    }
  });

  document.addEventListener('mousemove', (e) => {
    if (!isFsDragging) return;
    fsTranslateX = e.clientX - fsStartX;
    fsTranslateY = e.clientY - fsStartY;
    applyFsTransform();
  });

  document.addEventListener('mouseup', () => {
    isFsDragging = false;
  });

  contentContainer.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      fsScale = Math.min(fsScale * 1.1, 5);
    } else {
      fsScale = Math.max(fsScale / 1.1, 0.2);
    }
    applyFsTransform();
  }, { passive: false });

  // 将 SVG 移动到覆盖层中
  contentContainer.appendChild(svgEl);
  svgEl.style.maxWidth = '100%';
  svgEl.style.maxHeight = 'calc(100vh - 60px)';
  svgEl.style.width = 'auto';
  svgEl.style.height = 'auto';

  // 隐藏原图表视图
  chartView.style.display = 'none';

  document.body.appendChild(overlay);

  // ESC 键退出
  function handleEscKey(e) {
    if (e.key === 'Escape') {
      cleanupCustomFullscreen(overlay, chartView);
    }
  }
  document.addEventListener('keydown', handleEscKey);

  // 保存清理引用
  overlay._fsCleanup = { chartView, originalStyles, handleEscKey };
}

/**
 * 清理自定义全屏覆盖层
 */
function cleanupCustomFullscreen(overlay, chartView) {
  if (!overlay || !chartView) return;

  const svgEl = overlay.querySelector('svg') || chartView.querySelector('svg');
  if (!svgEl) return;

  // 恢复原图表视图样式
  Object.assign(chartView.style, overlay._fsCleanup.originalStyles);

  // 清除 SVG 全屏样式
  svgEl.style.removeProperty('max-width');
  svgEl.style.removeProperty('max-height');
  svgEl.style.removeProperty('width');
  svgEl.style.removeProperty('height');

  // 将 SVG 移回原容器
  if (svgEl.parentElement && svgEl.parentElement !== chartView) {
    chartView.appendChild(svgEl);
  }

  // 移除覆盖层
  overlay.remove();

  // 移除事件监听
  if (overlay._fsCleanup && overlay._fsCleanup.handleEscKey) {
    document.removeEventListener('keydown', overlay._fsCleanup.handleEscKey);
  }

  console.log('[MermaidFS] Cleaned up');
}

/**
 * 获取全局 Markdown 渲染开关状态
 */
function getMarkdownRenderEnabled() {
  return MARKDOWN_RENDER_ENABLED;
}

/**
 * 设置全局 Markdown 渲染开关
 * @param {boolean} enabled 
 */
function setMarkdownRenderEnabled(enabled) {
  MARKDOWN_RENDER_ENABLED = enabled;
  chrome.storage.local.set({ [STORAGE_KEYS.MARKDOWN_RENDER_ENABLED]: enabled });
}

/**
 * 从 storage 加载开关状态
 */
function loadMarkdownRenderSetting() {
  chrome.storage.local.get([STORAGE_KEYS.MARKDOWN_RENDER_ENABLED], (result) => {
    MARKDOWN_RENDER_ENABLED = result[STORAGE_KEYS.MARKDOWN_RENDER_ENABLED] !== false;
    console.log('[MarkdownRenderer] Render enabled:', MARKDOWN_RENDER_ENABLED);
  });
}

// 模块导出（通过 window 全局对象）
window.MarkdownRenderer = {
  renderMarkdownHTML,
  addCopyButtonsToCodeBlocks,
  postProcessMermaid,
  postProcessMath,
  getMarkdownRenderEnabled,
  setMarkdownRenderEnabled,
  loadMarkdownRenderSetting
};
