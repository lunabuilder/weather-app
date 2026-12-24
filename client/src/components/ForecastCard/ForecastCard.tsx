import { CardError, StaleNotice } from '../CardStatus/CardStatus';
import './ForecastCard.css';
import type { Forecast } from '../../types/weather';

// 하늘상태/강수형태 → 이모지
// 비나 눈이 오면 강수형태를 우선, 아니면 하늘상태(맑음/구름많음/흐림)
function getForecastEmoji(skyCode: number, precipitationTypeCode: number): string {
  if (precipitationTypeCode === 1 || precipitationTypeCode === 4) {
    return '🌧️'; // 비, 소나기
  }
  if (precipitationTypeCode === 2) {
    return '🌨️'; // 비/눈
  }
  if (precipitationTypeCode === 3) {
    return '❄️'; // 눈
  }
  if (skyCode === 1) {
    return '☀️'; // 맑음
  }
  if (skyCode === 3) {
    return '⛅'; // 구름많음
  }
  if (skyCode === 4) {
    return '☁️'; // 흐림
  }
  return '🌡️';
}

// 'HHMM' → '15시'
function formatHour(time: string): string {
  return `${Number(time.slice(0, 2))}시`;
}

interface ForecastCardProps {
  forecast: Forecast | null;
  errorMessage: string | null; // 예보만 실패했을 때의 메시지
  onRetry: () => void;
  retrying: boolean;
}

export function ForecastCard({ forecast, errorMessage, onRetry, retrying }: ForecastCardProps) {
  // 예보를 한 번도 못 받았으면: 카드 자리에 에러 안내 (아직 요청 전이면 그리지 않는다)
  if (!forecast) {
    if (!errorMessage) {
      return null;
    }
    return (
      <div className="forecast-card">
        <h2>예보</h2>
        <CardError message={errorMessage} onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }

  return (
    <div className="forecast-card">
      <h2>시간별 예보</h2>

      {/* 시간별: 가로로 스크롤 */}
      <ul className="hourly-list">
        {forecast.hourly.map((hour) => (
          <li key={`${hour.date}${hour.time}`} className="hourly-item">
            <span className="hourly-time">{formatHour(hour.time)}</span>
            <span className="hourly-emoji">{getForecastEmoji(hour.skyCode, hour.precipitationTypeCode)}</span>
            <span className="hourly-temperature">{hour.temperature}°</span>
            <span className="hourly-pop">💧{hour.precipitationProbability}%</span>
          </li>
        ))}
      </ul>

      <h2>일별 예보</h2>

      {/* 일별: 세로 목록 */}
      <ul className="daily-list">
        {forecast.daily.map((day) => (
          <li key={day.date} className="daily-item">
            <span className="daily-label">{day.dayLabel}</span>
            <span className="daily-emoji">{getForecastEmoji(day.skyCode, day.precipitationTypeCode)}</span>
            <span className="daily-pop">💧{day.maxPrecipitationProbability}%</span>
            <span className="daily-temperature">
              <span className="min">{Math.round(day.minTemperature)}°</span>
              {' / '}
              <span className="max">{Math.round(day.maxTemperature)}°</span>
            </span>
          </li>
        ))}
      </ul>

      {/* 이전 예보는 있는데 이번 새로고침만 실패했을 때 */}
      {errorMessage && <StaleNotice />}
    </div>
  );
}
