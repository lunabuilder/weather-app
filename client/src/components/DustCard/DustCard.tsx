import { CardError, StaleNotice } from '../CardStatus/CardStatus';
import './DustCard.css';
import type { Dust, DustMeasurement } from '../../types/weather';

// 등급 코드 → 이모지 (모르면 회색 동그라미)
const GRADE_EMOJI: Record<number, string> = {
  1: '😊', // 좋음
  2: '🙂', // 보통
  3: '😷', // 나쁨
  4: '🤢', // 매우나쁨
};

// 등급 코드 → CSS 클래스 이름 (색깔은 DustCard.css에서 정한다)
function getGradeClassName(gradeCode: number | null): string {
  if (gradeCode === null) {
    return 'grade-unknown';
  }
  return `grade-${gradeCode}`;
}

// 농도 표시 (점검 중이면 '-')
function formatValue(value: number | null): string {
  if (value === null) {
    return '-';
  }
  return `${value}㎍/㎥`;
}

interface DustRowProps {
  label: string; // '미세먼지' 또는 '초미세먼지'
  measurement: DustMeasurement;
}

// 한 줄: 이름 · 농도 · 등급
function DustRow({ label, measurement }: DustRowProps) {
  return (
    <li className="dust-row">
      <span className="dust-label">{label}</span>
      <span className="dust-value">{formatValue(measurement.value)}</span>
      <span className={`dust-grade ${getGradeClassName(measurement.gradeCode)}`}>{measurement.grade}</span>
    </li>
  );
}

interface DustCardProps {
  dust: Dust | null;
  errorMessage: string | null; // 미세먼지만 실패했을 때의 메시지
  onRetry: () => void;
  retrying: boolean;
}

export function DustCard({ dust, errorMessage, onRetry, retrying }: DustCardProps) {
  // 미세먼지를 한 번도 못 받았으면: 카드 자리에 에러 안내 (아직 요청 전이면 그리지 않는다)
  if (!dust) {
    if (!errorMessage) {
      return null;
    }
    return (
      <div className="dust-card">
        <h2>미세먼지</h2>
        <CardError message={errorMessage} onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }

  // 제목 옆 이모지: 둘 중 나쁜 등급 기준
  let titleEmoji = '🌫️';
  if (dust.worstGradeCode !== null) {
    titleEmoji = GRADE_EMOJI[dust.worstGradeCode];
  }

  return (
    <div className="dust-card">
      <h2>
        {titleEmoji} 미세먼지 <span className={`dust-grade ${getGradeClassName(dust.worstGradeCode)}`}>{dust.worstGrade}</span>
      </h2>

      <ul className="dust-list">
        <DustRow label="미세먼지" measurement={dust.pm10} />
        <DustRow label="초미세먼지" measurement={dust.pm25} />
      </ul>

      {/* 어느 측정소, 언제 값인지 */}
      <p className="dust-source">
        {dust.stationName} 측정소 · {dust.dataTime} · WHO 권고 참고
      </p>

      {/* 이전 값은 있는데 이번 새로고침만 실패했을 때 */}
      {errorMessage && <StaleNotice />}
    </div>
  );
}
