# parse_phishtank_to_parsed.py
import csv
import pandas as pd

IN = "phishing_site_urls.csv"   # поменяй имя, если другое
OUT = "parsed_phishtank.csv"

rows = []
with open(IN, newline="", encoding="utf-8", errors="ignore") as f:
    reader = csv.DictReader(f)
    # Попытаемся найти поле с URL в заголовках
    headers = reader.fieldnames
    url_field = None
    for h in headers:
        if h.lower() in ("url","link","phish_url","domain","uri"):
            url_field = h
            break
    if url_field is None:
        # fallback: предположим первая колонка — это URL
        url_field = headers[0]

    for r in reader:
        u = r.get(url_field)
        if not u:
            continue
        rows.append({"url": u.strip(), "label": 1})

pd.DataFrame(rows).to_csv(OUT, index=False)
print("Wrote", OUT, "with", len(rows), "rows")
