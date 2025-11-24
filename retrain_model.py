# retrain_model.py - Переобучение модели на основе фидбэка
import pandas as pd
import joblib
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report
import os

def retrain_model_with_feedback():
    """Переобучает модель с учетом пользовательского фидбэка"""
    
    # Загружаем исходные данные
    try:
        original_data = pd.read_csv('features.csv')
        print(f"✅ Loaded original data: {len(original_data)} samples")
    except:
        print("❌ No original features.csv found")
        return
    
    # Загружаем фидбэк
    try:
        feedback_data = pd.read_csv('feedback.csv')
        print(f"✅ Loaded feedback data: {len(feedback_data)} samples")
    except:
        print("❌ No feedback data found")
        return
    
    # Фильтруем релевантный фидбэк (где пользователь не согласен с моделью)
    disagreed_feedback = feedback_data[
        feedback_data['user_verdict'] != feedback_data['model_verdict']
    ]
    
    if len(disagreed_feedback) == 0:
        print("🤷 No disagreed feedback for retraining")
        return
    
    print(f"🔄 Retraining with {len(disagreed_feedback)} disagreed feedback samples")
    
    # Создаем новые features для фидбэк URL'ов
    from build_features import extract_features_single  # Импортируем вашу функцию извлечения признаков
    
    new_samples = []
    for _, feedback in disagreed_feedback.iterrows():
        try:
            features = extract_features_single(feedback['url'])
            features['label'] = 1 if feedback['user_verdict'] in ['suspicious', 'block'] else 0
            new_samples.append(features)
        except Exception as e:
            print(f"❌ Error processing feedback URL {feedback['url']}: {e}")
    
    if not new_samples:
        print("❌ No valid feedback samples to add")
        return
    
    # Добавляем новые samples к оригинальным данным
    new_data = pd.DataFrame(new_samples)
    combined_data = pd.concat([original_data, new_data], ignore_index=True)
    
    # Обучаем новую модель
    X = combined_data.drop(['url', 'label'], axis=1)
    y = combined_data['label']
    
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    
    model = GradientBoostingClassifier(n_estimators=100, random_state=42)
    model.fit(X_train, y_train)
    
    # Оцениваем новую модель
    y_pred = model.predict(X_test)
    print("🆕 New model performance:")
    print(classification_report(y_test, y_pred))
    
    # Сохраняем новую модель
    joblib.dump({
        'model': model,
        'feature_names': list(X.columns)
    }, 'phish_model_retrained.pkl')
    
    print("✅ Retrained model saved as 'phish_model_retrained.pkl'")

if __name__ == '__main__':
    retrain_model_with_feedback()