import os

import pandas as pd

from train_model import DATASET_PATH, FEEDBACK_PATH, train


def retrain():
    if not os.path.exists(FEEDBACK_PATH):
        print('No feedback yet')
        return
    feedback = pd.read_csv(FEEDBACK_PATH)
    corrections = feedback[feedback['user_verdict'] != feedback['model_verdict']]
    if corrections.empty:
        print('No corrections to learn from')
        return
    new_data = pd.DataFrame({
        'url': corrections['url'],
        'label': (corrections['user_verdict'] != 'safe').astype(int),
    })
    train(pd.concat([pd.read_csv(DATASET_PATH), new_data], ignore_index=True))


if __name__ == '__main__':
    retrain()
