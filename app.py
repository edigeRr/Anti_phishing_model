import csv
import os
from datetime import datetime

import joblib
from flask import Flask, jsonify, render_template_string, request
from flask_cors import CORS

from features import extract_features
from train_model import FEEDBACK_PATH, MODEL_PATH

app = Flask(__name__)
CORS(app)

model = joblib.load(MODEL_PATH) if os.path.exists(MODEL_PATH) else None

DASHBOARD = """<html><body><h2>PhishShield Dashboard</h2><p>Model loaded: {{ model_loaded }}</p>
<form method="post" action="/simulate">URL: <input name="url" size="80"><input type="submit" value="Check"></form>
{% if result %}<pre>{{ result }}</pre>{% endif %}</body></html>"""


def read_data():
    return request.get_json(silent=True) or request.form.to_dict()


def heuristic_score(url):
    score = min(1.0, url.count('@') * 0.2)
    if len(url) > 100:
        score += 0.3
    if 'xn--' in url:
        score += 0.4
    if any(tld in url for tld in ['.xyz', '.top', '.ru', '.click', '.work']):
        score += 0.25
    return min(1.0, score)


def evaluate(url):
    if model is None:
        score = heuristic_score(url)
    else:
        score = float(model.predict_proba([extract_features(url)])[0][1])
    verdict = 'safe' if score < 0.5 else 'suspicious' if score < 0.75 else 'block'
    return {'score': score, 'verdict': verdict}


@app.post('/api/v1/predict')
def predict():
    url = (read_data().get('url') or '').strip()
    if not url:
        return jsonify({'error': 'No URL provided'}), 400
    return jsonify({'url': url, 'model_loaded': model is not None, **evaluate(url)})


@app.post('/api/v1/scan_batch')
def scan_batch():
    elements = read_data().get('elements') or []
    return jsonify({'results': [
        {'id': item.get('id'), **evaluate(item.get('href') or item.get('page_url') or '')}
        for item in elements
    ]})


@app.post('/api/v1/feedback')
def feedback():
    data = read_data()
    url = (data.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'URL is required'}), 400
    fields = ['user_verdict', 'model_verdict', 'model_score', 'page_title', 'user_comment']
    row = {'timestamp': datetime.now().isoformat(), 'url': url}
    row.update({field: data.get(field, '') for field in fields})
    is_new = not os.path.exists(FEEDBACK_PATH)
    with open(FEEDBACK_PATH, 'a', newline='', encoding='utf-8') as file:
        writer = csv.DictWriter(file, fieldnames=row.keys())
        if is_new:
            writer.writeheader()
        writer.writerow(row)
    return jsonify({'status': 'success'})


@app.get('/api/v1/feedback/stats')
def feedback_stats():
    rows = []
    if os.path.exists(FEEDBACK_PATH):
        with open(FEEDBACK_PATH, encoding='utf-8') as file:
            rows = list(csv.DictReader(file))
    stats = {f'user_{v}': sum(r['user_verdict'] == v for r in rows) for v in ['safe', 'suspicious', 'block']}
    return jsonify({'total': len(rows), **stats})


@app.get('/dashboard')
def dashboard():
    return render_template_string(DASHBOARD, model_loaded=model is not None)


@app.post('/simulate')
def simulate():
    url = (read_data().get('url') or '').strip()
    result = {'url': url, **evaluate(url)} if url else {'error': 'No URL provided'}
    return render_template_string(DASHBOARD, model_loaded=model is not None, result=result)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000)
