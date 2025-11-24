import os, joblib, argparse, csv, sys
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, roc_auc_score
from urllib.parse import urlparse
import requests, zipfile, io, tempfile

SAMPLE_CSV = 'sample_dataset.csv'
MODEL_PATH = 'phish_model.pkl'

def extract_features(url):
    try:
        p = urlparse(url)
        host = p.netloc.lower(); path = p.path.lower()
    except:
        host=''; path=''
    return {
        'url_length': len(url),
        'host_length': len(host),
        'count_dots': host.count('.'),
        'count_at': url.count('@'),
        'count_hyphen': url.count('-'),
        'has_xn': 1 if 'xn--' in host else 0,
        'count_pct': url.count('%'),
        'count_qm': url.count('?'),
        'brand_in_path': int(any(b in path for b in ['paypal','google','bank','apple','amazon','facebook','microsoft']))
    }

def build_features_from_csv(input_csv, out_csv='features.csv'):
    rows = []
    with open(input_csv, newline='', encoding='utf-8') as f:
        dr = csv.DictReader(f)
        for r in dr:
            url = r.get('url') or r.get('URL') or r.get('link') or r.get('domain')
            label = r.get('label') or r.get('phish') or r.get('is_phish') or r.get('is_phishing') or r.get('phishing')
            if url is None or label is None:
                continue
            feat = extract_features(url)
            feat['label'] = int(label)
            feat['url'] = url
            rows.append(feat)
    df = pd.DataFrame(rows)
    df.to_csv(out_csv, index=False)
    print('Wrote', out_csv)
    return out_csv

def download_phishtank_csv(api_key, out='phishtank_urls.csv'):
    # PhishTank provides data via API; developer_info has instructions. This function expects an API key.
    # We'll attempt to download the CSV feed if available.
    print('Attempting to download PhishTank data (requires API key)')
    url = f'https://data.phishtank.com/data/online-valid.csv'  # public endpoint sometimes available
    # If the above doesn't work, users should follow PhishTank developer docs.
    r = requests.get(url, timeout=30)
    if r.status_code == 200 and len(r.content)>100:
        open(out, 'wb').write(r.content)
        print('Downloaded PhishTank CSV to', out)
        return out
    else:
        raise RuntimeError('Failed to download PhishTank CSV. Status:'+str(r.status_code))

def train(args):
    # If API key provided, try to download PhishTank; otherwise use sample
    csv_input = SAMPLE_CSV
    if args.use_phishtank:
        try:
            csv_input = download_phishtank_csv(None)
        except Exception as e:
            print('Download failed, falling back to sample dataset. Error:', e)
            csv_input = SAMPLE_CSV
    feats = build_features_from_csv(csv_input, out_csv='features.csv')
    df = pd.read_csv(feats)
    X = df.drop(['label','url'], axis=1)
    y = df['label']
    feature_names = list(X.columns)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = GradientBoostingClassifier(n_estimators=100, random_state=42)
    model.fit(X_train, y_train)
    preds = model.predict(X_test)
    proba = model.predict_proba(X_test)[:,1]

    print(classification_report(y_test, preds))
    print('ROC AUC:', roc_auc_score(y_test, proba))

    joblib.dump({'model': model, 'feature_names': feature_names}, MODEL_PATH)
    print('✅ Model + feature names saved to', MODEL_PATH)


if __name__=='__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--use-phishtank', action='store_true', help='Attempt to download PhishTank CSV (may require API/access).')
    args = p.parse_args()
    train(args)
