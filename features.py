from urllib.parse import urlparse

BRANDS = ['paypal', 'google', 'bank', 'apple', 'amazon', 'facebook', 'microsoft']
FEATURE_NAMES = ['url_length', 'host_length', 'count_dots', 'count_at', 'count_hyphen',
                 'has_xn', 'count_pct', 'count_qm', 'brand_in_path']


def extract_features(url):
    try:
        parsed = urlparse(url)
        host, path = parsed.netloc.lower(), parsed.path.lower()
    except ValueError:
        host, path = '', ''
    return [
        len(url),
        len(host),
        host.count('.'),
        url.count('@'),
        url.count('-'),
        int('xn--' in host),
        url.count('%'),
        url.count('?'),
        int(any(brand in path for brand in BRANDS)),
    ]
