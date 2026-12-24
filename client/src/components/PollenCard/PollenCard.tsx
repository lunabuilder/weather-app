import { CardError, StaleNotice } from '../CardStatus/CardStatus';
import './PollenCard.css';
import type { Pollen } from '../../types/weather';

// 꽃가루 종류 → 이모지
const POLLEN_EMOJI: Record<string, string> = {
  oak: '🌳', // 참나무
  pine: '🌲', // 소나무
  weeds: '🌾', // 잡초류
};

interface PollenCardProps {
  pollen: Pollen | null;
  errorMessage: string | null; // 꽃가루만 실패했을 때의 메시지
  onRetry: () => void;
  retrying: boolean;
}

export function PollenCard({ pollen, errorMessage, onRetry, retrying }: PollenCardProps) {
  // 꽃가루를 한 번도 못 받았으면: 카드 자리에 에러 안내 (아직 요청 전이면 그리지 않는다)
  if (!pollen) {
    if (!errorMessage) {
      return null;
    }
    return (
      <div className="pollen-card">
        <h2>🌼 꽃가루</h2>
        <CardError message={errorMessage} onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }

  // 비시즌이거나 아직 발표 전: 안내 문구만
  if (pollen.risks.length === 0) {
    let message = '꽃가루 정보가 없어요';
    if (pollen.message) {
      message = pollen.message;
    }
    return (
      <div className="pollen-card">
        <h2>🌼 꽃가루</h2>
        <p className="pollen-message">{message}</p>
        {errorMessage && <StaleNotice />}
      </div>
    );
  }

  // 제목에 "오늘/내일 · 지역" 표시
  let dayText = '';
  if (pollen.dayLabel) {
    dayText = `${pollen.dayLabel} · `;
  }

  return (
    <div className="pollen-card">
      <h2>🌼 꽃가루</h2>

      <ul className="pollen-list">
        {pollen.risks.map((risk) => (
          <li key={risk.pollenType} className="pollen-row">
            <span className="pollen-label">
              {POLLEN_EMOJI[risk.pollenType]} {risk.label}
            </span>
            {/* 위험 코드(0~3)별 색은 PollenCard.css에서 */}
            <span className={`pollen-risk risk-${risk.riskCode}`}>{risk.risk}</span>
          </li>
        ))}
      </ul>

      <p className="pollen-source">
        {dayText}
        {pollen.areaName} 기준 · 기상청 꽃가루농도위험지수
      </p>

      {/* 이전 값은 있는데 이번 새로고침만 실패했을 때 */}
      {errorMessage && <StaleNotice />}
    </div>
  );
}
