# train_from_features.py
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import classification_report, roc_auc_score
import joblib

df = pd.read_csv("features.csv")
X = df.drop(['url','label'], axis=1)
y = df['label']

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)

model = GradientBoostingClassifier(n_estimators=200, random_state=42)
model.fit(X_train, y_train)

preds = model.predict(X_test)
proba = model.predict_proba(X_test)[:,1]
print(classification_report(y_test, preds))
print("ROC AUC:", roc_auc_score(y_test, proba))

joblib.dump(model, "phish_model.pkl")
print("Saved model -> phish_model.pkl")
