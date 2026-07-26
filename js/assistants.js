// js/assistants.js — 助手管理模块
// 职责：助手列表管理、导航渲染、表单操作、导入导出
// @depends shared.js, dom.js, models.js, messages.js, ui.js

const ASSISTANT_ICONS = ['🤖', '💻', '🌐', '✍️', '📊', '🎨', '🔬', '📝', '🧠', '⚡'];
const ASSISTANT_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981',
  '#06b6d4', '#ef4444', '#3b82f6', '#84cc16', '#f97316'
];

let assistants = [];
let currentAssistantIndex = 0;

/**
 * 从 storage 读取助手列表
 */
async function loadAssistants() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEYS.ASSISTANTS, STORAGE_KEYS.CURRENT_ASSISTANT], (result) => {
      if (result[STORAGE_KEYS.ASSISTANTS] && result[STORAGE_KEYS.ASSISTANTS].length > 0) {
        assistants = result[STORAGE_KEYS.ASSISTANTS];
        finishLoad();
      } else {
        // 默认 3 个助手 — 从 JSON 文件加载
        fetch(chrome.runtime.getURL('data/default-assistants.json'))
          .then(r => r.json())
          .then(defaults => {
            assistants = defaults;
            finishLoad();
          })
          .catch(() => {
            // Fallback: empty list
            assistants = [];
            finishLoad();
          });
      }

      function finishLoad() {
        if (result[STORAGE_KEYS.CURRENT_ASSISTANT] !== undefined) {
          currentAssistantIndex = result[STORAGE_KEYS.CURRENT_ASSISTANT];
        }
        if (currentAssistantIndex >= assistants.length) currentAssistantIndex = 0;
        renderNavItems();
        updateCurrentAssistantDisplay();
        updateSystemPromptPanel();
        resolve();
      }
    });
  });
}

/**
 * 写入 storage
 */
function saveAssistants() {
  chrome.storage.local.set({ [STORAGE_KEYS.ASSISTANTS]: assistants, [STORAGE_KEYS.CURRENT_ASSISTANT]: currentAssistantIndex });
}

/**
 * 渲染右侧导航项
 */
function renderNavItems() {
  if (!DOM.navItems) return;
  DOM.navItems.innerHTML = '';
  assistants.forEach((assistant, index) => {
    const item = document.createElement('div');
    item.className = 'nav-item' + (index === currentAssistantIndex ? ' active' : '');
    item.dataset.index = index;
    item.title = assistant.name;

    const icon = document.createElement('div');
    icon.className = 'nav-icon';
    icon.textContent = assistant.icon || '⚡';

    const label = document.createElement('div');
    label.className = 'nav-label';
    label.textContent = assistant.name.substring(0, 4);

    item.appendChild(icon);
    item.appendChild(label);

    // Click to select assistant
    item.addEventListener('click', () => {
      selectAssistant(index);
    });

    // Right click to edit assistant
    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openAssistantForm('edit', index);
    });

    DOM.navItems.appendChild(item);
  });
}

/**
 * 切换助手
 */
function selectAssistant(index) {
  currentAssistantIndex = index;
  // 切换助手时同步模型下拉框为助手的默认模型
  const assistant = assistants[index];
  if (assistant && assistant.modelId) {
    selectedModelId = assistant.modelId;
    populateModelSelector();
  }
  saveAssistants();
  renderNavItems();
  updateCurrentAssistantDisplay();
  loadAssistantHistory();
  switchToView('chat');
}

/**
 * 渲染当前助手显示
 */
function updateCurrentAssistantDisplay() {
  const assistant = assistants[currentAssistantIndex];
  if (!assistant) return;
  const icon = assistant.icon || '⚡';
  const color = assistant.color || '#6366f1';
  DOM.currentAvatar.textContent = icon;
  DOM.currentAvatar.style.background = color + '20';
  DOM.currentAvatar.style.color = color;
  DOM.currentName.textContent = assistant.name;
  renderAssistantDropdown();
  updateSystemPromptPanel();
}

/**
 * 渲染助手下拉列表
 */
function renderAssistantDropdown() {
  if (!DOM.assistantDropdown) return;
  DOM.assistantDropdown.innerHTML = '';
  assistants.forEach((assistant, index) => {
    const li = document.createElement('li');
    li.className = 'assistant-dropdown-item' + (index === currentAssistantIndex ? ' active' : '');
    
    const avatar = document.createElement('span');
    avatar.className = 'assistant-avatar';
    avatar.textContent = assistant.icon || '⚡';
    
    const label = document.createElement('span');
    label.textContent = assistant.name;
    
    li.appendChild(avatar);
    li.appendChild(label);
    
    li.addEventListener('click', () => {
      selectAssistant(index);
      if (DOM.assistantDropdown) {
        DOM.assistantDropdown.classList.add('hidden');
      }
    });
    
    DOM.assistantDropdown.appendChild(li);
  });
}

/**
 * 打开统一助手表单
 */
function openAssistantForm(mode, index) {
  formMode = mode;
  formEditIndex = index;
  
  // Reset form
  DOM.formScenario.value = '';
  DOM.formName.value = '';
  DOM.formIcon.value = '';
  DOM.formColor.value = '#6366f1';
  DOM.formContent.value = '';
  DOM.formWelcome.value = '';
  DOM.formModelSelect.innerHTML = '<option value="">未绑定模型</option>';
  modelList.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.displayName || m.name;
    DOM.formModelSelect.appendChild(opt);
  });
  DOM.formTestResult.classList.add('hidden');
  DOM.formTestResult.textContent = '';
  DOM.formDeleteBtn.style.display = 'none';
  
  if (mode === 'edit' && index >= 0) {
    const assistant = assistants[index];
    DOM.assistantFormTitle.textContent = '编辑助手';
    DOM.formName.value = assistant.name;
    DOM.formIcon.value = assistant.icon || '';
    DOM.formColor.value = assistant.color || '#6366f1';
    DOM.formScenario.value = assistant.scenario || '';
    DOM.formContent.value = assistant.systemPrompt || '';
    DOM.formWelcome.value = assistant.welcome || '';
    DOM.formModelSelect.value = assistant.modelId || '';
    DOM.formDeleteBtn.style.display = '';
  } else {
    DOM.assistantFormTitle.textContent = '新建助手';
  }
  
  switchToView('assistant-form');
}

/**
 * 关闭助手表单
 */
function closeAssistantForm() {
  switchToView('chat');
}

/**
 * 保存助手
 */
function saveAssistant() {
  const name = DOM.formName.value.trim();
  if (!name) {
    DOM.formName.style.borderColor = '#ef4444';
    setTimeout(() => { DOM.formName.style.borderColor = ''; }, 2000);
    return;
  }
  
  const icon = DOM.formIcon.value.trim() || ASSISTANT_ICONS[assistants.length % ASSISTANT_ICONS.length];
  const color = DOM.formColor.value || ASSISTANT_COLORS[assistants.length % ASSISTANT_COLORS.length];
  const selectedModelId = DOM.formModelSelect.value;
  
  const data = {
    name: name,
    systemPrompt: DOM.formContent.value.trim(),
    welcome: DOM.formWelcome.value.trim(),
    icon: icon,
    color: color,
    scenario: DOM.formScenario.value.trim(),
    modelId: selectedModelId || ''
  };
  
  if (formMode === 'edit' && formEditIndex >= 0) {
    assistants[formEditIndex] = data;
  } else {
    assistants.push(data);
    currentAssistantIndex = assistants.length - 1;
  }
  
  saveAssistants();
  renderNavItems();
  updateCurrentAssistantDisplay();
  updateSystemPromptPanel();
  clearChat();
  switchToView('chat');
}

/**
 * 删除助手
 */
function deleteAssistant() {
  if (formMode !== 'edit' || formEditIndex < 0) return;
  if (assistants.length <= 1) {
    showStatus('至少保留一个助手', 'error');
    return;
  }
  if (confirm('确定要删除这个助手吗？')) {
    assistants.splice(formEditIndex, 1);
    if (currentAssistantIndex >= assistants.length) currentAssistantIndex = assistants.length - 1;
    saveAssistants();
    renderNavItems();
    updateCurrentAssistantDisplay();
    updateSystemPromptPanel();
    clearChat();
    switchToView('chat');
  }
}

/**
 * 测试连接（从助手表单）
 */
async function testAssistantConnection() {
  const selectedModelId = DOM.formModelSelect.value;
  let modelConfig;
  if (selectedModelId) {
    modelConfig = modelList.find(m => m.id === selectedModelId);
  }
  if (!modelConfig) {
    modelConfig = getSelectedModel();
  }
  
  const baseUrl = modelConfig?.baseUrl || '';
  const apiKey = modelConfig?.apiKey || '';
  const modelName = modelConfig?.modelName || '';
  
  if (!modelName || !baseUrl) {
    alert('请选择模型并填写API地址');
    return;
  }
  
  DOM.formTestBtn.disabled = true;
  DOM.formTestBtn.textContent = '测试中...';
  DOM.formTestResult.classList.remove('hidden');
  DOM.formTestResult.textContent = '正在发送测试请求...';
  DOM.formTestResult.style.color = '#6b7280';
  
  await testConnection(baseUrl, apiKey, modelName, DOM.formTestResult);
  
  DOM.formTestBtn.disabled = false;
  DOM.formTestBtn.textContent = '测试';
}

/**
 * 生成提示词（从助手表单）
 */
async function generateAssistantPrompt() {
  const scenario = DOM.formScenario?.value.trim();
  if (!scenario) {
    alert('请先填写场景说明');
    return;
  }

  DOM.formGeneratePromptBtn.disabled = true;
  DOM.formGeneratePromptBtn.textContent = '生成中...';

  let modelConfig;
  const selectedModelId = DOM.formModelSelect.value;
  if (selectedModelId) {
    modelConfig = modelList.find(m => m.id === selectedModelId);
  }
  if (!modelConfig) {
    modelConfig = getSelectedModel();
  }

  const baseUrl = modelConfig?.baseUrl || '';
  const apiKey = modelConfig?.apiKey || '';
  const modelName = modelConfig?.modelName || '';

  if (!modelName || !baseUrl) {
    alert('请先配置大模型');
    DOM.formGeneratePromptBtn.disabled = false;
    DOM.formGeneratePromptBtn.textContent = '✨ 生成提示词';
    return;
  }

  try {
    await generatePrompt(scenario, baseUrl, apiKey, modelName, DOM.formContent);
  } catch (err) {
    alert('生成失败：' + err.message);
  } finally {
    DOM.formGeneratePromptBtn.disabled = false;
    DOM.formGeneratePromptBtn.textContent = '✨ 生成提示词';
  }
}

/**
 * 导出助手配置（不含大模型）
 */
function exportAssistantsConfig() {
  const config = {
    configType: 'assistant_config',
    assistants: assistants.map(a => ({
      name: a.name,
      icon: a.icon,
      color: a.color,
      systemPrompt: a.systemPrompt || '',
      welcome: a.welcome || '',
      scenario: a.scenario || ''
    }))
  };
  const json = JSON.stringify(config, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'flexichat_assistants_' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert('导出成功，共 ' + config.assistants.length + ' 个助手配置');
}

/**
 * 导入助手配置（按名称匹配：存在则覆盖，不存在则新建）
 */
function importAssistantsConfig(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      
      // 校验配置类型
      if (!imported.configType && Array.isArray(imported)) {
        alert('导入失败：旧版配置文件格式，缺少 configType 标记，请重新导出后再导入');
        return;
      }
      if (imported.configType !== 'assistant_config') {
        alert('导入失败：配置类型不匹配，请选择助手配置文件导入');
        return;
      }
      
      const list = imported.assistants || imported;
      if (!Array.isArray(list)) {
        alert('导入失败：文件格式不正确，期望一个数组');
        return;
      }
      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      for (const item of list) {
        if (!item.name || !item.name.trim()) {
          skippedCount++;
          continue;
        }
        const existingIndex = assistants.findIndex(a => a.name === item.name);
        const assistantData = {
          name: item.name.trim(),
          icon: item.icon || '🤖',
          color: item.color || '#6366f1',
          systemPrompt: item.systemPrompt || '',
          welcome: item.welcome || '',
          scenario: item.scenario || ''
        };
        if (existingIndex >= 0) {
          // 覆盖已有助手
          assistants[existingIndex] = assistantData;
          updatedCount++;
        } else {
          // 新建助手
          assistants.push(assistantData);
          addedCount++;
        }
      }
      saveAssistants();
      renderNavItems();
      updateCurrentAssistantDisplay();
      updateSystemPromptPanel();
      clearChat();
      switchToView('chat');
      let parts = [];
      if (addedCount > 0) parts.push('新增 ' + addedCount + ' 个');
      if (updatedCount > 0) parts.push('更新 ' + updatedCount + ' 个');
      if (skippedCount > 0) parts.push('跳过 ' + skippedCount + ' 条无效数据');
      alert('导入成功：' + parts.join('，'));
    } catch (err) {
      alert('导入失败：无法解析JSON文件 — ' + err.message);
    }
  };
  reader.readAsText(file);
}

/**
 * 清空所有助手（完全清空，不保留默认）
 */
function clearAllAssistants() {
  const count = assistants.length;
  if (count === 0) {
    showStatus('没有可删除的助手', 'info');
    return;
  }
  if (!confirm('确定要清空全部 ' + count + ' 个助手吗？此操作不可撤销！')) return;

  assistants = [];
  currentAssistantIndex = 0;
  saveAssistants();
  renderNavItems();
  updateCurrentAssistantDisplay();
  updateSystemPromptPanel();
  clearChat();
  switchToView('chat');
  showStatus('已清空所有助手', 'success');
}
