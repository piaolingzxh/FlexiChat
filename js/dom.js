// js/dom.js — DOM 缓存层
// 集中管理所有 DOM 引用，消除 ~100 次 getElementById 调用
// @depends sidebar.html

const DOM = {};

function cacheDOM() {
  // ===== Core Elements =====
  DOM.chatView = document.getElementById('chat-view');
  DOM.settingsView = document.getElementById('settings-view');
  DOM.copyrightView = document.getElementById('copyright-view');
  DOM.assistantFormView = document.getElementById('assistant-form-view');
  DOM.currentAvatar = document.getElementById('current-avatar');
  DOM.currentName = document.getElementById('current-name');
  DOM.messagesContainer = document.getElementById('messages');
  DOM.welcomeScreen = document.getElementById('welcome-screen');
  DOM.userInput = document.getElementById('user-input');
  DOM.sendBtn = document.getElementById('send-btn');
  DOM.systemPromptExpand = document.getElementById('system-prompt-expand');
  DOM.systemPromptFull = document.getElementById('system-prompt-full');
  DOM.togglePromptContentBtn = document.getElementById('toggle-prompt-content-btn');
  DOM.newChatBtn = document.getElementById('new-chat-btn');
  DOM.settingsBtn = document.getElementById('settings-btn');
  DOM.settingsBack = document.getElementById('settings-back');
  DOM.navItems = document.getElementById('nav-items');
  DOM.modelSettingsBtn = document.getElementById('model-settings-btn');
  DOM.copyrightBtn = document.getElementById('copyright-btn');
  DOM.modelSelectorBtn = document.getElementById('model-selector-btn');
  DOM.modelDropdown = document.getElementById('model-dropdown');
  
  // ===== Model Modal =====
  DOM.modelModal = document.getElementById('model-modal');
  DOM.modelModalOverlay = document.getElementById('model-modal-overlay');
  DOM.modelModalTitle = document.getElementById('model-modal-title');
  DOM.modelDisplayNameInput = document.getElementById('model-display-name-input');
  DOM.modelNameInput = document.getElementById('model-name-input');
  DOM.modelUrlInput = document.getElementById('model-url-input');
  DOM.modelKeyInput = document.getElementById('model-key-input');
  DOM.toggleModelKeyVis = document.getElementById('toggle-model-key-vis');
  DOM.saveModelBtn = document.getElementById('save-model-btn');
  DOM.cancelModelModalBtn = document.getElementById('cancel-model-modal-btn');
  DOM.deleteModelBtn = document.getElementById('delete-model-btn');
  DOM.testModelBtn = document.getElementById('test-model-btn');
  DOM.modelTestResult = document.getElementById('model-test-result');
  DOM.modelTokensInput = document.getElementById('model-tokens-input');
  DOM.addModelBtn = document.getElementById('add-model-btn');
  DOM.testAllModelsBtn = document.getElementById('test-all-models-btn');
  DOM.clearModelsBtn = document.getElementById('clear-models-btn');
  DOM.modelListContainer = document.getElementById('model-list');
  DOM.copyrightBack = document.getElementById('copyright-back');
  DOM.exportAssistantsBtn = document.getElementById('export-assistants-btn');
  DOM.importAssistantsInput = document.getElementById('import-assistants-input');
  DOM.clearAssistantsBtn = document.getElementById('clear-assistants-btn');
  DOM.exportModelsBtn = document.getElementById('export-models-btn');
  DOM.importModelsInput = document.getElementById('import-models-input');
  
  // ===== Unified Assistant Form View =====
  DOM.assistantFormTitle = document.getElementById('assistant-form-title');
  DOM.assistantFormBack = document.getElementById('assistant-form-back');
  DOM.formScenario = document.getElementById('form-scenario');
  DOM.formName = document.getElementById('form-name');
  DOM.formIcon = document.getElementById('form-icon');
  DOM.formColor = document.getElementById('form-color');
  DOM.formContent = document.getElementById('form-content');
  DOM.formWelcome = document.getElementById('form-welcome');
  DOM.formModelSelect = document.getElementById('form-model-select');
  DOM.formTestBtn = document.getElementById('form-test-btn');
  DOM.formSaveBtn = document.getElementById('form-save-btn');
  DOM.formCancelBtn = document.getElementById('form-cancel-btn');
  DOM.formDeleteBtn = document.getElementById('form-delete-btn');
  DOM.formTestResult = document.getElementById('form-test-result');
  DOM.formGeneratePromptBtn = document.getElementById('generate-prompt-btn');

  // ===== Image Viewer =====
  DOM.imageViewModal = document.getElementById('image-viewer');
  DOM.imageViewImg = document.getElementById('image-viewer-img');
  DOM.imageViewClose = document.getElementById('image-viewer-close');
  DOM.multiTurnToggle = document.getElementById('multi-turn-toggle');
  DOM.multiTurnMaxRounds = document.getElementById('multi-turn-max-rounds');
  
  // ===== Assistant Selector & Dropdown =====
  DOM.assistantSelectorBtn = document.getElementById('assistant-selector-btn');
  DOM.assistantDropdown = document.getElementById('assistant-dropdown');
  DOM.clearConversationBtn = document.getElementById('clear-conversation-btn');
  
  // ===== Split Container (Draggable Panes) =====
  DOM.splitContainer = document.getElementById('split-container');
  DOM.messagesPane = document.getElementById('messages-pane');
  DOM.controlsPane = document.getElementById('controls-pane');
  DOM.splitHandle = document.getElementById('split-handle');
  
  // ===== Markdown Render Toggle =====
  DOM.markdownRenderToggle = document.getElementById('markdown-render-toggle');

  // ===== File Preview View =====
  DOM.filePreviewView = document.getElementById('file-preview-view');
  DOM.filePreviewBack = document.getElementById('file-preview-back');
  DOM.filePreviewInput = document.getElementById('file-preview-input');
  DOM.fileUploadArea = document.getElementById('file-upload-area');
  DOM.fileNameDisplay = document.getElementById('file-name-display');
  DOM.fileNameText = document.getElementById('file-name-text');
  DOM.fileClearBtn = document.getElementById('file-clear-btn');
  DOM.filePreviewContent = document.getElementById('file-preview-content');
}

// 便捷查询
function $(selector) {
  return document.querySelector(selector);
}

// 便捷方法
function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function toggleClass(el, cls) { el.classList.toggle(cls); }
function setAttrs(el, attrs) { Object.assign(el.attributes, attrs); }
