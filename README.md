# PhishShield

Расширение для Chrome, которое проверяет ссылки на признаки фишинга. Анализ выполняет локальный сервер на Flask с моделью Gradient Boosting (scikit-learn).

## Возможности

- проверка ссылок на странице
- проверка ссылки, страницы или выделенного адреса через контекстное меню
- обратная связь по результату и дообучение модели на исправлениях

## Стек

JavaScript (Chrome Extension, Manifest V3), Python, Flask, scikit-learn, pandas

## Запуск

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python train_model.py
python app.py
```

В Windows окружение активируется командой `.venv\Scripts\activate`.

Расширение: откройте `chrome://extensions`, включите режим разработчика, нажмите «Загрузить распакованное» и выберите папку `browser_extension`.

Дообучение: `python retrain_model.py`, затем перезапустите сервер.

## API

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/v1/predict` | оценка одного URL |
| POST | `/api/v1/scan_batch` | оценка списка ссылок |
| POST | `/api/v1/feedback` | сохранение отзыва |
| GET | `/api/v1/feedback/stats` | статистика отзывов |

## Ограничения

Это учебный прототип. Модель обучается на нескольких демонстрационных примерах, поэтому её оценки не отражают реальную точность и для защиты не подходят.
