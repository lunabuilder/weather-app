import './OutfitCard.css';
import type { OutfitRecommendation } from '../../utils/outfit';

// 저녁에 함께 보여줄 내일 옷차림
export interface TomorrowPreview {
  minTemperature: number | null;
  maxTemperature: number | null;
  sky: string; // 대표 하늘 상태 (예: '맑음')
  recommendation: OutfitRecommendation;
  sameClothesAsToday: boolean; // 옷이 오늘과 같으면 태그 대신 한 줄 안내
}

interface OutfitCardProps {
  recommendation: OutfitRecommendation | null;
  tomorrow: TomorrowPreview | null; // 저녁(18시 이후)에만 값이 있다
}

// 기온 표시 (모르면 -)
function formatTemperature(value: number | null): string {
  return value === null ? '-' : `${Math.round(value)}°`;
}

// 추천 옷 태그 + 추가 안내
function OutfitList({
  recommendation,
  variant,
  hideClothes = false,
}: {
  recommendation: OutfitRecommendation;
  variant: 'today' | 'tomorrow';
  hideClothes?: boolean;
}) {
  return (
    <>
      {!hideClothes && recommendation.clothes.length > 0 && (
        <ul className={`outfit-clothes ${variant}`}>
          {recommendation.clothes.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {recommendation.tips.length > 0 && (
        <ul className="outfit-tips">
          {recommendation.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      )}
    </>
  );
}

// 저녁에 붙는 내일 미리보기
function TomorrowSection({ tomorrow }: { tomorrow: TomorrowPreview }) {
  return (
    <section className="outfit-tomorrow">
      <h3>🌙 내일 아침엔</h3>
      <p className="outfit-tomorrow-summary">
        최저 {formatTemperature(tomorrow.minTemperature)} · 최고 {formatTemperature(tomorrow.maxTemperature)} · {tomorrow.sky}
      </p>
      {tomorrow.sameClothesAsToday && <p className="outfit-tomorrow-same">오늘과 비슷하게 입으면 돼요</p>}
      <OutfitList recommendation={tomorrow.recommendation} variant="tomorrow" hideClothes={tomorrow.sameClothesAsToday} />
    </section>
  );
}

export function OutfitCard({ recommendation, tomorrow }: OutfitCardProps) {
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
        {tomorrow && <TomorrowSection tomorrow={tomorrow} />}
      </div>
    );
  }

  return (
    <div className="outfit-card">
      <h2>👕 오늘의 옷차림</h2>

      {/* 지금 추천: 옷 태그 + 추가 안내 */}
      <OutfitList recommendation={recommendation} variant="today" />

      {/* 저녁이면 내일 아침 추천 */}
      {tomorrow && <TomorrowSection tomorrow={tomorrow} />}
    </div>
  );
}
