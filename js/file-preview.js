// js/file-preview.js — 文件预览模块
// 职责：上传 Markdown 文件，渲染显示（复用 markdown-renderer.js 共享管线）
// 支持：Mermaid 图标/代码模式切换、缩放、拖拽、全屏、复制源码
// @depends shared.js, dom.js, markdown-renderer.js

let currentFileName = '';

/**
 * 打开文件预览视图
 */
function openFilePreview() {
  switchToView('file-preview');
}

/**
 * 关闭文件预览（重置状态）
 */
function closeFilePreview() {
  if (DOM.filePreviewContent) {
    DOM.filePreviewContent.innerHTML = '';
    DOM.filePreviewContent.classList.add('hidden');
  }
  if (DOM.fileNameDisplay) {
    DOM.fileNameDisplay.classList.add('hidden');
  }
  if (DOM.fileUploadArea) {
    DOM.fileUploadArea.classList.remove('hidden');
  }
  if (DOM.filePreviewInput) {
    DOM.filePreviewInput.value = '';
  }
  currentFileName = '';
}

/**
 * 处理文件选择/拖拽上传
 * @param {File} file 
 */
function handleFileSelect(file) {
  if (!file) return;
  
  const validExtensions = ['.md', '.markdown', '.txt'];
  const ext = '.' + file.name.split('.').pop().toLowerCase();
  
  if (!validExtensions.includes(ext)) {
    alert('不支持的文件格式，请选择 .md / .markdown / .txt 文件');
    return;
  }
  
  currentFileName = file.name;
  const reader = new FileReader();
  reader.onload = (e) => {
    renderMarkdown(e.target.result, file.name);
  };
  reader.readAsText(file, 'UTF-8');
}

/**
 * 渲染 Markdown 内容 — 使用共享渲染模块
 * @param {string} markdownText 
 * @param {string} fileName 
 */
async function renderMarkdown(markdownText, fileName) {
  // Show file name
  if (DOM.fileNameDisplay) DOM.fileNameDisplay.classList.remove('hidden');
  if (DOM.fileNameText) DOM.fileNameText.textContent = fileName;
  if (DOM.fileUploadArea) DOM.fileUploadArea.classList.add('hidden');
  if (DOM.filePreviewContent) DOM.filePreviewContent.classList.remove('hidden');
  
  if (typeof MarkdownRenderer !== 'undefined' && MarkdownRenderer.getMarkdownRenderEnabled()) {
    // Use shared renderer
    const html = MarkdownRenderer.renderMarkdownHTML(markdownText);
    
    if (DOM.filePreviewContent) {
      DOM.filePreviewContent.innerHTML = html;
      
      // Post-process: copy buttons, mermaid, math
      MarkdownRenderer.addCopyButtonsToCodeBlocks(DOM.filePreviewContent);
      
      setTimeout(() => {
        MarkdownRenderer.postProcessMermaid(DOM.filePreviewContent).then(() => {
          MarkdownRenderer.postProcessMath(DOM.filePreviewContent);
        });
      }, 150);
    }
  } else {
    // Fallback: basic rendering
    let html = escapeHtml(markdownText);
    html = html.replace(/\n/g, '<br>');
    if (typeof DOMPurify !== 'undefined') {
      html = DOMPurify.sanitize(html);
    }
    if (DOM.filePreviewContent) {
      DOM.filePreviewContent.innerHTML = html;
    }
  }
}

/**
 * 绑定文件预览相关事件
 */
function bindFilePreviewEvents() {
  // Back button → return to chat
  if (DOM.filePreviewBack) {
    DOM.filePreviewBack.addEventListener('click', () => switchToView('chat'));
  }
  
  // Clear/close button
  if (DOM.fileClearBtn) {
    DOM.fileClearBtn.addEventListener('click', closeFilePreview);
  }
  
  // File input change
  if (DOM.filePreviewInput) {
    DOM.filePreviewInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      handleFileSelect(file);
    });
  }
  
  // Drag and drop on upload area
  if (DOM.fileUploadArea) {
    DOM.fileUploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      DOM.fileUploadArea.classList.add('drag-over');
    });
    
    DOM.fileUploadArea.addEventListener('dragleave', () => {
      DOM.fileUploadArea.classList.remove('drag-over');
    });
    
    DOM.fileUploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      DOM.fileUploadArea.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      handleFileSelect(file);
    });
  }
}
