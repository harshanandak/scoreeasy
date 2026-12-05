import { registerPlugin } from '@capacitor/core';

const ScoreCard = registerPlugin('ScoreCard');

export async function saveNativeScoreCard(blob, filename) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return ScoreCard.save({ filename, data });
}
