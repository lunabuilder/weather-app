import './OutfitCard.css';
import type { OutfitRecommendation } from '../../utils/outfit';

interface OutfitCardProps {
  recommendation: OutfitRecommendation | null;
}

export function OutfitCard({ recommendation }: OutfitCardProps) {
  // 날씨를 아직 못 받았으면 그리지 않는다
  if (!recommendation) {
    return null;
  }

  // 추천할 옷이나 안내가 하나도 없을 때
  const hasClothes = recommendation.clothes.length > 0;
  const hasTips = recommendation.tips.length > 0;
  if (!hasClothes && !hasTips) {
    return (
      <div className="outfit-card">
        <h2>👕 오늘의 옷차림</h2>
        <p className="outfit-empty">지금 날씨로는 추천할 옷차림이 없어요</p>
      </div>
    );
  }

  return (
    <div className="outfit-card">
      <h2>👕 오늘의 옷차림</h2>

      {/* 추천 옷: 태그 모양으로 */}
      {hasClothes && (
        <ul className="outfit-clothes">
          {recommendation.clothes.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}

      {/* 추가 안내 */}
      {hasTips && (
        <ul className="outfit-tips">
          {recommendation.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
