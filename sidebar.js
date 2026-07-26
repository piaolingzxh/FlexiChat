// sidebar.js — 入口文件
// 职责：初始化编排 + 事件分发（所有业务逻辑已拆分到 js/ 模块）

let pendingImageBase64 = null; // 暂存的图片 base64
let resizeTextareaFn = null; // 由 initSplitResize 赋值，供外部调用

document.addEventListener('DOMContentLoaded', async () => {
  // ===== 1. 缓存 DOM 引用 =====
  cacheDOM();

  // ===== 2. 加载会话历史 =====
  loadConversations();

  // ===== 3. 加载助手数据 =====
  await loadAssistants();

  // ===== 4. 加载模型列表 =====
  loadModelList();

  // ===== 5. 绑定全局 UI 事件 =====
  bindUIEvents();

  // ===== 7. 绑定助手表单事件 =====
  bindAssistantFormEvents();

  // ===== 8. 绑定模型弹窗事件 =====
  bindModelModalEvents();

  // ===== 9. 绑定图片查看器事件 =====
  bindImageViewerEvents();

  // ===== 10. 绑定系统提示词面板事件 =====
  bindSystemPromptPanelEvents();

  // ===== 11. 绑定输入框事件 =====
  bindInputEvents();

  // ===== 12. 绑定导入导出事件 =====
  bindImportExportEvents();

  // ===== 13. 绑定文件预览事件 =====
  bindFilePreviewEvents();
  
  // ===== 14. 绑定 Markdown 渲染开关事件 =====
  bindMarkdownRenderToggle();
  
  // Load markdown render setting from storage
  if (typeof MarkdownRenderer !== 'undefined') {
    MarkdownRenderer.loadMarkdownRenderSetting();
  }

  // ===== 15. 加载多轮会话设置 =====
  loadMultiTurnSettings();
  loadConversationSummaries();
  bindMultiTurnEvents();
  
  // ===== 16. 加载压缩模式设置 =====
  loadCompressionMode();
  bindCompressionModeEvents();
  
  console.log('[FlexiChat] 初始化完成');
});

/**
 * 绑定全局 UI 事件
 */
function bindUIEvents() {
  // New Chat
  if (DOM.newChatBtn) {
    DOM.newChatBtn.addEventListener('click', () => {
      messageHistory = [];
      clearChat();
    });
  }

  // Settings button → edit current assistant
  if (DOM.settingsBtn) {
    DOM.settingsBtn.addEventListener('click', () => openAssistantForm('edit', currentAssistantIndex));
  }

  // Settings back → chat
  if (DOM.settingsBack) {
    DOM.settingsBack.addEventListener('click', () => switchToView('chat'));
  }

  // Copyright view
  if (DOM.copyrightBtn) {
    DOM.copyrightBtn.addEventListener('click', () => switchToView('copyright'));
  }
  if (DOM.copyrightBack) {
    DOM.copyrightBack.addEventListener('click', () => switchToView('chat'));
  }

  // Model settings from nav bar
  if (DOM.modelSettingsBtn) {
    DOM.modelSettingsBtn.addEventListener('click', () => switchToView('settings'));
  }

  // Add assistant button → open form
  const addAssistantBtn = document.getElementById('add-assistant-btn');
  if (addAssistantBtn) {
    addAssistantBtn.addEventListener('click', () => openAssistantForm('new'));
  }

  // File preview button → open file preview view
  const filePreviewBtn = document.getElementById('file-preview-btn');
  if (filePreviewBtn) {
    filePreviewBtn.addEventListener('click', openFilePreview);
  }

  // Model selector dropdown toggle
  if (DOM.modelSelectorBtn) {
    DOM.modelSelectorBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = DOM.modelDropdown?.classList.contains('hidden');
      if (DOM.modelDropdown) {
        if (isHidden) {
          DOM.modelDropdown.classList.remove('hidden');
          DOM.modelSelectorBtn.classList.add('active');
        } else {
          DOM.modelDropdown.classList.add('hidden');
          DOM.modelSelectorBtn.classList.remove('active');
        }
      }
    });
  }

  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (DOM.modelDropdown && !DOM.modelDropdown.contains(e.target) && !DOM.modelSelectorBtn?.contains(e.target)) {
      DOM.modelDropdown.classList.add('hidden');
      DOM.modelSelectorBtn?.classList.remove('active');
    }
  });

  // Initial listener attachment after DOM load
  attachModelDropdownListeners();

  // ===== Assistant Selector Dropdown =====
  if (DOM.assistantSelectorBtn) {
    DOM.assistantSelectorBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = DOM.assistantDropdown?.classList.contains('hidden');
      if (DOM.assistantDropdown) {
        if (isHidden) {
          DOM.assistantDropdown.classList.remove('hidden');
        } else {
          DOM.assistantDropdown.classList.add('hidden');
        }
      }
    });
  }

  // Close assistant dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (DOM.assistantDropdown && !DOM.assistantDropdown.contains(e.target) && !DOM.assistantSelectorBtn?.contains(e.target)) {
      DOM.assistantDropdown.classList.add('hidden');
    }
  });

  // Clear conversation button
  if (DOM.clearConversationBtn) {
    DOM.clearConversationBtn.addEventListener('click', () => {
      if (!assistants[currentAssistantIndex]) return;
      if (!confirm('确定要清空当前助手的全部会话吗？')) return;
      delete conversationHistories[currentAssistantIndex];
      saveConversations();
      messageHistory = [];
      clearChat();
    });
  }

  // ===== Split Handle Drag Resize =====
  initSplitResize();
}

/**
 * 初始化分割条拖拽调整大小
 */
function initSplitResize() {
  if (!DOM.splitContainer || !DOM.splitHandle || !DOM.messagesPane || !DOM.controlsPane) return;

  let isDragging = false;
  let initialMessagesHeight = 0;
  let initialCursorY = 0;

  function resizeTextareaFromHeight(controlsHeight) {
    if (!DOM.userInput || !DOM.userInput.parentElement) return;

    // With flex layout, textarea-container (flex: 1) fills remaining space automatically.
    // Just ensure textarea fills its container.
    DOM.userInput.style.height = '100%';
    DOM.userInput.style.overflowY = 'hidden';
  }

  function resizeTextarea() {
    if (!DOM.splitContainer || !DOM.messagesPane) return;

    const containerRect = DOM.splitContainer.getBoundingClientRect();
    const messagesRect = DOM.messagesPane.getBoundingClientRect();

    const handleHeight = DOM.splitHandle ? DOM.splitHandle.offsetHeight : 6;
    // Available controls pane height = container bottom - messages bottom - handle - controls top border (1px)
    const availableControlsHeight = containerRect.bottom - messagesRect.bottom - handleHeight - 1;

    // Explicitly set controls-pane height
    DOM.controlsPane.style.height = availableControlsHeight + 'px';

    resizeTextareaFromHeight(availableControlsHeight);
  }

  // Expose for external toggle
  resizeTextareaFn = resizeTextarea;

  // Initial resize on load
  resizeTextarea();

  DOM.splitHandle.addEventListener('mousedown', (e) => {
    isDragging = true;
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
    // Disable flex on textarea container so inline height takes effect
    if (DOM.userInput && DOM.userInput.parentElement) {
      DOM.userInput.parentElement.classList.add('split-dragging');
    }
    // Capture initial values for delta-based calculation
    initialCursorY = e.clientY;
    initialMessagesHeight = parseInt(DOM.messagesPane.style.height) || DOM.messagesPane.offsetHeight;
    e.preventDefault();
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;

    const handleHeight = DOM.splitHandle.offsetHeight;
    const minMessagesHeight = 100;
    const maxControlsHeight = 80;

    // Delta-based: cursor moved down means messages grow, controls shrink
    const cursorDelta = e.clientY - initialCursorY;
    const newMessagesHeight = Math.min(
      Math.max(initialMessagesHeight + cursorDelta, minMessagesHeight),
      DOM.splitContainer.offsetHeight - handleHeight - minMessagesHeight - maxControlsHeight
    );

    DOM.messagesPane.style.flex = 'none';
    DOM.messagesPane.style.height = newMessagesHeight + 'px';

    // Calculate controls pane height from known container dimensions
    const controlsHeight = DOM.splitContainer.offsetHeight - newMessagesHeight - handleHeight;
    DOM.controlsPane.style.height = controlsHeight + 'px';

    // Resize textarea directly from calculated controls height
    resizeTextareaFromHeight(controlsHeight);
  });

  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      // Restore flex layout
      if (DOM.userInput && DOM.userInput.parentElement) {
        DOM.userInput.parentElement.classList.remove('split-dragging');
      }
    }
  });
}

/**
 * 绑定助手表单事件
 */
function bindAssistantFormEvents() {
  // Back button
  if (DOM.assistantFormBack) {
    DOM.assistantFormBack.addEventListener('click', () => switchToView('chat'));
  }

  // Save button
  if (DOM.formSaveBtn) {
    DOM.formSaveBtn.addEventListener('click', saveAssistant);
  }

  // Cancel button
  if (DOM.formCancelBtn) {
    DOM.formCancelBtn.addEventListener('click', closeAssistantForm);
  }

  // Delete button
  if (DOM.formDeleteBtn) {
    DOM.formDeleteBtn.addEventListener('click', deleteAssistant);
  }

  // Test connection button
  if (DOM.formTestBtn) {
    DOM.formTestBtn.addEventListener('click', testAssistantConnection);
  }

  // Generate prompt button
  if (DOM.formGeneratePromptBtn) {
    DOM.formGeneratePromptBtn.addEventListener('click', generateAssistantPrompt);
  }

  // Double-click current name to edit
  if (DOM.currentName) {
    DOM.currentName.addEventListener('dblclick', () => openAssistantForm('edit', currentAssistantIndex));
  }
}

/**
 * 绑定模型弹窗事件
 */
function bindModelModalEvents() {
  // Add model button
  if (DOM.addModelBtn) {
    DOM.addModelBtn.addEventListener('click', openAddModel);
  }

  // Cancel / close modal
  if (DOM.cancelModelModalBtn) {
    DOM.cancelModelModalBtn.addEventListener('click', closeModelModal);
  }
  if (DOM.modelModalOverlay) {
    DOM.modelModalOverlay.addEventListener('click', closeModelModal);
  }

  // Toggle model key visibility
  if (DOM.toggleModelKeyVis) {
    DOM.toggleModelKeyVis.addEventListener('click', toggleModelKeyVisibility);
  }

  // Save model
  if (DOM.saveModelBtn) {
    DOM.saveModelBtn.addEventListener('click', saveModel);
  }

  // Delete model (from edit modal)
  if (DOM.deleteModelBtn) {
    DOM.deleteModelBtn.addEventListener('click', deleteModelFromEdit);
  }

  // Test model connection
  if (DOM.testModelBtn) {
    DOM.testModelBtn.addEventListener('click', testModelConnection);
  }

  // Clear all models
  if (DOM.clearModelsBtn) {
    DOM.clearModelsBtn.addEventListener('click', clearAllModels);
  }

  // Test all models
  if (DOM.testAllModelsBtn) {
    DOM.testAllModelsBtn.addEventListener('click', testAllModels);
  }
}

/**
 * 绑定图片查看器事件
 */
function bindImageViewerEvents() {
  if (DOM.imageViewClose) {
    DOM.imageViewClose.addEventListener('click', closeImageViewer);
  }

  if (DOM.imageViewModal) {
    DOM.imageViewModal.addEventListener('click', (e) => {
      if (e.target === DOM.imageViewModal) closeImageViewer();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && DOM.imageViewModal?.classList.contains('visible')) {
      closeImageViewer();
    }
  });
}

/**
 * 绑定系统提示词面板事件
 */
function bindSystemPromptPanelEvents() {
  updateSystemPromptPanel();

  if (DOM.togglePromptContentBtn) {
    DOM.togglePromptContentBtn.addEventListener('click', () => {
      const isHidden = DOM.systemPromptFull.classList.contains('hidden');
      DOM.systemPromptFull.classList.toggle('hidden');
      DOM.togglePromptContentBtn.textContent = isHidden ? '折叠' : '展开';
      if (resizeTextareaFn) resizeTextareaFn();
    });
  }
}

/**
 * 绑定输入框事件
 */
function bindInputEvents() {
  // Input change → enable/disable send button, auto-resize
  if (DOM.userInput) {
    DOM.userInput.addEventListener('input', () => {
      DOM.sendBtn.disabled = !DOM.userInput.value.trim();
      autoResizeTextarea();
    });

    // Enter to send, Shift+Enter for newline
    DOM.userInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Image paste (Ctrl+V)
    DOM.userInput.addEventListener('paste', async (e) => {
      const items = e.clipboardData.items;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          e.preventDefault();
          const blob = items[i].getAsFile();
          const reader = new FileReader();
          await new Promise((resolve) => {
            reader.onload = (event) => {
              pendingImageBase64 = event.target.result;
              resolve();
            };
            reader.readAsDataURL(blob);
          });
          
          // Remove any existing preview first
          const existingPreview = document.querySelector('.textarea-container .image-preview');
          if (existingPreview) existingPreview.remove();
          
          // Show compact image preview with delete button
          const imgPreview = document.createElement('div');
          imgPreview.className = 'image-preview-compact';
          
          const thumbImg = document.createElement('img');
          thumbImg.src = pendingImageBase64;
          thumbImg.className = 'image-preview-thumb';
          thumbImg.title = '点击放大查看';
          thumbImg.addEventListener('click', () => openImageViewer(pendingImageBase64));
          
          const previewInfo = document.createElement('span');
          previewInfo.className = 'image-preview-info';
          previewInfo.textContent = DOM.userInput.value.trim() || '请识别图片中的信息';
          
          const deleteBtn = document.createElement('button');
          deleteBtn.className = 'image-preview-delete';
          deleteBtn.textContent = '✕';
          deleteBtn.title = '删除此图片';
          deleteBtn.addEventListener('click', () => {
            pendingImageBase64 = null;
            imgPreview.remove();
            DOM.userInput.focus();
          });
          
          imgPreview.appendChild(thumbImg);
          imgPreview.appendChild(previewInfo);
          imgPreview.appendChild(deleteBtn);
          
          DOM.userInput.parentNode.insertBefore(imgPreview, DOM.userInput.nextSibling);
          
          DOM.sendBtn.disabled = false;
          autoResizeTextarea();
          break;
        }
      }
    });
  }

  // Send button
  if (DOM.sendBtn) {
    DOM.sendBtn.addEventListener('click', sendMessage);
  }
}

/**
 * 绑定导入导出事件
 */
function bindImportExportEvents() {
  if (DOM.exportAssistantsBtn) {
    DOM.exportAssistantsBtn.addEventListener('click', exportAssistantsConfig);
  }

  if (DOM.importAssistantsInput) {
    DOM.importAssistantsInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        importAssistantsConfig(file);
        DOM.importAssistantsInput.value = '';
      }
    });
  }

  if (DOM.clearAssistantsBtn) {
    DOM.clearAssistantsBtn.addEventListener('click', clearAllAssistants);
  }

  // Model import/export
  if (DOM.exportModelsBtn) {
    DOM.exportModelsBtn.addEventListener('click', exportModelsConfig);
  }

  if (DOM.importModelsInput) {
    DOM.importModelsInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        importModelsConfig(file);
        DOM.importModelsInput.value = '';
      }
    });
  }
}

/**
 * 自动调整文本框高度
 */
function autoResizeTextarea() {
  DOM.userInput.style.height = 'auto';
  const newHeight = Math.min(DOM.userInput.scrollHeight, 160);
  DOM.userInput.style.height = newHeight + 'px';
  DOM.userInput.style.overflowY = DOM.userInput.scrollHeight > 160 ? 'auto' : 'hidden';
}

/**
 * 更新系统提示词面板
 */
function updateSystemPromptPanel() {
  if (!DOM.systemPromptExpand) return;
  const assistant = assistants[currentAssistantIndex];
  if (assistant && assistant.systemPrompt) {
    DOM.systemPromptFull.textContent = assistant.systemPrompt;
    DOM.systemPromptFull.classList.remove('hidden');
    DOM.systemPromptExpand.classList.remove('hidden');
    if (DOM.togglePromptContentBtn) DOM.togglePromptContentBtn.textContent = '折叠';
  } else {
    DOM.systemPromptExpand.classList.add('hidden');
  }
}

/**
 * 绑定 Markdown 渲染开关事件
 */
function bindMarkdownRenderToggle() {
  if (!DOM.markdownRenderToggle) return;
  
  // Load saved value
  chrome.storage.local.get([STORAGE_KEYS.MARKDOWN_RENDER_ENABLED], (result) => {
    const enabled = result[STORAGE_KEYS.MARKDOWN_RENDER_ENABLED] !== false;
    DOM.markdownRenderToggle.checked = enabled;
    if (typeof MarkdownRenderer !== 'undefined') {
      MarkdownRenderer.setMarkdownRenderEnabled(enabled);
    }
  });
  
  DOM.markdownRenderToggle.addEventListener('change', () => {
    const enabled = DOM.markdownRenderToggle.checked;
    if (typeof MarkdownRenderer !== 'undefined') {
      MarkdownRenderer.setMarkdownRenderEnabled(enabled);
    }
    // Note: toggle only affects new messages. History is rendered based on
    // the setting at load time. To re-render history, clear chat and start fresh.
    console.log('[FlexiChat] Markdown render toggled:', enabled);
  });
}
