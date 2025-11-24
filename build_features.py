# build_features.py
import os
import pandas as pd
from urllib.parse import urlparse
import re
from difflib import SequenceMatcher
import csv

BRAND_TOKENS = ['paypal','google','youtube','amazon','facebook','apple','microsoft','bank','stripe']

def brand_similarity_score(host):
    host = host.lower()
    parts = host.split('.')
    main = parts[-2] if len(parts) >= 2 else parts[0]
    best = 0.0
    for b in BRAND_TOKENS:
        s = SequenceMatcher(None, main, b).ratio()
        if s > best: best = s
    return best

def extract_features_single(url):
    parsed = urlparse(url)
    host = (parsed.netloc or "").lower()
    path = (parsed.path or "").lower()
    f = {}
    f['url'] = url
    f['url_length'] = len(url)
    f['host_length'] = len(host)
    f['count_dots'] = host.count('.')
    f['count_at'] = url.count('@')
    f['count_hyphen'] = host.count('-') + path.count('-')
    f['has_xn'] = 1 if 'xn--' in host else 0
    f['count_pct'] = url.count('%')
    f['count_qm'] = url.count('?')
    f['brand_sim'] = brand_similarity_score(host)
    f['has_ip'] = 1 if re.match(r"^\\d+\\.\\d+\\.\\d+\\.\\d+", host) else 0
    f['suspicious_tld'] = 1 if host.split('.')[-1] in ('ru','xyz','top','loan','click') else 0
    return f

# load parsed phish and benign
phish = pd.read_csv("parsed_phishtank.csv") if os.path.exists("parsed_phishtank.csv") else pd.DataFrame()
ben = pd.read_csv("benign_sample.csv") if os.path.exists("benign_sample.csv") else pd.DataFrame()
# If both present, concat
frames = []
if not phish.empty:
    frames.append(phish)
if not ben.empty:
    frames.append(ben)
if len(frames) == 0:
    raise SystemExit("No input CSV found. Place parsed_phishtank.csv and/or benign_sample.csv in backend/")
df = pd.concat(frames, ignore_index=True).dropna(subset=['url','label'])

rows = []
for _, r in df.iterrows():
    url = r['url']
    feats = extract_features_single(url)
    feats['label'] = int(r['label'])
    rows.append(feats)

out = pd.DataFrame(rows)
out.to_csv("features.csv", index=False)
print("Wrote features.csv with", len(out), "rows")
