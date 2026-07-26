// js/ui.js — UI 组件模块
// 职责：视图切换、模态框、图片查看器、加载指示器
// @depends shared.js, dom.js, models.js, assistants.js, messages.js

let formMode = 'new'; // 'new' or 'edit'
let formEditIndex = -1;

/**
 * 视图切换（P2.4.2 简化版）
 */
function switchToView(viewName) {
  const viewMap = {
    chat: DOM.chatView,
    settings: DOM.settingsView,
    copyright: DOM.copyrightView,
    'assistant-form': DOM.assistantFormView,
    'file-preview': DOM.filePreviewView
  };

  // Hide all views
  Object.values(viewMap).forEach(view => {
    if (view) {
      view.classList.remove('active');
      view.classList.add('hidden');
    }
  });

  // Show target view
  const target = viewMap[viewName];
  if (target) {
    target.classList.remove('hidden');
    target.classList.add('active');
  }

  // View-specific initialization
  if (viewName === 'settings') {
    renderModelList();
  }
}

/**
 * 打开图片查看器
 */
function openImageViewer(imageSrc) {
  DOM.imageViewImg.src = imageSrc;
  DOM.imageViewModal.classList.add('visible');
}

/**
 * 关闭图片查看器
 */
function closeImageViewer() {
  DOM.imageViewModal.classList.remove('visible');
  setTimeout(() => { DOM.imageViewImg.src = ''; }, 200);
}

/**
 * 清空聊天
 */
function clearChat() {
  DOM.messagesContainer.innerHTML = '';

  const assistant = assistants[currentAssistantIndex];
  const welcomeText = assistant?.welcome;

  if (welcomeText) {
    appendMessage('ai', welcomeText);
  } else {
    const ws = document.createElement('div');
    ws.className = 'welcome-screen';
    ws.id = 'welcome-screen';
    ws.innerHTML = '<h2>欢迎使用 FlexiChat</h2>' +
      '<p>选择一个助手开始对话</p>';
    DOM.messagesContainer.appendChild(ws);
  }

  messageHistory = [];
  
  // 清空当前助手的累积摘要，避免旧摘要残留导致 raw 窗口错位
  if (conversationSummaries[currentAssistantIndex]) {
    delete conversationSummaries[currentAssistantIndex];
    saveConversationSummaries();
  }
}

/**
 * 显示加载动画（动态创建 loading 气泡）
 */
function showLoading() {
  if (DOM.sendBtn) DOM.sendBtn.disabled = true;
  // 如果已存在（上一次没清理干净），先移除
  const existing = document.getElementById('loading-indicator');
  if (existing) existing.remove();
  // 动态创建 loading 指示器
  const el = document.createElement('div');
  el.id = 'loading-indicator';
  el.className = 'message ai loading-indicator';
  el.innerHTML =
    '<div class="msg-row">' +
      '<div class="msg-avatar">⚡</div>' +
      '<div class="msg-content">' +
        '<div class="loading-text">' +
          '<span class="loading-dot-anim">正在思考</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  DOM.messagesContainer.appendChild(el);
  DOM.messagesContainer.scrollTop = DOM.messagesContainer.scrollHeight;
}

/**
 * 移除加载动画
 */
function removeLoading() {
  if (DOM.sendBtn) DOM.sendBtn.disabled = false;
  const el = document.getElementById('loading-indicator');
  if (el) el.remove();
}

/**
 * 显示表单模式（新建/编辑）
 */
function showFormMode(mode, index) {
  formMode = mode;
  formEditIndex = index;

  if (mode === 'new') {
    DOM.assistantName.value = '';
    DOM.assistantIcon.value = '';
    DOM.assistantColor.value = '';
    DOM.assistantSystemPrompt.value = '';
    DOM.assistantWelcome.value = '';
    DOM.assistantFormTitle.textContent = '新建助手';
    DOM.saveAssistantBtn.textContent = '创建';
  } else {
    const assistant = assistants[index];
    DOM.assistantName.value = assistant.name;
    DOM.assistantIcon.value = assistant.icon;
    DOM.assistantColor.value = assistant.color;
    DOM.assistantSystemPrompt.value = assistant.systemPrompt;
    DOM.assistantWelcome.value = assistant.welcome;
    DOM.assistantFormTitle.textContent = '编辑助手';
    DOM.saveAssistantBtn.textContent = '保存';
  }

  switchToView('assistant-form');
}

/**
 * 重置助手表单
 */
function resetAssistantForm() {
  formMode = 'new';
  formEditIndex = -1;
  DOM.assistantName.value = '';
  DOM.assistantIcon.value = '';
  DOM.assistantColor.value = '';
  DOM.assistantSystemPrompt.value = '';
  DOM.assistantWelcome.value = '';
}
