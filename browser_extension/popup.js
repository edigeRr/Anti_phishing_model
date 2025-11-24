// popup.js с системой фидбэка
document.addEventListener('DOMContentLoaded', function() {
  // Проверяем доступность бэкенда
  checkBackendStatus();
  
  document.getElementById('scan').addEventListener('click', scanCurrentPage);
  document.getElementById('feedback').addEventListener('click', showFeedbackDialog);
});

async function checkBackendStatus() {
  try {
    const response = await fetch('http://localhost:5000/api/v1/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({url: 'https://www.google.com'}),
      signal: AbortSignal.timeout(3000)
    });
    
    const statusElement = document.getElementById('status');
    if (response.ok) {
      statusElement.textContent = '✅ Backend: Connected';
      statusElement.style.color = 'green';
    } else {
      statusElement.textContent = '❌ Backend: Error';
      statusElement.style.color = 'red';
    }
  } catch (error) {
    document.getElementById('status').textContent = '❌ Backend: Offline';
    document.getElementById('status').style.color = 'red';
  }
}

async function scanCurrentPage() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!tab || !tab.url) { 
    alert('No active tab found'); 
    return; 
  }
  
  const scanButton = document.getElementById('scan');
  const originalText = scanButton.textContent;
  scanButton.textContent = 'Scanning...';
  scanButton.disabled = true;
  
  try {
    const response = await fetch('http://localhost:5000/api/v1/predict', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url: tab.url})
    });
    
    if (!response.ok) throw new Error('Backend not responding');
    
    const result = await response.json();
    showScanResult(tab.url, result);
    
  } catch (error) {
    alert('Error: PhishShield backend is not available.\n\nMake sure server is running on localhost:5000');
    scanButton.textContent = originalText;
    scanButton.disabled = false;
  }
}

function showScanResult(url, result) {
  const color = getColorForVerdict(result.verdict);
  const background = getBackgroundForVerdict(result.verdict);
  
  document.body.innerHTML = `
    <h3>PhishShield Result</h3>
    <div style="
      padding: 15px; 
      border: 2px solid ${color};
      border-radius: 8px; 
      margin: 10px 0;
      background: ${background};
    ">
      <strong>Verdict:</strong> ${result.verdict.toUpperCase()}<br>
      <strong>Score:</strong> ${result.score.toFixed(3)}<br>
      <strong>URL:</strong> <small>${url.substring(0, 40)}...</small>
    </div>
    
    <div style="margin: 15px 0; padding: 10px; background: #f5f5f5; border-radius: 6px;">
      <p style="margin: 0 0 10px 0; font-size: 12px;"><strong>Is this correct?</strong></p>
      <button id="feedback-correct" style="
        background: #4CAF50; color: white; border: none; padding: 6px 12px; 
        margin: 2px; border-radius: 4px; font-size: 11px; cursor: pointer;
      ">✅ Correct</button>
      <button id="feedback-wrong-safe" style="
        background: #FF9800; color: white; border: none; padding: 6px 12px; 
        margin: 2px; border-radius: 4px; font-size: 11px; cursor: pointer;
      ">🛡️ Should be Safe</button>
      <button id="feedback-wrong-phishing" style="
        background: #F44336; color: white; border: none; padding: 6px 12px; 
        margin: 2px; border-radius: 4px; font-size: 11px; cursor: pointer;
      ">🚫 Should be Blocked</button>
    </div>
    
    <button id="rescan" style="margin-top: 10px; width: 100%;">Scan Another Page</button>
  `;
  
  // Обработчики фидбэка
  document.getElementById('feedback-correct').addEventListener('click', () => {
    submitFeedback(url, result.verdict, result.score, result.verdict, 'Correct classification');
  });
  
  document.getElementById('feedback-wrong-safe').addEventListener('click', () => {
    submitFeedback(url, 'safe', result.score, result.verdict, 'Model false positive');
  });
  
  document.getElementById('feedback-wrong-phishing').addEventListener('click', () => {
    submitFeedback(url, 'block', result.score, result.verdict, 'Model false negative');
  });
  
  document.getElementById('rescan').addEventListener('click', () => {
    window.location.reload();
  });
}

async function submitFeedback(url, userVerdict, modelScore, modelVerdict, comment = '') {
  try {
    const response = await fetch('http://localhost:5000/api/v1/feedback', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        url: url,
        user_verdict: userVerdict,
        model_verdict: modelVerdict,
        model_score: modelScore,
        user_comment: comment,
        page_title: 'Popup Feedback'
      })
    });
    
    if (response.ok) {
      alert('Thank you for your feedback! 🙏');
    } else {
      alert('Failed to submit feedback');
    }
  } catch (error) {
    alert('Error submitting feedback');
  }
}

function showFeedbackDialog() {
  chrome.tabs.create({url: 'http://localhost:5000/dashboard'});
}

function getColorForVerdict(verdict) {
  switch(verdict) {
    case 'safe': return '#4CAF50';
    case 'suspicious': return '#FF9800';
    case 'block': return '#F44336';
    default: return '#9E9E9E';
  }
}

function getBackgroundForVerdict(verdict) {
  switch(verdict) {
    case 'safe': return '#E8F5E8';
    case 'suspicious': return '#FFF3E0';
    case 'block': return '#FFEBEE';
    default: return '#F5F5F5';
  }
}