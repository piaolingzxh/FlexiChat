// js/models.js — 模型管理模块
// 职责：加载、保存、增删改查模型配置，渲染下拉菜单和设置页列表
// @depends shared.js, dom.js

let modelList = [];
let selectedModelId = '';

/**
 * 从 storage 读取模型列表
 */
function loadModelList() {
  chrome.storage.local.get([STORAGE_KEYS.MODELS, STORAGE_KEYS.SELECTED_MODEL], (result) => {
    if (result[STORAGE_KEYS.MODELS] && result[STORAGE_KEYS.MODELS].length > 0) {
      modelList = result[STORAGE_KEYS.MODELS];
    } else {
      modelList = [];
    }
    selectedModelId = result[STORAGE_KEYS.SELECTED_MODEL] || '';
    console.log('[DEBUG] loadModelList: models=', modelList.map(m => m.displayName), 'selectedId=', selectedModelId);
    populateModelSelector();
  });
}

/**
 * 写入 storage
 */
function saveModelList() {
  chrome.storage.local.set({ [STORAGE_KEYS.MODELS]: modelList });
}

/**
 * 选择模型
 */
function selectModel(id) {
  console.log('[DEBUG] selectModel called with id:', id);
  selectedModelId = id;
  chrome.storage.local.set({ [STORAGE_KEYS.SELECTED_MODEL]: id }, () => {
    populateModelSelector();
  });
}

/**
 * 获取当前选中模型
 */
function getSelectedModel() {
  return modelList.find(m => m.id === selectedModelId) || modelList[0];
}

/**
 * 更新发送栏下拉菜单
 */
function populateModelSelector() {
  if (!DOM.modelSelectorBtn || !DOM.modelDropdown) return;
  
  const selected = getSelectedModel();
  const textEl = DOM.modelSelectorBtn.querySelector('.model-selector-text');
  if (textEl && selected) {
    textEl.textContent = selected.displayName;
  }
  
  // 从 modelList 生成下拉项
  DOM.modelDropdown.innerHTML = '';
  modelList.forEach(m => {
    const li = document.createElement('li');
    li.className = 'model-dropdown-item';
    li.dataset.model = m.id;
    
    if (m.id === selectedModelId) {
      li.classList.add('selected');
    }
    
    const iconSpan = document.createElement('span');
    iconSpan.className = 'model-item-icon';
    iconSpan.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none"><rect width="16" height="16" rx="8" fill="#6366f1"/></svg>';
    
    const nameSpan = document.createElement('span');
    nameSpan.className = 'model-item-name';
    nameSpan.textContent = m.displayName;
    
    li.appendChild(iconSpan);
    li.appendChild(nameSpan);
    DOM.modelDropdown.appendChild(li);
  });
  
  attachModelDropdownListeners();
}

/**
 * 渲染设置页模型列表
 */
function renderModelList() {
  if (!DOM.modelListContainer) return;
  DOM.modelListContainer.innerHTML = '';
  
  if (modelList.length === 0) {
    DOM.modelListContainer.innerHTML = '<p style="text-align:center;color:var(--main-muted);padding:20px;">暂无模型配置</p>';
    return;
  }

  modelList.forEach((m, index) => {
    const item = document.createElement('div');
    item.className = 'model-item';
    item.dataset.index = index;
    
    const info = document.createElement('div');
    info.className = 'model-item-info';
    
    const nameRow = document.createElement('div');
    nameRow.className = 'model-item-name-row';
    
    const nameEl = document.createElement('span');
    nameEl.className = 'model-item-name';
    nameEl.textContent = m.displayName;
    
    const latencyEl = document.createElement('span');
    latencyEl.className = 'model-item-latency';
    latencyEl.id = 'latency-' + index;
    if (m.latencyMs !== undefined && m.latencyMs !== null) {
      latencyEl.textContent = m.latencyMs < 0 ? '❌ ' + (-m.latencyMs) + 'ms' : '✅ ' + m.latencyMs + 'ms';
      latencyEl.className = 'model-item-latency ' + (m.latencyMs < 0 ? 'error' : 'success');
      if (m.latencyMs < 0 && m.latencyError) {
        latencyEl.title = m.latencyError;
      }
    }
    
    nameRow.appendChild(nameEl);
    nameRow.appendChild(latencyEl);
    
    const urlEl = document.createElement('div');
    urlEl.className = 'model-item-url';
    urlEl.textContent = m.baseUrl;
    
    info.appendChild(nameRow);
    info.appendChild(urlEl);
    
    const actions = document.createElement('div');
    actions.className = 'model-item-actions';
    
    const testBtn = document.createElement('button');
    testBtn.className = 'model-item-btn test';
    testBtn.textContent = '▶';
    testBtn.title = '测试';
    testBtn.addEventListener('click', () => testSingleModel(index));
    
    const copyBtn = document.createElement('button');
    copyBtn.className = 'model-item-btn';
    copyBtn.textContent = '📋';
    copyBtn.title = '复制配置';
    copyBtn.addEventListener('click', () => copyModel(index));
    
    const editBtn = document.createElement('button');
    editBtn.className = 'model-item-btn';
    editBtn.textContent = '✏️';
    editBtn.title = '编辑';
    editBtn.addEventListener('click', () => openEditModel(index));
    
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'model-item-btn delete';
    deleteBtn.textContent = '🗑️';
    deleteBtn.title = '删除';
    deleteBtn.addEventListener('click', () => deleteModel(index));
    
    actions.appendChild(testBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    
    item.appendChild(info);
    item.appendChild(actions);
    DOM.modelListContainer.appendChild(item);
  });
}

/**
 * 测试单个模型（从列表按钮触发）
 */
async function testSingleModel(index) {
  const m = modelList[index];
  if (!m) return;
  
  const latencyEl = document.getElementById('latency-' + index);
  if (latencyEl) {
    latencyEl.textContent = '⏳ 测试中...';
    latencyEl.className = 'model-item-latency testing';
  }
  
  const result = await testConnectionLatency(m.baseUrl, m.apiKey, m.modelName);
  
  if (result.success) {
    modelList[index].latencyMs = result.latencyMs;
    if (latencyEl) {
      latencyEl.textContent = '✅ ' + result.latencyMs + 'ms';
      latencyEl.className = 'model-item-latency success';
    }
  } else {
    modelList[index].latencyMs = -1; // 失败标记
    modelList[index].latencyError = result.error || '测试失败';
    if (latencyEl) {
      latencyEl.textContent = '❌ 测试失败';
      latencyEl.className = 'model-item-latency error';
      latencyEl.title = modelList[index].latencyError;
    }
  }
}

/**
 * 测试列表中所有模型
 */
async function testAllModels() {
  if (modelList.length === 0) {
    showStatus('暂无模型可测试', 'error');
    return;
  }
  
  DOM.testAllModelsBtn.disabled = true;
  DOM.testAllModelsBtn.textContent = '⏳ 测试全部中...';
  
  for (let i = 0; i < modelList.length; i++) {
    const latencyEl = document.getElementById('latency-' + i);
    if (latencyEl) {
      latencyEl.textContent = '⏳ 测试中...';
      latencyEl.className = 'model-item-latency testing';
    }
    
    const result = await testConnectionLatency(modelList[i].baseUrl, modelList[i].apiKey, modelList[i].modelName);
    
    if (result.success) {
      modelList[i].latencyMs = result.latencyMs;
      if (latencyEl) {
        latencyEl.textContent = '✅ ' + result.latencyMs + 'ms';
        latencyEl.className = 'model-item-latency success';
      }
    } else {
      modelList[i].latencyMs = -1;
      modelList[i].latencyError = result.error || '测试失败';
      if (latencyEl) {
        latencyEl.textContent = '❌ 测试失败';
        latencyEl.className = 'model-item-latency error';
        latencyEl.title = modelList[i].latencyError;
      }
    }
  }
  
  DOM.testAllModelsBtn.disabled = false;
  DOM.testAllModelsBtn.textContent = '测试全部';
  
  const successCount = modelList.filter(m => m.latencyMs && m.latencyMs > 0).length;
  showStatus('测试完成：' + successCount + '/' + modelList.length + ' 个模型成功', 'info');
}

/**
 * 打开新增模型弹窗
 */
function openAddModel() {
  editingModelIndex = -1;
  DOM.modelModalTitle.textContent = '新增模型';
  DOM.modelDisplayNameInput.value = '';
  DOM.modelNameInput.value = '';
  DOM.modelUrlInput.value = '';
  DOM.modelKeyInput.value = '';
  DOM.modelKeyInput.type = 'password';
  DOM.modelTokensInput.value = '4096';
  DOM.deleteModelBtn.classList.add('hidden');
  DOM.modelModal.classList.remove('hidden');
  DOM.modelDisplayNameInput.focus();
}

/**
 * 打开编辑模型弹窗
 */
function openEditModel(index) {
  editingModelIndex = index;
  const m = modelList[index];
  DOM.modelModalTitle.textContent = '编辑模型';
  DOM.modelDisplayNameInput.value = m.displayName || '';
  DOM.modelNameInput.value = m.modelName || '';
  DOM.modelUrlInput.value = m.baseUrl || '';
  DOM.modelKeyInput.value = m.apiKey || '';
  DOM.modelKeyInput.type = 'password';
  DOM.modelTokensInput.value = m.maxTokens ?? '4096';
  DOM.deleteModelBtn.classList.remove('hidden');
  DOM.modelModal.classList.remove('hidden');
  DOM.modelDisplayNameInput.focus();
}

/**
 * 关闭模型弹窗
 */
function closeModelModal() {
  DOM.modelModal.classList.add('hidden');
  editingModelIndex = -1;
}

let editingModelIndex = -1;

/**
 * 保存模型
 */
async function saveModel() {
  const displayName = DOM.modelDisplayNameInput.value.trim();
  const modelName = DOM.modelNameInput.value.trim();
  const baseUrl = DOM.modelUrlInput.value.trim();
  const apiKey = DOM.modelKeyInput.value.trim();
  const maxTokens = parseInt(DOM.modelTokensInput.value.trim(), 10) || 4096;
  
  if (!displayName) {
    DOM.modelDisplayNameInput.style.borderColor = '#ef4444';
    setTimeout(() => { DOM.modelDisplayNameInput.style.borderColor = ''; }, 2000);
    return;
  }
  if (!modelName) {
    DOM.modelNameInput.style.borderColor = '#ef4444';
    setTimeout(() => { DOM.modelNameInput.style.borderColor = ''; }, 2000);
    return;
  }
  if (!baseUrl) {
    DOM.modelUrlInput.style.borderColor = '#ef4444';
    setTimeout(() => { DOM.modelUrlInput.style.borderColor = ''; }, 2000);
    return;
  }

  // 主动申请该域名的 host_permissions，避免首次调用时弹出权限框
  const { origin, pattern } = extractOriginAndPattern(baseUrl);
  if (pattern) {
    chrome.permissions.contains({ origins: [pattern] }, (hasPermission) => {
      if (!hasPermission) {
        chrome.permissions.request({ origins: [pattern] }, (granted) => {
          if (!granted) {
            console.warn('[FlexiChat] 用户拒绝了域名权限:', pattern);
          }
        });
      }
    });
  }

  const modelData = {
    id: editingModelIndex >= 0 ? modelList[editingModelIndex].id : 'model-' + Date.now(),
    displayName: displayName,
    modelName: modelName,
    baseUrl: baseUrl,
    apiKey: apiKey,
    maxTokens: maxTokens
  };

  if (editingModelIndex >= 0) {
    modelList[editingModelIndex] = modelData;
  } else {
    // 新增：检查 displayName 是否已存在（唯一标识）
    const dupIndex = modelList.findIndex(m => m.displayName === displayName);
    if (dupIndex >= 0) {
      modelData.id = modelList[dupIndex].id;
      modelList[dupIndex] = modelData;
    } else {
      modelList.push(modelData);
    }
  }

  saveModelList();
  populateModelSelector();
  renderModelList();
  closeModelModal();
}

/**
 * 从编辑弹窗删除模型
 */
function deleteModelFromEdit() {
  if (editingModelIndex < 0) return;
  if (confirm('确定要删除这个模型吗？')) {
    modelList.splice(editingModelIndex, 1);
    if (selectedModelId && !modelList.find(m => m.id === selectedModelId)) {
      selectedModelId = modelList.length > 0 ? modelList[0].id : '';
    }
    saveModelList();
    populateModelSelector();
    renderModelList();
    closeModelModal();
  }
}

/**
 * 从列表删除模型
 */
function deleteModel(index) {
  if (confirm('确定要删除这个模型吗？')) {
    modelList.splice(index, 1);
    if (selectedModelId && !modelList.find(m => m.id === selectedModelId)) {
      selectedModelId = modelList[0].id;
    }
    saveModelList();
    populateModelSelector();
    renderModelList();
  }
}

/**
 * 复制模型配置
 */
function copyModel(index) {
  const source = modelList[index];
  if (!source) return;
  
  const copy = {
    id: 'model-' + Date.now(),
    displayName: (source.displayName || '') + ' - 副本',
    modelName: source.modelName || '',
    baseUrl: source.baseUrl || '',
    apiKey: source.apiKey || '',
    maxTokens: source.maxTokens || 4096
  };
  
  modelList.splice(index + 1, 0, copy);
  saveModelList();
  populateModelSelector();
  renderModelList();
}

/**
 * 清空所有模型配置
 */
function clearAllModels() {
  if (!confirm('确定要清空所有大模型配置吗？此操作不可恢复！')) return;
  modelList = [];
  selectedModelId = '';
  chrome.storage.local.set({
    [STORAGE_KEYS.MODELS]: modelList,
    [STORAGE_KEYS.SELECTED_MODEL]: selectedModelId
  }, () => {
    populateModelSelector();
    renderModelList();
    alert('所有模型配置已清空');
  });
}

/**
 * 测试模型连接（从模型弹窗）
 */
async function testModelConnection() {
  const displayName = DOM.modelDisplayNameInput.value.trim();
  const modelName = DOM.modelNameInput.value.trim();
  const baseUrl = DOM.modelUrlInput.value.trim();
  const apiKey = DOM.modelKeyInput.value.trim();
  
  if (!displayName || !modelName || !baseUrl) {
    showStatus('请填写完整的模型信息', 'error');
    return;
  }
  
  DOM.testModelBtn.disabled = true;
  DOM.testModelBtn.textContent = '测试中...';
  DOM.modelTestResult.classList.remove('hidden');
  DOM.modelTestResult.textContent = '正在发送测试请求...';
  DOM.modelTestResult.style.color = '#6b7280';
  
  await testConnection(baseUrl, apiKey, modelName, DOM.modelTestResult);
  
  DOM.testModelBtn.disabled = false;
  DOM.testModelBtn.textContent = '测试';
}

/**
 * 切换模型 Key 可见性
 */
function toggleModelKeyVisibility() {
  const isPassword = DOM.modelKeyInput.type === 'password';
  DOM.modelKeyInput.type = isPassword ? 'text' : 'password';
  DOM.toggleModelKeyVis.textContent = isPassword ? '🔒' : '👁';
}

/**
 * 绑定模型下拉菜单事件
 */
function attachModelDropdownListeners() {
  if (!DOM.modelDropdown) return;
  DOM.modelDropdown.querySelectorAll('.model-dropdown-item').forEach(item => {
    item.addEventListener('click', () => {
      const modelId = item.dataset.model;
      selectModel(modelId);
      populateModelSelector();
      DOM.modelDropdown.classList.add('hidden');
      DOM.modelSelectorBtn?.classList.remove('active');
    });
  });
}

/**
 * 导出模型配置（含 configType 标记 + 加密后的 API Key）
 */
function exportModelsConfig() {
  const config = {
    configType: 'llm_config',
    models: modelList.map(m => ({
      displayName: m.displayName || '',
      modelName: m.modelName || '',
      baseUrl: m.baseUrl || '',
      apiKey: encryptApiKey(m.apiKey || ''),
      maxTokens: m.maxTokens || 4096
    }))
  };
  const json = JSON.stringify(config, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'flexichat_models_' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert('导出成功，共 ' + config.models.length + ' 个模型配置');
}

// 简单加密/解密工具（导出时加密 apiKey，导入时自动解密）
const ENCRYPT_KEY = 'FlexiChat';

function encryptApiKey(key) {
  if (!key) return '';
  let result = '';
  for (let i = 0; i < key.length; i++) {
    result += String.fromCharCode(key.charCodeAt(i) ^ ENCRYPT_KEY.charCodeAt(i % ENCRYPT_KEY.length));
  }
  return btoa(result);
}

function decryptApiKey(encoded) {
  if (!encoded) return '';
  try {
    const decoded = atob(encoded);
    let result = '';
    for (let i = 0; i < decoded.length; i++) {
      result += String.fromCharCode(decoded.charCodeAt(i) ^ ENCRYPT_KEY.charCodeAt(i % ENCRYPT_KEY.length));
    }
    return result;
  } catch {
    return encoded;
  }
}

/**
 * 导入模型配置（校验 configType 后导入）
 */
function importModelsConfig(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      
      // 校验配置类型
      if (!imported.configType && Array.isArray(imported)) {
        alert('导入失败：旧版配置文件格式，缺少 configType 标记，请重新导出后再导入');
        return;
      }
      if (imported.configType !== 'llm_config') {
        alert('导入失败：配置类型不匹配，请选择大模型配置文件导入');
        return;
      }
      
      const models = imported.models || imported;
      if (!Array.isArray(models)) {
        alert('导入失败：文件格式不正确，期望一个数组');
        return;
      }
      
      let addedCount = 0;
      let updatedCount = 0;
      for (const item of models) {
        if (!item.displayName) {
          alert('导入失败：模型数据缺少 displayName 字段');
          return;
        }
        if (!item.modelName || !item.baseUrl) {
          alert('导入失败：模型数据缺少 modelName 或 baseUrl 字段');
          return;
        }
        const displayName = item.displayName;
        const existingIndex = modelList.findIndex(m => m.displayName === displayName);
        let newId;
        if (existingIndex >= 0) {
          newId = modelList[existingIndex].id;
        } else {
          newId = 'model-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
        }
        const modelData = {
          id: newId,
          displayName: displayName,
          modelName: item.modelName,
          baseUrl: item.baseUrl,
          apiKey: item.apiKey ? decryptApiKey(item.apiKey) : (existingIndex >= 0 ? modelList[existingIndex].apiKey || '' : ''),
          maxTokens: item.maxTokens || (existingIndex >= 0 ? modelList[existingIndex].maxTokens || 4096 : 4096)
        };
        if (existingIndex >= 0) {
          modelList[existingIndex] = modelData;
          updatedCount++;
        } else {
          modelList.push(modelData);
          addedCount++;
        }
      }
      saveModelList();
      populateModelSelector();
      renderModelList();
      let msg = '导入成功：新增 ' + addedCount + ' 个，更新 ' + updatedCount + ' 个';
      alert(msg);
    } catch (err) {
      alert('导入失败：无法解析JSON文件 — ' + err.message);
    }
  };
  reader.readAsText(file);
}
