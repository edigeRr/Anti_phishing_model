// background.js - Исправленная версия
chrome.runtime.onInstalled.addListener(() => {
  console.log('PhishShield ML extension installed');
  
  // Создаем контекстное меню для ссылок
  chrome.contextMenus.create({
    id: "scanLink",
    title: "🔍 Scan link with PhishShield",
    contexts: ["link"]
  });
  
  // Создаем контекстное меню для страницы
  chrome.contextMenus.create({
    id: "scanPage", 
    title: "🔍 Scan this page with PhishShield",
    contexts: ["page"]
  });
  
  // Создаем контекстное меню для выделенного текста (URL)
  chrome.contextMenus.create({
    id: "scanSelected",
    title: "🔍 Scan selected text as URL",
    contexts: ["selection"]
  });
});

// Обработчик кликов по контекстному меню
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "scanLink") {
    scanUrl(info.linkUrl, tab.id, 'link');
  } else if (info.menuItemId === "scanPage") {
    scanUrl(tab.url, tab.id, 'page');
  } else if (info.menuItemId === "scanSelected") {
    const selectedText = info.selectionText.trim();
    // Проверяем, похож ли выделенный текст на URL
    if (isValidUrl(selectedText)) {
      scanUrl(selectedText, tab.id, 'selection');
    } else {
      // Показываем ошибку
      chrome.tabs.sendMessage(tab.id, {
        action: "showError",
        message: "Selected text doesn't appear to be a valid URL"
      });
    }
  }
});

// Проверка валидности URL
function isValidUrl(string) {
  try {
    new URL(string);
    return true;
  } catch (_) {
    return false;
  }
}

// Функция сканирования URL
async function scanUrl(url, tabId, source) {
  try {
    console.log(`PhishShield: Scanning ${source} - ${url}`);
    
    const response = await fetch('http://localhost:5000/api/v1/predict', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: url })
    });
    
    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`);
    }
    
    const result = await response.json();
    
    console.log(`PhishShield: Result for ${url} - ${result.verdict} (${result.score})`);
    
    // Отправляем результат в content script
    chrome.tabs.sendMessage(tabId, {
      action: "showScanResult",
      url: url,
      result: result,
      source: source
    });
    
  } catch (error) {
    console.error('PhishShield: Scan failed:', error);
    
    // Отправляем ошибку в content script
    chrome.tabs.sendMessage(tabId, {
      action: "showError", 
      message: "PhishShield backend is not available. Make sure the server is running on localhost:5000"
    });
  }
}

// Обработчик клика по иконке расширения
chrome.action.onClicked.addListener((tab) => {
  scanUrl(tab.url, tab.id, 'toolbar');
});

// Сообщаем о запуске
chrome.runtime.onStartup.addListener(() => {
  console.log('PhishShield starting up');
});