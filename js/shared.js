// js/shared.js — 公共工具函数
// 跨模块复用的函数：测试连接、生成提示词、状态提示、HTML 转义
// @depends sidebar.html (DOM), manifest.json (version)

// Storage keys 常量统一管理
const STORAGE_KEYS = {
  ASSISTANTS: 'flexichat_assistants',
  CURRENT_ASSISTANT: 'flexichat_current',
  MODELS: 'flexichat_models',
  SELECTED_MODEL: 'flexichat_selected_model',
  CONVERSATIONS: 'flexichat_conversations',
  MARKDOWN_RENDER_ENABLED: 'flexichat_markdown_render_enabled',
  SETTINGS: 'flexichat_settings',
  MULTI_TURN_MAX_ROUNDS: 'flexichat_multi_turn_max_rounds',
  CONVERSATION_SUMMARY: 'flexichat_conversation_summary',
  COMPRESSION_MODE: 'flexichat_compression_mode',
  COMPRESSION_TOKEN_RATIO: 'flexichat_compression_token_ratio'
};

/**
 * 从完整 URL 中提取 Origin (协议+域名+端口)，并构造匹配模式
 * @param {string} url - 完整 URL
 * @returns {{ origin: string, pattern: string }}
 */
function extractOriginAndPattern(url) {
  try {
    const urlObj = new URL(url);
    const origin = urlObj.origin; // e.g. "https://custom-proxy.example.com"
    const pattern = origin + "/*"; // e.g. "https://custom-proxy.example.com/*"
    return { origin, pattern };
  } catch (e) {
    console.error('[FlexiChat] URL 解析失败:', url, e);
    return { origin: '', pattern: '' };
  }
}

/**
 * 确保当前页面已拥有指定 URL 的 host_permissions。
 * 如果尚未授权，则弹出 Chrome 权限申请对话框让用户确认。
 * @param {string} url - 需要授权的完整 URL
 * @returns {Promise<boolean>} - true 表示已有或已获授权，false 表示用户拒绝
 */
function ensureHostPermission(url) {
  return new Promise((resolve) => {
    const { origin, pattern } = extractOriginAndPattern(url);
    if (!pattern) {
      resolve(false);
      return;
    }

    chrome.permissions.contains({ origins: [pattern] }, (hasPermission) => {
      if (hasPermission) {
        // 已有权限，直接放行
        resolve(true);
        return;
      }

      // 未授权，向用户申请
      chrome.permissions.request({ origins: [pattern] }, (granted) => {
        if (granted) {
          console.log('[FlexiChat] 权限已授予:', pattern);
          resolve(true);
        } else {
          console.warn('[FlexiChat] 用户拒绝了域名权限:', pattern);
          resolve(false);
        }
      });
    });
  });
}

/**
 * 通过 Background Service Worker 代理 API 请求（绕过 CORS）
 * 自动检查/申请 host_permissions，权限到位后才发送请求。
 */
function callApiViaBackground(url, method, headers, body) {
  return new Promise(async (resolve, reject) => {
    // 1. 先确保有该域名的 host_permissions
    const hasPermission = await ensureHostPermission(url);
    if (!hasPermission) {
      reject(new Error('访问该域名需要授权，请在弹出的对话框中点击"允许"。'));
      return;
    }

    // 2. 权限到位后，通过 Background Script 代理请求
    chrome.runtime.sendMessage({
      type: 'API_REQUEST',
      url: url,
      method: method,
      headers: headers,
      body: body
    }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response && response.success) {
        resolve(response.data);
      } else {
        reject(new Error(response ? response.error : 'Unknown error'));
      }
    });
  });
}

/**
 * 通用 API 连通性测试
 * @param {string} baseUrl - API 地址
 * @param {string} apiKey - API Key
 * @param {string} modelName - 模型名称
 * @param {HTMLElement} resultEl - 结果显示元素
 */
/**
 * 测试 API 连接并返回耗时（ms）
 * @param {string} baseUrl - API 地址
 * @param {string} apiKey - API Key
 * @param {string} modelName - 模型名称
 * @returns {Promise<{success: boolean, latencyMs: number, error?: string}>}
 */
async function testConnectionLatency(baseUrl, apiKey, modelName) {
  const startTime = performance.now();
  try {
    const data = await callApiViaBackground(
      baseUrl,
      'POST',
      {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      {
        model: modelName,
        messages: [{ role: 'user', content: '你好' }],
        max_tokens: 50
      }
    );
    const elapsed = performance.now() - startTime;
    if (data.choices?.[0]?.message?.content) {
      return { success: true, latencyMs: Math.round(elapsed) };
    }
    return { success: true, latencyMs: Math.round(elapsed) };
  } catch (err) {
    const elapsed = performance.now() - startTime;
    return { success: false, latencyMs: Math.round(elapsed), error: err.message };
  }
}

async function testConnection(baseUrl, apiKey, modelName, resultEl) {
  if (!resultEl) return;
  resultEl.classList.remove('hidden');
  resultEl.textContent = '正在发送测试请求...';
  resultEl.style.color = '#6b7280';
  
  try {
    const data = await callApiViaBackground(
      baseUrl,
      'POST',
      {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      {
        model: modelName,
        messages: [{ role: 'user', content: '你好，请介绍一下你自己' }],
        max_tokens: 200
      }
    );
    
    const reply = data.choices?.[0]?.message?.content || '（无回复内容）';
    resultEl.innerHTML = '<strong style="color:#16a34a;">✅ 测试成功！</strong><br>' +
      '<span style="color:#374151;font-size:12px;">' + escapeHtml(reply).replace(/\n/g, '<br>') + '</span>';
  } catch (err) {
    resultEl.innerHTML = '<strong style="color:#dc2626;">❌ 测试失败：</strong><br>' +
      '<span style="color:#374151;font-size:12px;">' + escapeHtml(err.message) + '</span>';
  }
}

/**
 * 通用提示词生成
 * @param {string} scenario - 场景描述
 * @param {string} baseUrl - API 地址
 * @param {string} apiKey - API Key
 * @param {string} modelName - 模型名称
 * @param {HTMLTextAreaElement} targetTextarea - 目标文本域
 */
async function generatePrompt(scenario, baseUrl, apiKey, modelName, targetTextarea) {
  const prompt = `你是一个系统提示词编写专家。请根据以下场景描述，编写一个高质量的系统提示词。

要求：
1. 明确助手的角色定位和能力范围
2. 列出关键行为准则和注意事项
3. 格式清晰，使用列表或分段
4. 用中文编写
5. 只输出提示词内容，不要包含其他解释文字
6. 分别生成几个正常、特殊情况下的示例。

场景描述：${scenario}`;

  try {
    const data = await callApiViaBackground(
      baseUrl,
      'POST',
      {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      {
        model: modelName,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 1000
      }
    );

    const generatedPrompt = data.choices?.[0]?.message?.content || '';
    if (targetTextarea) {
      targetTextarea.value = generatedPrompt.trim();
    }
  } catch (err) {
    throw err;
  }
}

/**
 * XSS 防护：转义 HTML 特殊字符
 */
function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * 全局状态提示
 */
function showStatus(msg, type) {
  const statusMessage = document.getElementById('status-message');
  if (statusMessage) {
    statusMessage.textContent = msg;
    statusMessage.className = type;
    setTimeout(() => { statusMessage.textContent = ''; statusMessage.className = ''; }, 4000);
  } else {
    console[type === 'error' ? 'error' : 'log'](msg);
  }
}
