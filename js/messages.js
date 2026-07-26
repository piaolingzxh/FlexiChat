// js/messages.js — 消息处理模块
// 职责：消息发送、API 调用、Markdown 渲染、历史记录管理
// @depends shared.js, models.js, assistants.js, markdown-renderer.js, file-preview.js, ui.js

let messageHistory = [];
let conversationHistories = {}; // 每个助手的独立会话历史 { assistantIndex: [messages] }
let conversationSummaries = {}; // 每个助手的压缩摘要 { assistantIndex: "summary text" }
let compressionMode = 'block'; // 'block' | 'each_request' 压缩模式
let compressionTokenRatio = 0.9; // Token 阈值比率（逐轮压缩用）

// ===== 会话初始化锁 =====
let conversationsLoaded = false;
let pendingLoadResolve = null;

function waitForConversations() {
  if (conversationsLoaded) return Promise.resolve();
  return new Promise(resolve => {
    pendingLoadResolve = resolve;
  });
}

// ===== 消息唯一 ID =====
let messageUidCounter = 0;
function nextMessageUid() {
  return 'msg-' + (++messageUidCounter) + '-' + Date.now();
}

/**
 * 判断消息是否为错误消息（API 调用失败的回复）
 */
function isErrorMessage(msg) {
  return msg?.isError === true || (msg?.role === 'system' && typeof msg.content === 'string' && msg.content.startsWith('❌'));
}

/**
 * 从消息历史中过滤出有效消息（跳过失败轮次）
 * 失败轮次 = 用户消息 + 紧随其后的系统错误消息，作为一个整体跳过
 */
function getValidMessages(messages) {
  const valid = [];
  let i = 0;
  while (i < messages.length) {
    if (messages[i]?.role === 'user' && i + 1 < messages.length && isErrorMessage(messages[i + 1])) {
      // 失败轮次：用户消息 + 错误消息，整体跳过
      i += 2;
      continue;
    }
    valid.push(messages[i]);
    i++;
  }
  return valid;
}

/**
 * 获取助手的历史摘要状态（兼容旧格式：纯文本 → 对象格式迁移）
 */
function getSummaryState(assistantIndex) {
  const raw = conversationSummaries[assistantIndex];
  if (!raw) return null;
  if (typeof raw === 'string') {
    // 旧格式：纯文本 → 迁移为对象格式
    return { summary: raw, lastCompressedRound: 0 };
  }
  return raw;
}

/**
 * 粗略估算消息列表的 token 数量
 * 用于触发 token 阈值压缩，非精确计算
 * 混合中英文：~0.5 token/字符 + 每条消息 10 token 结构开销
 */
function estimateTokenCount(messages) {
  let totalChars = 0;
  for (const msg of messages) {
    const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
    totalChars += content.length;
  }
  return Math.ceil(totalChars * 0.5) + messages.length * 10;
}

/**
 * 构建 API 请求体（异步派发）
 *
 * 根据 compressionMode 选择算法：
 *   block       - 块压缩：每 N 轮异步触发一次，使用缓存摘要 + 增量原始消息
 *   each_request - 逐轮压缩：每次请求同步重压缩，仅保留摘要 + 当前用户消息
 */
async function buildMessages() {
  const msgs = [];
  const assistant = assistants[currentAssistantIndex];
  if (assistant && assistant.systemPrompt) {
    msgs.push({ role: 'system', content: assistant.systemPrompt });
  }
  
  // 多轮关闭时：只发当前这一条用户消息（不含历史）
  if (!DOM.multiTurnToggle || !DOM.multiTurnToggle.checked) {
    const lastUserIdx = messageHistory.findLastIndex(m => m.role === 'user');
    if (lastUserIdx >= 0) {
      msgs.push(messageHistory[lastUserIdx]);
    }
    return msgs;
  }
  
  // 根据压缩模式派发
  if (compressionMode === 'each_request') {
    return await buildMessagesEachRequest(msgs);
  }
  return buildMessagesBlock(msgs);
}

/**
 * 块压缩算法：每 N 轮异步触发压缩
 *   使用 maybeCompressHistory() 在 N, 2N, 3N... 轮次完成后异步生成摘要
 *   请求中包含缓存摘要 + 从 lastCompressedRound 开始的增量原始消息
 */
function buildMessagesBlock(msgs) {
  const N = DOM.multiTurnMaxRounds ? parseInt(DOM.multiTurnMaxRounds.value, 10) || 10 : 10;
  const validMessages = getValidMessages(messageHistory);
  
  // 优先检查是否已有摘要缓存（即使总轮数 ≤ N，摘要也可用于本轮）
  const state = getSummaryState(currentAssistantIndex);
  if (state && state.summary) {
    msgs.push({ role: 'system', content: '[历史摘要] ' + state.summary });
    const rawStartIdx = (state.lastCompressedRound || 0) * 2;
    const rawMessages = validMessages.slice(rawStartIdx);
    if (rawMessages.length === 0) {
      // 防御：raw 窗口为空（如清空会话后摘要未清），无法提供有效上下文，回退全量原始
      validMessages.forEach(m => msgs.push(m));
    } else {
      rawMessages.forEach(m => msgs.push(m));
    }
    return msgs;
  }
  
  // 无摘要时：不超过 N 轮则全部原始消息
  const totalRounds = Math.floor(validMessages.length / 2);
  if (totalRounds <= N) {
    validMessages.forEach(m => msgs.push(m));
    return msgs;
  }
  
  // 超过 N 轮但摘要尚未生成（异步压缩还未完成），暂时发送全部原始消息
  validMessages.forEach(m => msgs.push(m));
  return msgs;
}

/**
 * 逐轮压缩算法：每次请求构建时同步触发压缩
 *
 * 行为和块算法完全一致——压缩时机和原始窗口都相同，
 * 区别仅在于压缩在 buildMessages 内同步完成（而非异步在 API 返回后触发）。
 *
 * 压缩触发条件（任一满足即触发）：
 *   A. 距上次压缩已积攒 N 轮 → 压缩 N 轮
 *   B. 当前请求体预估 token > maxTokens × 90% → 压缩全部未压缩轮次
 */
async function buildMessagesEachRequest(msgs) {
  const N = DOM.multiTurnMaxRounds ? parseInt(DOM.multiTurnMaxRounds.value, 10) || 10 : 10;
  const validMessages = getValidMessages(messageHistory);
  const completeRounds = Math.floor(validMessages.length / 2);
  
  // ---- 同步压缩检查 ----
  const state = getSummaryState(currentAssistantIndex);
  const lastCompressedRound = state?.lastCompressedRound || 0;
  const roundsUncompressed = completeRounds - lastCompressedRound;
  
  // 条件A：距上次压缩已积攒 N 轮完整轮次
  const shouldCompressByRounds = completeRounds >= N && roundsUncompressed >= N;
  
  // 条件B：预估 token 超阈值（仅在条件A不满足且有无压缩内容时检查）
  let shouldCompressByTokens = false;
  if (!shouldCompressByRounds && roundsUncompressed > 0 && completeRounds > 0) {
    // 构建当前请求体的消息列表用于估算
    let testBody;
    if (state && state.summary) {
      testBody = [
        { role: 'system', content: '[历史摘要] ' + state.summary },
        ...validMessages.slice(lastCompressedRound * 2)
      ];
    } else {
      testBody = validMessages;
    }
    const estimatedTokens = estimateTokenCount(testBody);
    const selectedModel = getSelectedModel();
    const maxTokens = selectedModel?.maxTokens || 4096;
    const threshold = Math.floor(maxTokens * compressionTokenRatio);
    shouldCompressByTokens = estimatedTokens > threshold;
  }
  
  // 执行压缩
  if (shouldCompressByRounds || shouldCompressByTokens) {
    let roundsToCompress;
    if (shouldCompressByRounds) {
      // 条件A：压缩 N 轮
      roundsToCompress = Math.min(N, roundsUncompressed);
    } else {
      // 条件B：压缩全部未压缩轮次（快速降低 token 数）
      roundsToCompress = roundsUncompressed;
    }
    
    const compressEndRound = lastCompressedRound + roundsToCompress;
    const rawToCompress = validMessages.slice(lastCompressedRound * 2, compressEndRound * 2);
    const newSummary = await compressViaAPI(state?.summary || null, rawToCompress, currentAssistantIndex);
    
    if (newSummary) {
      conversationSummaries[currentAssistantIndex] = {
        summary: newSummary,
        lastCompressedRound: compressEndRound
      };
      saveConversationSummaries();
      showCompressionNotice(roundsToCompress);
    }
  }
  
  // ---- 构建请求体（与块算法完全一致） ----
  const updatedState = getSummaryState(currentAssistantIndex);
  if (updatedState && updatedState.summary) {
    msgs.push({ role: 'system', content: '[历史摘要] ' + updatedState.summary });
    const rawStartIdx = (updatedState.lastCompressedRound || 0) * 2;
    const rawMessages = validMessages.slice(rawStartIdx);
    if (rawMessages.length === 0) {
      // 防御：raw 窗口为空（如清空会话后摘要未清），回退全量原始
      validMessages.forEach(m => msgs.push(m));
    } else {
      rawMessages.forEach(m => msgs.push(m));
    }
    return msgs;
  }
  
  // 无摘要：不超过 N 轮则全部原始消息
  if (completeRounds <= N) {
    validMessages.forEach(m => msgs.push(m));
    return msgs;
  }
  
  // 超过 N 轮但摘要生成失败（罕见）：全部原始消息回退
  validMessages.forEach(m => msgs.push(m));
  return msgs;
}

/**
 * 调用 API，返回 { reply, elapsed }
 */
async function callAPI(messages) {
  let selectedModel = getSelectedModel();
  
  // Debug: log the selected model
  console.log('[DEBUG] Selected model:', selectedModel?.displayName, 'id:', selectedModel?.id);
  
  // 如果没有配置模型，提示用户
  if (!selectedModel) {
    throw new Error('请先在大模型配置中添加一个模型');
  }
  
  const apiUrl = selectedModel.baseUrl;
  const apiKey = selectedModel.apiKey;
  const model = selectedModel.modelName;
  
  const startTime = performance.now();
  
  try {
    const data = await callApiViaBackground(
      apiUrl,
      'POST',
      {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      {
        model: model,
        messages: messages,
        stream: false,
        max_tokens: selectedModel.maxTokens || 4096
      }
    );
    
    let reply = data.choices?.[0]?.message?.content || '没有收到有效回复';
    const finishReason = data.choices?.[0]?.finish_reason || null;
    const reasoningContent = data.choices?.[0]?.message?.reasoning_content || null;
    // Strip leading blank lines that some models prepend
    if (typeof reply === 'string') {
      reply = reply.replace(/^\n+/, '');
    }
    console.log('[INFO] 模型回复：', reply);
    
    const elapsed = Number(((performance.now() - startTime) / 1000).toFixed(1));
    return { reply, elapsed, finishReason, reasoningContent };
  } catch (err) {
    throw new Error(err.message || '请求失败');
  }
}

/**
 * 发送消息
 */
async function sendMessage() {
  await waitForConversations(); // P1.3.1: 确保会话加载完成
  
  const text = DOM.userInput.value.trim();
  if (!text && !pendingImageBase64) return;

  // Display user message (with image preview if any)
  appendMessage('user', text, pendingImageBase64);
  
  // Build the message object for API
  const userMessageContent = [];
  if (text) {
    userMessageContent.push({ type: 'text', text: text });
  }
  if (pendingImageBase64) {
    userMessageContent.push({ type: 'image_url', image_url: { url: pendingImageBase64, detail: 'auto' } });
  }
  
  const userMsg = {
    role: 'user',
    uid: nextMessageUid(),
    content: userMessageContent.length === 1 && typeof userMessageContent[0] === 'object' && userMessageContent[0].type === 'text' ? userMessageContent[0].text : userMessageContent
  };
  messageHistory.push(userMsg);
  
  // Clear input and image
  DOM.userInput.value = '';
  DOM.userInput.style.height = 'auto';
  DOM.sendBtn.disabled = true;
  pendingImageBase64 = null;
  
  // Remove image preview from DOM
  const imgPreview = document.querySelector('.image-preview-compact');
  if (imgPreview) imgPreview.remove();
  
  showLoading();

  try {
    const messages = await buildMessages();
    const result = await callAPI(messages);
    removeLoading();
    appendMessage('ai', result.reply, null, result.elapsed, false, result.finishReason, result.reasoningContent);
    const assistantMsg = {
      role: 'assistant',
      uid: nextMessageUid(),
      content: result.reply,
      elapsed: result.elapsed,
      finishReason: result.finishReason,
      reasoningContent: result.reasoningContent
    };
    messageHistory.push(assistantMsg);
    // 立即保存到当前助手的会话历史
    conversationHistories[currentAssistantIndex] = [...messageHistory];
    saveConversations();
    // 异步触发历史压缩（不阻塞）
    maybeCompressHistory();
  } catch (err) {
    removeLoading();
    appendMessage('system', '❌ ' + err.message, null, null, true);
    messageHistory.push({
      role: 'system',
      uid: nextMessageUid(),
      content: '❌ ' + err.message,
      isError: true
    });
    conversationHistories[currentAssistantIndex] = [...messageHistory];
    saveConversations();
  }
}

/**
 * 渲染消息气泡
 */
function appendMessage(role, text, imageBase64, elapsed, isRetryableError, finishReason, reasoningContent) {
  const div = document.createElement('div');
  div.className = 'message ' + (role === 'user' ? 'user' : role === 'ai' ? 'ai' : 'system-msg');
  const msgUid = nextMessageUid();
  div.dataset.messageUid = msgUid;

  // Row: avatar + content
  const row = document.createElement('div');
  row.className = 'msg-row';

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';

  const content = document.createElement('div');
  content.className = 'msg-content';

  if (role === 'user') {
    avatar.textContent = '👤';
    
    if (imageBase64) {
      const img = document.createElement('img');
      img.src = imageBase64;
      img.className = 'msg-image';
      img.title = '点击放大查看';
      img.addEventListener('click', () => openImageViewer(imageBase64));
      content.appendChild(img);
    }
    
    if (text) {
      const textDiv = document.createElement('div');
      textDiv.textContent = text;
      content.appendChild(textDiv);
    }
  } else if (role === 'ai') {
    avatar.textContent = '⚡';
    
    // Store raw text for "复制原文" button
    div.dataset.rawContent = text || '';
    
    if (typeof MarkdownRenderer !== 'undefined' && MarkdownRenderer.getMarkdownRenderEnabled()) {
      // Use shared renderer
      const html = MarkdownRenderer.renderMarkdownHTML(text);
      content.innerHTML = html;
      
      // Post-process: copy buttons, mermaid, math (async)
      MarkdownRenderer.addCopyButtonsToCodeBlocks(content);
      MarkdownRenderer.postProcessMermaid(content).then(() => {
        MarkdownRenderer.postProcessMath(content);
      });
    } else {
      // No render: show raw text
      content.textContent = text;
    }
  } else {
    avatar.textContent = '⚠️';
    content.textContent = text;
    if (isRetryableError) {
      div.classList.add('error-message');
      const retryBtn = document.createElement('button');
      retryBtn.className = 'retry-btn';
      retryBtn.textContent = '↻ 重试';
      retryBtn.title = '重试';
      retryBtn.addEventListener('click', () => {
        div.remove();
        // Re-send the last user message
        const lastUserMsg = messageHistory.pop();
        if (lastUserMsg && lastUserMsg.role === 'user') {
          messageHistory.push(lastUserMsg);
          sendMessage();
        }
      });
      content.appendChild(retryBtn);
    }
  }

  row.appendChild(avatar);
  row.appendChild(content);
  div.appendChild(row);

  // Truncation warning (only for AI messages with finish_reason = "length")
  if (role === 'ai' && finishReason === 'length') {
    const warn = document.createElement('div');
    warn.className = 'msg-truncation-warn';
    warn.textContent = '⚠️ 回复内容被截断（达到 max_tokens 上限），请增大模型配置中的 max_tokens 参数';
    div.appendChild(warn);
  }

  // Actions row: copy + copy raw + delete
  const actions = document.createElement('div');
  actions.className = 'message-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'msg-action-btn copy-btn';
  copyBtn.textContent = '📋';
  copyBtn.title = '复制';
  copyBtn.addEventListener('click', () => {
    const textToCopy = role === 'ai' ? content.innerText : content.innerText;
    navigator.clipboard.writeText(textToCopy).then(() => {
      copyBtn.classList.add('copied');
      copyBtn.textContent = '✓';
      setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.textContent = '📋';
      }, 1500);
    });
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'msg-action-btn delete-btn';
  deleteBtn.textContent = '✕';
  deleteBtn.title = '删除';
  deleteBtn.addEventListener('click', () => {
    if (!confirm('确定要删除这条消息吗？')) return;
    deleteMessageByUid(msgUid);
  });

  actions.appendChild(copyBtn);

  const copyRawBtn = document.createElement('button');
  copyRawBtn.className = 'msg-action-btn copy-raw-btn';
  copyRawBtn.textContent = '📝';
  copyRawBtn.title = '复制原文';
  copyRawBtn.addEventListener('click', () => {
    const rawText = div.dataset.rawContent || content.innerText;
    navigator.clipboard.writeText(rawText).then(() => {
      copyRawBtn.classList.add('copied');
      copyRawBtn.textContent = '✓';
      setTimeout(() => {
        copyRawBtn.classList.remove('copied');
        copyRawBtn.textContent = '📝';
      }, 1500);
    });
  });
  actions.appendChild(copyRawBtn);

  actions.appendChild(deleteBtn);

  // "查看失败原因" button (when finish_reason is not "stop")
  if (role === 'ai' && finishReason && finishReason !== 'stop') {
    const reasonBtn = document.createElement('button');
    reasonBtn.className = 'msg-action-btn reason-btn';
    reasonBtn.textContent = '🔍';
    reasonBtn.title = '查看失败原因 (finish_reason=' + finishReason + ')';
    reasonBtn.addEventListener('click', () => {
      showReasoningDialog(finishReason, reasoningContent);
    });
    actions.appendChild(reasonBtn);
  }

  // Elapsed time badge (only for AI messages)
  if (role === 'ai' && elapsed !== undefined && elapsed !== null) {
    const timeBadge = document.createElement('span');
    timeBadge.className = 'msg-elapsed';
    timeBadge.textContent = elapsed.toFixed(1) + 's';
    actions.appendChild(timeBadge);
  }
  div.appendChild(actions);

  DOM.messagesContainer.appendChild(div);

  // Scroll scrollable parent (#messages-container) to bottom
  if (DOM.messagesContainer.parentElement) {
    DOM.messagesContainer.parentElement.scrollTop = DOM.messagesContainer.parentElement.scrollHeight;
  }
}

/**
 * 显示失败原因弹窗（Markdown 格式的 reasoning_content）
 */
function showReasoningDialog(finishReason, reasoningContent) {
  // Remove existing dialog if any
  const existing = document.getElementById('reasoning-dialog-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'reasoning-dialog-overlay';
  overlay.className = 'reasoning-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'reasoning-dialog';

  const header = document.createElement('div');
  header.className = 'reasoning-header';

  const title = document.createElement('h3');
  title.textContent = '🔍 失败原因 (finish_reason: ' + finishReason + ')';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'reasoning-close-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => overlay.remove());

  header.appendChild(title);
  header.appendChild(closeBtn);
  dialog.appendChild(header);

  const body = document.createElement('div');
  body.className = 'reasoning-body file-preview-content';

  if (reasoningContent) {
    if (typeof MarkdownRenderer !== 'undefined' && MarkdownRenderer.getMarkdownRenderEnabled()) {
      body.innerHTML = MarkdownRenderer.renderMarkdownHTML(reasoningContent);
      MarkdownRenderer.addCopyButtonsToCodeBlocks(body);
      setTimeout(() => {
        MarkdownRenderer.postProcessMermaid(body).then(() => {
          MarkdownRenderer.postProcessMath(body);
        });
      }, 150);
    } else {
      body.textContent = reasoningContent;
    }
  } else {
    body.textContent = '（无详细失败信息）';
  }

  dialog.appendChild(body);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  // Close on overlay click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
}

/**
 * 按 UID 删除消息
 */
function deleteMessageByUid(uid) {
  const idx = messageHistory.findIndex(m => m.uid === uid);
  if (idx >= 0) {
    messageHistory.splice(idx, 1);
    conversationHistories[currentAssistantIndex] = [...messageHistory];
    saveConversations();
  }
  const el = document.querySelector(`[data-message-uid="${CSS.escape(uid)}"]`);
  if (el) el.remove();
  
  if (messageHistory.length === 0) {
    const assistant = assistants[currentAssistantIndex];
    if (assistant && assistant.welcome) {
      appendMessage('ai', assistant.welcome);
    }
  }
}

/**
 * 保存会话历史
 */
function saveConversations() {
  chrome.storage.local.set({ [STORAGE_KEYS.CONVERSATIONS]: conversationHistories });
}

/**
 * 加载会话历史
 */
function loadConversations() {
  chrome.storage.local.get([STORAGE_KEYS.CONVERSATIONS], (result) => {
    conversationHistories = result[STORAGE_KEYS.CONVERSATIONS] || {};
    conversationsLoaded = true;
    if (pendingLoadResolve) {
      pendingLoadResolve();
      pendingLoadResolve = null;
    }
  });
}

/**
 * 保存会话摘要
 */
function saveConversationSummaries() {
  chrome.storage.local.set({ [STORAGE_KEYS.CONVERSATION_SUMMARY]: conversationSummaries });
}

/**
 * 加载会话摘要（自动迁移旧格式）
 */
function loadConversationSummaries() {
  chrome.storage.local.get([STORAGE_KEYS.CONVERSATION_SUMMARY], (result) => {
    let raw = result[STORAGE_KEYS.CONVERSATION_SUMMARY] || {};
    // 迁移旧格式（纯文本 → { summary, lastCompressedRound }）
    let migrated = false;
    for (const key in raw) {
      if (typeof raw[key] === 'string') {
        raw[key] = { summary: raw[key], lastCompressedRound: 0 };
        migrated = true;
      }
    }
    conversationSummaries = raw;
    if (migrated) {
      saveConversationSummaries();
    }
  });
}

/**
 * 调用大模型增量压缩历史（纯 API 调用，无 UI 副作用）
 * @param {string|null} existingSummary - 已有的累积摘要文本
 * @param {Array} messages - 本轮待新增压缩的原始消息数组
 * @param {number} assistantIdx - 压缩时所属助手索引（异步完成时校验用）
 * @returns {Promise<string|null>} 新的累积摘要文本
 */
async function compressViaAPI(existingSummary, messages, assistantIdx) {
  let selectedModel = getSelectedModel();
  if (!selectedModel) return null;

  const assistant = assistants[assistantIdx];
  if (assistant && assistant.modelId) {
    const m = modelList.find(m => m.id === assistant.modelId);
    if (m) selectedModel = m;
  }

  // 构建增量压缩文本：已有摘要 + 新增对话
  let textToCompress = '';
  if (existingSummary) {
    textToCompress += '【已有摘要】\n' + existingSummary + '\n\n---\n\n';
  }
  textToCompress += '【新增对话】\n';
  textToCompress += messages.map(m => {
    const label = m.role === 'user' ? '用户' : '助手';
    const content = typeof m.content === 'string' ? m.content : '[图片/附件]';
    return `${label}: ${content}`;
  }).join('\n\n---\n\n');

  const data = await callApiViaBackground(
    selectedModel.baseUrl,
    'POST',
    {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + selectedModel.apiKey
    },
    {
      model: selectedModel.modelName,
      messages: [
        { role: 'system', content: '你是一个对话摘要助手。请根据已有摘要和新增对话，生成一份新的完整摘要，保留用户的问题主旨和助手的回答要点。只输出摘要文本，不要额外解释。' },
        { role: 'user', content: textToCompress }
      ],
      stream: false,
      max_tokens: 1024
    }
  );

  return data.choices?.[0]?.message?.content || null;
}

/**
 * 在消息区域显示压缩通知
 */
function showCompressionNotice(compressedRounds) {
  const notice = document.createElement('div');
  notice.className = 'compression-notice';
  notice.textContent = `📝 已压缩 ${compressedRounds} 轮历史对话，保留原对话关键信息`;
  DOM.messagesContainer.appendChild(notice);
  DOM.messagesContainer.scrollTop = DOM.messagesContainer.scrollHeight;
}

/**
 * 基于块策略触发增量历史压缩（不阻塞当前流程）
 *
 * 策略（以 N = maxRounds 为例）：
 *   · 总轮数 ≤ N：不压缩，全部原始消息
 *   · 第 N 轮完成后触发首次压缩（压缩第 1~N 轮为摘要 A），使 N+1 轮即可用摘要
 *   · 后续每完成 N 轮触发一次：摘要 A + 第 N+1~2N 轮 → 摘要 B，以此类推
 *   · 压缩触发点：N, 2N, 3N, …  即 totalRounds % N === 0
 *   · 每次只压缩最新 N 轮原始对话（增量），不重做全量
 */
function maybeCompressHistory() {
  // 仅多轮启用时执行
  if (!DOM.multiTurnToggle?.checked) return;
  
  // 逐轮压缩模式下，压缩已在 buildMessages 中同步完成，无需异步再触发
  if (compressionMode === 'each_request') return;

  const N = parseInt(DOM.multiTurnMaxRounds?.value, 10) || 10;
  const validMessages = getValidMessages(messageHistory);
  const totalRounds = Math.floor(validMessages.length / 2);

  // 不超过 N 轮，不压缩
  if (totalRounds < N) return;

  // 压缩触发点：N, 2N, 3N, …
  // 在 N 轮完成时提前生成摘要，使 N+1 轮即可使用
  if (totalRounds % N !== 0) return;

  const thisAssistant = currentAssistantIndex;
  const state = getSummaryState(thisAssistant);
  const lastCompressedRound = state?.lastCompressedRound || 0;

  // 本次要压缩的 N 轮原始消息（从 lastCompressedRound 开始的 N 轮）
  const compressEndRound = Math.min(lastCompressedRound + N, totalRounds);
  const startIdx = lastCompressedRound * 2;
  const endIdx = compressEndRound * 2;
  const rawToCompress = validMessages.slice(startIdx, endIdx);
  const compressedRounds = compressEndRound - lastCompressedRound;

  // 异步执行，不 await
  compressViaAPI(state?.summary || null, rawToCompress, thisAssistant).then(summary => {
    if (summary && currentAssistantIndex === thisAssistant) {
      conversationSummaries[thisAssistant] = {
        summary: summary,
        lastCompressedRound: compressEndRound
      };
      saveConversationSummaries();
      showCompressionNotice(compressedRounds);
    }
  }).catch(err => {
    console.warn('[FlexiChat] 历史压缩失败（静默）:', err.message);
  });
}

/**
 * 保存多轮会话最大轮数
 */
function saveMultiTurnMaxRounds(count) {
  chrome.storage.local.set({ [STORAGE_KEYS.MULTI_TURN_MAX_ROUNDS]: count });
}

/**
 * 加载多轮会话设置（同步到 DOM 控件）
 */
function loadMultiTurnSettings() {
  chrome.storage.local.get([STORAGE_KEYS.MULTI_TURN_MAX_ROUNDS], (result) => {
    const saved = result[STORAGE_KEYS.MULTI_TURN_MAX_ROUNDS];
    if (saved && DOM.multiTurnMaxRounds) {
      DOM.multiTurnMaxRounds.value = saved;
    }
  });
}

/**
 * 绑定多轮设置变更事件（自动保存 + 同步 chat bar 开关）
 */
function bindMultiTurnEvents() {
  if (DOM.multiTurnMaxRounds) {
    DOM.multiTurnMaxRounds.addEventListener('change', () => {
      const val = parseInt(DOM.multiTurnMaxRounds.value, 10);
      if (val >= 1) {
        saveMultiTurnMaxRounds(val);
      } else {
        DOM.multiTurnMaxRounds.value = 10;
        saveMultiTurnMaxRounds(10);
      }
    });
  }
}

/**
 * 保存压缩模式
 */
function saveCompressionMode(mode) {
  compressionMode = mode;
  chrome.storage.local.set({ [STORAGE_KEYS.COMPRESSION_MODE]: mode });
}

/**
 * 保存 Token 阈值比率
 */
function saveCompressionTokenRatio(ratio) {
  compressionTokenRatio = ratio;
  chrome.storage.local.set({ [STORAGE_KEYS.COMPRESSION_TOKEN_RATIO]: ratio });
}

/**
 * 加载压缩模式设置（从 storage 恢复，同步到 DOM 控件）
 */
function loadCompressionMode() {
  chrome.storage.local.get([STORAGE_KEYS.COMPRESSION_MODE, STORAGE_KEYS.COMPRESSION_TOKEN_RATIO], (result) => {
    const mode = result[STORAGE_KEYS.COMPRESSION_MODE];
    if (mode === 'block' || mode === 'each_request') {
      compressionMode = mode;
      const radios = document.querySelectorAll('input[name="compression-mode"]');
      radios.forEach(r => { r.checked = (r.value === mode); });
      updateCompressionModeUI(mode);
    }
    const ratio = parseFloat(result[STORAGE_KEYS.COMPRESSION_TOKEN_RATIO]);
    if (ratio >= 0.5 && ratio <= 1.0) {
      compressionTokenRatio = ratio;
      const ratioInput = document.getElementById('compression-token-ratio');
      if (ratioInput) ratioInput.value = ratio.toFixed(2);
    }
  });
}

/**
 * 更新压缩模式 UI（提示文本 + 阈值输入可见性）
 */
function updateCompressionModeUI(mode) {
  const hint = document.getElementById('compression-mode-hint');
  if (hint) {
    hint.textContent = mode === 'each_request'
      ? '每次请求时将缓存摘要与未压缩轮次合并为新摘要，原始窗口从 lastCompressedRound 起逐渐增长。'
      : '每 N 轮压缩一次历史对话，保留前 N 轮摘要 + 后续增量原始消息，压缩异步执行不阻塞请求。';
  }
  const ratioGroup = document.getElementById('compression-token-ratio-group');
  if (ratioGroup) {
    ratioGroup.style.display = mode === 'each_request' ? '' : 'none';
  }
}

/**
 * 绑定压缩模式单选按钮事件
 */
function bindCompressionModeEvents() {
  const radios = document.querySelectorAll('input[name="compression-mode"]');
  radios.forEach(radio => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        saveCompressionMode(radio.value);
        updateCompressionModeUI(radio.value);
      }
    });
  });
  const ratioInput = document.getElementById('compression-token-ratio');
  if (ratioInput) {
    ratioInput.addEventListener('change', () => {
      const val = parseFloat(ratioInput.value);
      if (!isNaN(val) && val >= 0.5 && val <= 1.0) {
        saveCompressionTokenRatio(val);
      } else {
        ratioInput.value = compressionTokenRatio.toFixed(2);
      }
    });
  }
}

/**
 * 加载助手历史
 */
async function loadAssistantHistory() {
  await waitForConversations(); // P1.3.1: 确保会话加载完成
  
  messageHistory = [];
  if (conversationHistories[currentAssistantIndex]) {
    messageHistory = [...conversationHistories[currentAssistantIndex]];
  }
  
  DOM.messagesContainer.innerHTML = '';
  
  if (messageHistory.length === 0) {
    clearChat();
    return;
  }
  
  // Hide welcome screen
  if (DOM.welcomeScreen) DOM.welcomeScreen.style.display = 'none';
  
  // Render each message
  messageHistory.forEach((msg, index) => {
    const div = document.createElement('div');
    div.className = 'message ' + (msg.role === 'user' ? 'user' : msg.role === 'assistant' ? 'ai' : 'system-msg');
    const msgUid = msg.uid || nextMessageUid();
    if (!msg.uid) msg.uid = msgUid;
    div.dataset.messageUid = msgUid; // P1.3.2: 使用唯一 ID 替代数组索引
    
    const row = document.createElement('div');
    row.className = 'msg-row';
    
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    
    const content = document.createElement('div');
    content.className = 'msg-content';
    
    if (msg.role === 'user') {
      avatar.textContent = '👤';
      
      let textContent = '';
      let imageBase64 = null;
      
      if (typeof msg.content === 'object' && msg.content.type === 'image_url') {
        imageBase64 = msg.content.image_url.url;
      } else if (Array.isArray(msg.content)) {
        msg.content.forEach(item => {
          if (item.type === 'text') textContent += item.text;
          if (item.type === 'image_url') imageBase64 = item.image_url.url;
        });
      } else {
        textContent = msg.content;
      }
      
      if (imageBase64) {
        const img = document.createElement('img');
        img.src = imageBase64;
        img.className = 'msg-image';
        img.title = '点击放大查看';
        img.addEventListener('click', () => openImageViewer(imageBase64));
        content.appendChild(img);
      }
      
      if (textContent) {
        const textDiv = document.createElement('div');
        textDiv.textContent = textContent;
        content.appendChild(textDiv);
      }
    } else if (msg.role === 'assistant') {
      avatar.textContent = '⚡';
      div.dataset.rawContent = msg.content || '';
      
      if (typeof MarkdownRenderer !== 'undefined' && MarkdownRenderer.getMarkdownRenderEnabled()) {
        const html = MarkdownRenderer.renderMarkdownHTML(msg.content);
        content.innerHTML = html;
        MarkdownRenderer.addCopyButtonsToCodeBlocks(content);
        MarkdownRenderer.postProcessMermaid(content).then(() => {
          MarkdownRenderer.postProcessMath(content);
        });
      } else {
        content.textContent = msg.content;
      }
    } else {
      avatar.textContent = '⚠️';
      content.textContent = msg.content;
    }
    
    // Row: avatar + content
    row.appendChild(avatar);
    row.appendChild(content);
    div.appendChild(row);
    
    // Truncation warning (for saved messages with finish_reason = "length")
    if (msg.role === 'assistant' && msg.finishReason === 'length') {
      const warn = document.createElement('div');
      warn.className = 'msg-truncation-warn';
      warn.textContent = '⚠️ 回复内容被截断（达到 max_tokens 上限），请增大模型配置中的 max_tokens 参数';
      div.appendChild(warn);
    }
    
    // Actions row: copy + copy raw + delete + elapsed
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    
    const copyBtn = document.createElement('button');
    copyBtn.className = 'msg-action-btn copy-btn';
    copyBtn.textContent = '📋';
    copyBtn.title = '复制';
    copyBtn.addEventListener('click', () => {
      const textToCopy = msg.role === 'assistant' ? content.innerText : content.innerText;
      navigator.clipboard.writeText(textToCopy).then(() => {
        copyBtn.classList.add('copied');
        copyBtn.textContent = '✓';
        setTimeout(() => {
          copyBtn.classList.remove('copied');
          copyBtn.textContent = '📋';
        }, 1500);
      });
    });
    
    const copyRawBtn = document.createElement('button');
    copyRawBtn.className = 'msg-action-btn copy-raw-btn';
    copyRawBtn.textContent = '📝';
    copyRawBtn.title = '复制原文';
    copyRawBtn.addEventListener('click', () => {
      const rawText = div.dataset.rawContent || content.innerText;
      navigator.clipboard.writeText(rawText).then(() => {
        copyRawBtn.classList.add('copied');
        copyRawBtn.textContent = '✓';
        setTimeout(() => {
          copyRawBtn.classList.remove('copied');
          copyRawBtn.textContent = '📝';
        }, 1500);
      });
    });
    
    const deleteBtn2 = document.createElement('button');
    deleteBtn2.className = 'msg-action-btn delete-btn';
    deleteBtn2.textContent = '✕';
    deleteBtn2.title = '删除';
    deleteBtn2.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteMessageByUid(msgUid);
    });
    
    actions.appendChild(copyBtn);
    actions.appendChild(copyRawBtn);
    actions.appendChild(deleteBtn2);
    
    // "查看失败原因" button (when finish_reason is not "stop")
    if (msg.role === 'assistant' && msg.finishReason && msg.finishReason !== 'stop') {
      const reasonBtn = document.createElement('button');
      reasonBtn.className = 'msg-action-btn reason-btn';
      reasonBtn.textContent = '🔍';
      reasonBtn.title = '查看失败原因 (finish_reason=' + msg.finishReason + ')';
      reasonBtn.addEventListener('click', () => {
        showReasoningDialog(msg.finishReason, msg.reasoningContent);
      });
      actions.appendChild(reasonBtn);
    }
    
    // Elapsed time badge for AI messages
    if (msg.role === 'assistant' && msg.elapsed !== undefined && msg.elapsed !== null) {
      const timeBadge = document.createElement('span');
      timeBadge.className = 'msg-elapsed';
      timeBadge.textContent = Number(msg.elapsed).toFixed(1) + 's';
      actions.appendChild(timeBadge);
    }
    
    div.appendChild(actions);
    DOM.messagesContainer.appendChild(div);
  });
  
  DOM.messagesContainer.scrollTop = DOM.messagesContainer.scrollHeight;
}
