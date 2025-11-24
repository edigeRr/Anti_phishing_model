import os, joblib, time, json
from flask import Flask, request, jsonify, render_template_string
from urllib.parse import urlparse
import numpy as np
from flask_cors import CORS


MODEL_PATH = 'phish_model.pkl'

app = Flask(__name__)            # 👈 создаём Flask-приложение
CORS(app)                        # 👈 теперь можно вызывать CORS(app)

# Feature extraction for URL-based model
def extract_features(url):
    try:
        parsed = urlparse(url)
        host = parsed.netloc.lower()
        path = parsed.path.lower()
    except:
        host = ''
        path = ''
    f = {}
    f['url_length'] = len(url)
    f['host_length'] = len(host)
    f['count_dots'] = host.count('.')
    f['count_at'] = url.count('@')
    f['count_hyphen'] = url.count('-')
    f['has_xn'] = 1 if 'xn--' in host else 0
    f['count_pct'] = url.count('%')
    f['count_qm'] = url.count('?')
    # simple brand tokens check
    brands = ['paypal','google','bank','apple','amazon','facebook','microsoft']
    f['brand_in_path'] = int(any(b in path for b in brands))
    return f

def features_to_vector(f):
    keys = ['url_length','host_length','count_dots','count_at','count_hyphen','has_xn','count_pct','count_qm','brand_in_path']
    return [f.get(k,0) for k in keys]

# Load model if available
# Load model if available (supports new format {'model':..., 'feature_names':[...]})
model = None
MODEL_FEATURES = None

if os.path.exists(MODEL_PATH):
    try:
        loaded = joblib.load(MODEL_PATH)
        # Support two formats:
        # 1) new format: dict with keys 'model' and 'feature_names'
        # 2) old format: raw sklearn estimator
        if isinstance(loaded, dict) and 'model' in loaded and 'feature_names' in loaded:
            model = loaded['model']
            MODEL_FEATURES = loaded['feature_names']
            print('Loaded ML model + feature names from', MODEL_PATH)
        else:
            # assume it's a raw estimator
            model = loaded
            # try to get feature names from estimator (if sklearn exposes them)
            try:
                MODEL_FEATURES = list(model.feature_names_in_)
                print('Loaded ML model and feature_names_in_ found.')
            except Exception:
                # fallback: use default keys defined below (must match training)
                MODEL_FEATURES = None
                print('Loaded ML model (no feature names stored). Will use default feature order if possible.')
    except Exception as e:
        print('Failed to load model, falling back to heuristic:', e)
        model = None
else:
    print('No model found, using heuristic only')

def features_to_vector_ordered(fdict):
    """
    Возвращает список значений признаков в порядке MODEL_FEATURES.
    Если MODEL_FEATURES is None — использует локальный ключ-список (как в старой реализации).
    """
    # If we have model's feature names saved, use them
    if MODEL_FEATURES:
        return [fdict.get(name, 0) for name in MODEL_FEATURES]
    # fallback to legacy fixed order (must match what training used if feature names not saved)
    legacy_keys = ['url_length','host_length','count_dots','count_at','count_hyphen','has_xn','count_pct','count_qm','brand_in_path']
    return [fdict.get(k, 0) for k in legacy_keys]

from flask import request, jsonify

@app.route('/api/v1/feedback', methods=['POST'])
def feedback():
    """Endpoint для получения обратной связи от пользователей"""
    try:
        data = request.get_json(silent=True) or request.form.to_dict() or {}
        
        url = data.get('url', '').strip()
        user_verdict = data.get('user_verdict', '').strip()  # 'safe', 'suspicious', 'block'
        model_verdict = data.get('model_verdict', '').strip()
        model_score = data.get('model_score', 0)
        page_title = data.get('page_title', '')
        user_comment = data.get('user_comment', '')
        
        if not url:
            return jsonify({'error': 'URL is required'}), 400
            
        # Сохраняем фидбэк в CSV
        feedback_data = {
            'timestamp': datetime.now().isoformat(),
            'url': url,
            'user_verdict': user_verdict,
            'model_verdict': model_verdict,
            'model_score': float(model_score),
            'page_title': page_title,
            'user_comment': user_comment,
            'user_agent': request.headers.get('User-Agent', '')
        }
        
        # Записываем в CSV файл
        file_exists = os.path.isfile(FEEDBACK_PATH)
        with open(FEEDBACK_PATH, 'a', newline='', encoding='utf-8') as f:
            writer = csv.DictWriter(f, fieldnames=feedback_data.keys())
            if not file_exists:
                writer.writeheader()
            writer.writerow(feedback_data)
        
        print(f"✅ Feedback received: {url} - User: {user_verdict}, Model: {model_verdict}")
        
        return jsonify({
            'status': 'success',
            'message': 'Thank you for your feedback!'
        })
        
    except Exception as e:
        print(f"❌ Error saving feedback: {e}")
        return jsonify({'error': 'Failed to save feedback'}), 500

@app.route('/api/v1/feedback/stats', methods=['GET'])
def feedback_stats():
    """Статистика по фидбэку"""
    try:
        if not os.path.exists(FEEDBACK_PATH):
            return jsonify({'total': 0, 'stats': {}})
            
        with open(FEEDBACK_PATH, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            feedbacks = list(reader)
            
        stats = {
            'total': len(feedbacks),
            'user_safe': len([f for f in feedbacks if f.get('user_verdict') == 'safe']),
            'user_suspicious': len([f for f in feedbacks if f.get('user_verdict') == 'suspicious']),
            'user_block': len([f for f in feedbacks if f.get('user_verdict') == 'block']),
        }
        
        return jsonify(stats)
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/v1/scan_batch', methods=['POST'])
def scan_batch():
    # Поддержка JSON и form-data
    data = request.get_json(silent=True) or request.form.to_dict() or {}
    elements = data.get('elements') or []

    results = []
    for el in elements:
        el_id = el.get('id')
        href = el.get('href') or el.get('page_url') or ''
        # получаем score: если модель загружена — используем её, иначе эвристика
        try:
            if model is not None:
                f = extract_features(href)
                v = features_to_vector_ordered(f)

                try:
                    score = float(model.predict_proba([v])[0][1])
                except Exception:
                    score = float(model.predict([v])[0])
            else:
                score = heuristic_score(href)
        except Exception as e:
            score = 0.0  # на случай ошибки — считаем безопасным
        verdict = 'safe' if score < 0.5 else ('suspicious' if score < 0.75 else 'block')
        results.append({'id': el_id, 'score': score, 'verdict': verdict})

    return jsonify({'results': results})

def heuristic_score(url):
    score = 0.0
    score += min(1.0, url.count('@')*0.2)
    if len(url) > 100: score += 0.3
    if 'xn--' in url: score += 0.4
    if any(t in url for t in ['.xyz','.top','.ru','.click','.work']): score += 0.25
    return min(1.0, score)

@app.route('/api/v1/predict', methods=['POST'])
def predict():
    # Безопасное чтение данных — поддержка JSON и form-data
    data = {}
    if request.is_json:
        try:
            data = request.get_json(silent=True) or {}
        except Exception:
            data = {}
    else:
        # Поддержка обычных HTML-форм (dashboard)
        data = request.form.to_dict() or {}

    url = (data.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'No URL provided'}), 400

    # Получаем оценку: если модель загружена — используем её, иначе эвристика
    global model
    try:
        if model is not None:
            f = extract_features(url)
            X = [features_to_vector_ordered(f)]

            # predict_proba может выбросить, поэтому try/except
            try:
                score = float(model.predict_proba(X)[0][1])
            except Exception:
                score = float(model.predict(X)[0])
        else:
            score = heuristic_score(url)
    except Exception as e:
        # На случай внутренних ошибок: не ломать API
        return jsonify({'error': 'Internal error', 'detail': str(e)}), 500

    verdict = 'safe' if score < 0.5 else ('suspicious' if score < 0.75 else 'block')
    return jsonify({'url': url, 'score': score, 'verdict': verdict, 'model_loaded': bool(model)})

DASH = """<html><body><h2>PhishShield ML MVP Dashboard</h2><p>Model loaded: {{model_loaded}}</p><form method='post' action='/simulate'>URL:<input name='url' size=80><input type='submit' value='Simulate'></form>{% if res %}<h3>Result</h3><pre>{{res}}</pre>{% endif %}</body></html>"""

@app.route('/dashboard')
def dashboard():
    return render_template_string(DASH, model_loaded= os.path.exists(MODEL_PATH))

@app.route('/simulate', methods=['POST'])
def simulate():
    # Поддержка и JSON, и form-data для совместимости
    data = {}
    if request.is_json:
        try:
            data = request.get_json(silent=True) or {}
        except Exception:
            data = {}
    else:
        data = request.form.to_dict() or {}

    url = (data.get('url') or '').strip()
    if not url:
        return render_template_string(DASH, model_loaded=os.path.exists(MODEL_PATH), res={'error':'No URL provided'})

    # Вычисление результата (reuse logic from predict)
    try:
        if model is not None:
            f = extract_features(url)
            v = features_to_vector_ordered(f)
            try:
                score = float(model.predict_proba([v])[0][1])
            except Exception:
                score = float(model.predict([v])[0])
        else:
            score = heuristic_score(url)
    except Exception as e:
        return render_template_string(DASH, model_loaded=os.path.exists(MODEL_PATH), res={'error':'Internal error', 'detail': str(e)})

    res = {'url': url, 'score': score, 'verdict': 'safe' if score < 0.5 else ('suspicious' if score < 0.75 else 'block')}
    return render_template_string(DASH, model_loaded=os.path.exists(MODEL_PATH), res=res)

if __name__=='__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
