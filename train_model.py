import joblib
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split

from features import FEATURE_NAMES, extract_features

DATASET_PATH = 'data/sample_dataset.csv'
FEEDBACK_PATH = 'feedback.csv'
MODEL_PATH = 'phish_model.pkl'


def train(data):
    X = pd.DataFrame([extract_features(url) for url in data['url']], columns=FEATURE_NAMES)
    y = data['label']
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = GradientBoostingClassifier(random_state=42)
    model.fit(X_train.values, y_train)
    print(classification_report(y_test, model.predict(X_test.values), zero_division=0))
    joblib.dump(model, MODEL_PATH)
    print('Model saved to', MODEL_PATH)


if __name__ == '__main__':
    train(pd.read_csv(DATASET_PATH))
