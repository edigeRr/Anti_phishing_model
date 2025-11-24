// content_script.js - PhishShield (исправленная версия)
(function(){
  const BACKEND = 'http://localhost:5000';
  const SCAN_ENDPOINT = BACKEND + '/api/v1/scan_batch';
  const FEEDBACK_ENDPOINT = BACKEND + '/api/v1/feedback';
  const BATCH_SIZE = 30;
  const DEBOUNCE_MS = 1200;
  let pendingTimer = null;
  let elementIdCounter = 1;
  let isBackendAvailable = false;
  let currentPageResults = null;


  // Проверка доступности бэкенда
  async function checkBackend() {
    try {
      const testResponse = await fetch(BACKEND + '/api/v1/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://www.google.com' }),
        signal: AbortSignal.timeout(3000)
      });
      isBackendAvailable = testResponse.ok;
      console.log('PhishShield: Backend available:', isBackendAvailable);
    } catch (error) {
      isBackendAvailable = false;
      console.warn('PhishShield: Backend not available');
    }
  }

  function genId(){
    return 'phs-id-' + (elementIdCounter++);
  }

  function collectElements(){
    if (!isBackendAvailable) return [];
    
    const elements = [];
    
    // Собираем только ссылки с полными URL
    document.querySelectorAll('a[href]').forEach(a => {
      try {
        const href = a.getAttribute('href') || '';
        
        // Пропускаем некликабельные ссылки
        if (href.startsWith('mailto:') || 
            href.startsWith('javascript:') || 
            href.startsWith('#') ||
            href.trim() === '') {
          return;
        }

        // Преобразуем относительные URL в абсолютные
        let fullUrl;
        try {
          fullUrl = new URL(href, window.location.href).href;
        } catch (e) {
          return; // Пропускаем невалидные URL
        }

        // Пропускаем внутренние ссылки того же домена
        if (new URL(fullUrl).hostname === window.location.hostname) {
          return;
        }

        let id = a.getAttribute('data-phs-id');
        if(!id){ 
          id = genId(); 
          a.setAttribute('data-phs-id', id); 
        }
        
        elements.push({
          id,
          tag: 'a',
          href: fullUrl,
          text: (a.textContent || '').trim().slice(0, 100)
        });
      } catch (error) {
        console.warn('PhishShield: Error processing link:', error);
      }
    });

    // Собираем формы с паролями
    document.querySelectorAll('form').forEach(f => {
      const hasPassword = !!f.querySelector('input[type="password"]');
      if (hasPassword) {
        let id = f.getAttribute('data-phs-id');
        if(!id){ 
          id = genId(); 
          f.setAttribute('data-phs-id', id); 
        }
        
        elements.push({
          id,
          tag: 'form',
          href: window.location.href,
          text: 'Password form'
        });
      }
    });

    // Добавляем текущую страницу для проверки
    const pageId = 'phs-page-url';
    elements.unshift({ 
      id: pageId, 
      tag: 'page', 
      href: window.location.href, 
      text: document.title || '' 
    });

    return elements.slice(0, BATCH_SIZE);
  }

  function addHighlight(el, verdict, score){
    if(!el) return;
    
    // Убираем старые классы
    el.classList.remove('phs-suspicious', 'phs-block');
    el.removeAttribute('data-phs-score');
    
    // Добавляем соответствующий класс
    if(verdict === 'suspicious') {
      el.classList.add('phs-suspicious');
      el.setAttribute('data-phs-score', score.toFixed(2));
    } else if(verdict === 'block') {
      el.classList.add('phs-block');
      el.setAttribute('data-phs-score', score.toFixed(2));
      
      // Для заблокированных ссылок добавляем обработчик клика
      if (el.tagName.toLowerCase() === 'a') {
        el.addEventListener('click', function(e) {
          e.preventDefault();
          showOverlay('PhishShield заблокировал переход на подозрительную ссылку: ' + el.href);
        });
      }
    }
    
    setupTooltip(el, verdict, score);
  }

  function setupTooltip(el, verdict, score) {
    // Убираем старые обработчики
    el.removeEventListener('mouseenter', el._phsMouseEnter);
    el.removeEventListener('mouseleave', el._phsMouseLeave);
    
    const mouseEnterHandler = function(e) {
      const tip = document.createElement('div');
      tip.className = 'phs-tooltip';
      tip.textContent = `${verdict.toUpperCase()} (score: ${score.toFixed(2)})`;
      tip.style.position = 'fixed';
      tip.style.left = (e.pageX + 15) + 'px';
      tip.style.top = (e.pageY + 15) + 'px';
      tip.style.zIndex = '2147483647';
      
      document.body.appendChild(tip);
      el._phsCurrentTooltip = tip;
    };
    
    const mouseLeaveHandler = function() {
      if (el._phsCurrentTooltip) {
        el._phsCurrentTooltip.remove();
        el._phsCurrentTooltip = null;
      }
    };
    
    el.addEventListener('mouseenter', mouseEnterHandler);
    el.addEventListener('mouseleave', mouseLeaveHandler);
    
    // Сохраняем ссылки для последующего удаления
    el._phsMouseEnter = mouseEnterHandler;
    el._phsMouseLeave = mouseLeaveHandler;
  }

  function showNotification(message, type = 'info') {
    // Убираем существующие уведомления
    const existingNotif = document.querySelector('.phs-notification');
    if (existingNotif) existingNotif.remove();
    
    const notif = document.createElement('div');
    notif.className = `phs-notification phs-${type}`;
    notif.textContent = message;
    notif.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 12px 16px;
      border-radius: 6px;
      color: white;
      font-family: Arial, sans-serif;
      font-size: 14px;
      z-index: 2147483647;
      max-width: 300px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    `;
    
    if (type === 'info') notif.style.background = '#3498db';
    if (type === 'warning') notif.style.background = '#e67e22';
    if (type === 'error') notif.style.background = '#e74c3c';
    
    document.body.appendChild(notif);
    
    setTimeout(() => {
      if (notif.parentNode) notif.parentNode.removeChild(notif);
    }, 5000);
  }

  function showOverlay(message) {
    if(document.getElementById('phs-overlay')) return;
    
    const overlay = document.createElement('div');
    overlay.id = 'phs-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0,0,0,0.8);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2147483647;
      font-family: Arial, sans-serif;
    `;
    
    overlay.innerHTML = `
      <div style="
        background: white;
        padding: 30px;
        border-radius: 12px;
        max-width: 500px;
        text-align: center;
        box-shadow: 0 20px 60px rgba(0,0,0,0.5);
        border: 2px solid #e74c3c;
      ">
        <h2 style="color: #e74c3c; margin: 0 0 15px 0;">⚠️ PhishShield Warning</h2>
        <p style="margin: 0 0 25px 0; font-size: 16px; line-height: 1.5;">${message}</p>
        <div>
          <button id="phs-stay" style="
            padding: 12px 24px;
            border-radius: 6px;
            background: #95a5a6;
            color: white;
            border: none;
            cursor: pointer;
            margin: 0 10px;
            font-size: 14px;
          ">Go Back</button>
          <button id="phs-proceed" style="
            padding: 12px 24px;
            border-radius: 6px;
            background: #e74c3c;
            color: white;
            border: none;
            cursor: pointer;
            margin: 0 10px;
            font-size: 14px;
          ">Proceed Anyway</button>
        </div>
      </div>
    `;
    
    document.body.appendChild(overlay);
    
    document.getElementById('phs-stay').addEventListener('click', () => {
      overlay.remove();
      window.history.back();
    });
    
    document.getElementById('phs-proceed').addEventListener('click', () => {
      overlay.remove();
    });
  }

  async function scanAndHighlight(){
    if (!isBackendAvailable) {
      console.log('PhishShield: Backend not available, skipping scan');
      return;
    }
    
    const elements = collectElements();
    if(elements.length === 0) {
      console.log('PhishShield: No elements to scan');
      return;
    }
    
    console.log('PhishShield: Scanning', elements.length, 'elements');
    
    try {
      const response = await fetch(SCAN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elements: elements }),
        signal: AbortSignal.timeout(10000) // 10 секунд таймаут
      });
      
      if(!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const results = await response.json();
      
      if(!results || !results.results) {
        throw new Error('Invalid response format');
      }
      
      console.log('PhishShield: Received results for', results.results.length, 'elements');
      
      // Применяем результаты
      results.results.forEach(result => {
        if(result.id === 'phs-page-url'){
          if(result.verdict === 'block'){
            showOverlay('PhishShield detected this page as phishing (score: ' + result.score.toFixed(2) + ')');
          }
          return;
        }
        
        const element = document.querySelector('[data-phs-id="' + result.id + '"]');
        if(element){
          addHighlight(element, result.verdict, result.score);
          
          if (result.verdict !== 'safe') {
            console.log('PhishShield: Highlighted', result.id, 'as', result.verdict, 'score:', result.score);
          }
        }
      });
      
    } catch (error) {
      console.warn('PhishShield: Scan failed:', error);
      isBackendAvailable = false; // Помечаем бэкенд как недоступный
    }
  }
  function addHighlight(el, verdict, score){
    if(!el) return;
    
    el.classList.remove('phs-suspicious', 'phs-block');
    el.removeAttribute('data-phs-score');
    el.removeAttribute('data-phs-verdict');
    
    if(verdict === 'suspicious') {
      el.classList.add('phs-suspicious');
      el.setAttribute('data-phs-score', score.toFixed(2));
      el.setAttribute('data-phs-verdict', 'suspicious');
    } else if(verdict === 'block') {
      el.classList.add('phs-block');
      el.setAttribute('data-phs-score', score.toFixed(2));
      el.setAttribute('data-phs-verdict', 'block');
      
      if (el.tagName.toLowerCase() === 'a') {
        el.addEventListener('click', function(e) {
          e.preventDefault();
          showOverlay('PhishShield заблокировал переход на подозрительную ссылку: ' + el.href);
        });
      }
    }
    
    setupTooltip(el, verdict, score);
    
    // Добавляем кнопку фидбэка для подозрительных и заблокированных элементов
    if (verdict !== 'safe') {
      addFeedbackButton(el, verdict, score);
    }
  }

  function addFeedbackButton(el, verdict, score) {
    // Удаляем старую кнопку если есть
    const oldBtn = el.querySelector('.phs-feedback-btn');
    if (oldBtn) oldBtn.remove();
    
    const feedbackBtn = document.createElement('button');
    feedbackBtn.className = 'phs-feedback-btn';
    feedbackBtn.innerHTML = '⚠️';
    feedbackBtn.title = 'Report incorrect classification';
    feedbackBtn.style.cssText = `
      position: absolute;
      top: -8px;
      right: -8px;
      background: #ffeb3b;
      border: 1px solid #ff9800;
      border-radius: 50%;
      width: 20px;
      height: 20px;
      font-size: 10px;
      cursor: pointer;
      z-index: 2147483647;
      display: none;
      padding: 0;
      text-align: center;
      line-height: 18px;
    `;
    
    el.style.position = 'relative';
    el.appendChild(feedbackBtn);
    
    // Показываем кнопку при наведении
    el.addEventListener('mouseenter', function() {
      feedbackBtn.style.display = 'block';
    });
    
    el.addEventListener('mouseleave', function() {
      feedbackBtn.style.display = 'none';
    });
    
    feedbackBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      showFeedbackDialog(el.href, verdict, score, 'element');
    });
  }

  function showFeedbackDialog(url, modelVerdict, modelScore, context = 'page') {
    const dialog = document.createElement('div');
    dialog.className = 'phs-feedback-dialog';
    dialog.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: white;
      padding: 24px;
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.3);
      z-index: 2147483647;
      font-family: Arial, sans-serif;
      max-width: 400px;
      width: 90%;
      border: 2px solid #2196F3;
    `;
    
    dialog.innerHTML = `
      <h3 style="margin: 0 0 16px 0; color: #333;">PhishShield Feedback</h3>
      <p style="margin: 0 0 16px 0; color: #666; font-size: 14px;">
        Model classified this as: <strong>${modelVerdict}</strong> (score: ${modelScore.toFixed(3)})
      </p>
      <p style="margin: 0 0 16px 0; color: #666; font-size: 14px;">
        What's your assessment?
      </p>
      
      <div style="margin-bottom: 16px;">
        <label style="display: block; margin-bottom: 8px;">
          <input type="radio" name="user_verdict" value="safe" style="margin-right: 8px;">
          Safe - This is legitimate
        </label>
        <label style="display: block; margin-bottom: 8px;">
          <input type="radio" name="user_verdict" value="suspicious" style="margin-right: 8px;">
          Suspicious - Might be risky
        </label>
        <label style="display: block; margin-bottom: 16px;">
          <input type="radio" name="user_verdict" value="block" style="margin-right: 8px;">
          Block - Definitely phishing
        </label>
      </div>
      
      <textarea 
        id="phs-feedback-comment" 
        placeholder="Additional comments (optional)" 
        style="
          width: 100%;
          height: 60px;
          padding: 8px;
          border: 1px solid #ddd;
          border-radius: 4px;
          resize: vertical;
          font-family: Arial, sans-serif;
          margin-bottom: 16px;
        "
      ></textarea>
      
      <div style="display: flex; justify-content: flex-end; gap: 8px;">
        <button id="phs-feedback-cancel" style="
          padding: 8px 16px;
          border: 1px solid #ddd;
          background: white;
          border-radius: 4px;
          cursor: pointer;
        ">Cancel</button>
        <button id="phs-feedback-submit" style="
          padding: 8px 16px;
          border: none;
          background: #2196F3;
          color: white;
          border-radius: 4px;
          cursor: pointer;
        ">Submit Feedback</button>
      </div>
    `;
    
    document.body.appendChild(dialog);
    
    // Обработчики кнопок
    document.getElementById('phs-feedback-cancel').addEventListener('click', () => {
      dialog.remove();
    });
    
    document.getElementById('phs-feedback-submit').addEventListener('click', async () => {
      const userVerdict = document.querySelector('input[name="user_verdict"]:checked');
      const comment = document.getElementById('phs-feedback-comment').value;
      
      if (!userVerdict) {
        alert('Please select your assessment');
        return;
      }
      
      await submitFeedback({
        url: url,
        user_verdict: userVerdict.value,
        model_verdict: modelVerdict,
        model_score: modelScore,
        page_title: document.title,
        user_comment: comment
      });
      
      dialog.remove();
      showNotification('Thank you for your feedback!', 'info');
    });
    
    // Закрытие по клику вне диалога
    dialog.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', function closeDialog() {
      dialog.remove();
      document.removeEventListener('click', closeDialog);
    });
  }

  async function submitFeedback(feedbackData) {
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedbackData)
      });
      
      if (!response.ok) {
        throw new Error('Failed to submit feedback');
      }
      
      return await response.json();
    } catch (error) {
      console.error('Feedback submission error:', error);
      showNotification('Failed to submit feedback', 'error');
    }
  }

  // Добавляем кнопку фидбэка для всей страницы
  function addPageFeedbackButton() {
    // Удаляем старую кнопку если есть
    const oldBtn = document.getElementById('phs-page-feedback');
    if (oldBtn) oldBtn.remove();
    
    const feedbackBtn = document.createElement('button');
    feedbackBtn.id = 'phs-page-feedback';
    feedbackBtn.innerHTML = '🔍 Feedback';
    feedbackBtn.title = 'Report page classification';
    feedbackBtn.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #2196F3;
      color: white;
      border: none;
      border-radius: 20px;
      padding: 10px 16px;
      font-size: 12px;
      cursor: pointer;
      z-index: 2147483646;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      font-family: Arial, sans-serif;
      font-weight: bold;
    `;
    
    feedbackBtn.addEventListener('click', () => {
      const pageVerdict = currentPageResults?.find(r => r.id === 'phs-page-url')?.verdict || 'safe';
      const pageScore = currentPageResults?.find(r => r.id === 'phs-page-url')?.score || 0;
      
      showFeedbackDialog(window.location.href, pageVerdict, pageScore, 'page');
    });
    
    document.body.appendChild(feedbackBtn);
  }

  // ... (существующий код setupTooltip, showNotification, showOverlay) ...

  async function scanAndHighlight(){
    if (!isBackendAvailable) {
      console.log('PhishShield: Backend not available, skipping scan');
      return;
    }
    
    const elements = collectElements();
    if(elements.length === 0) {
      console.log('PhishShield: No elements to scan');
      return;
    }
    
    try {
      const response = await fetch(SCAN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elements: elements }),
        signal: AbortSignal.timeout(10000)
      });
      
      if(!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const results = await response.json();
      currentPageResults = results.results;
      
      if(!results || !results.results) {
        throw new Error('Invalid response format');
      }
      
      // Применяем результаты
      results.results.forEach(result => {
        if(result.id === 'phs-page-url'){
          if(result.verdict === 'block'){
            showOverlay('PhishShield detected this page as phishing (score: ' + result.score.toFixed(2) + ')');
          }
          // Добавляем кнопку фидбэка для страницы
          addPageFeedbackButton();
          return;
        }
        
        const element = document.querySelector('[data-phs-id="' + result.id + '"]');
        if(element){
          addHighlight(element, result.verdict, result.score);
        }
      });
      
    } catch (error) {
      console.warn('PhishShield: Scan failed:', error);
      isBackendAvailable = false;
    }
  }
  function scheduleScan(delay = DEBOUNCE_MS){
    if(pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      scanAndHighlight();
    }, delay);
  }

  // Инициализация
  async function initialize() {
    await checkBackend();
    
    if (isBackendAvailable) {
      // Первое сканирование через 2 секунды после загрузки
      setTimeout(() => scheduleScan(2000), 1000);
    } else {
      showNotification('PhishShield: Backend not available', 'error');
    }
  }

  // Слушатель сообщений от background script
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "showScanResult") {
      showNotification(
        `PhishShield: ${request.result.verdict.toUpperCase()} (score: ${request.result.score.toFixed(2)})`,
        request.result.verdict === 'block' ? 'warning' : 'info'
      );
    } else if (request.action === "showError") {
      showNotification(request.message, 'error');
    } else if (request.action === "rescan") {
      scheduleScan(500);
    }
  });

  // Наблюдатель за изменениями DOM
  const observer = new MutationObserver((mutations) => {
    let shouldRescan = false;
    
    for(const mutation of mutations) {
      // Ресканим если добавились новые узлы или изменились атрибуты
      if (mutation.addedNodes.length > 0 || mutation.type === 'attributes') {
        shouldRescan = true;
        break;
      }
    }
    
    if (shouldRescan) {
      scheduleScan();
    }
  });

  // Запускаем когда DOM готов
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }

  // Начинаем наблюдение
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'data-phs-id']
  });

  // Ресканим при переключении на вкладку
  window.addEventListener('focus', () => scheduleScan(1000));

})();