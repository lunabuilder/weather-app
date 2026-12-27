import { CardError, StaleNotice } from '../CardStatus/CardStatus';
import './WeatherCard.css';
import type { CurrentWeather } from '../../types/weather';

// 강수형태 코드 → 화면에 보여줄 이모지
const PRECIPITATION_EMOJI: Record<number, string> = {
  1: '🌧️',
  2: '🌨️',
  3: '❄️',
  5: '🌦️',
  6: '🌨️',
  7: '🌨️',
};

// 하늘상태 코드 → [이모지, 설명] (비·눈이 안 올 때 사용. 실황에는 하늘상태가 없어서 가장 가까운 시각 예보 값)
const SKY_DISPLAY: Record<number, [string, string]> = {
  1: ['☀️', '맑음'],
  3: ['⛅', '구름많음'],
  4: ['☁️', '흐림'],
};

// "20261121", "1500" → "11월 21일 15:00"
function formatBaseDateTime(baseDate: string, baseTime: string): string {
  const month = Number(baseDate.slice(4, 6));
  const day = Number(baseDate.slice(6, 8));
  const hour = baseTime.slice(0, 2);
  const minute = baseTime.slice(2, 4);
  return `${month}월 ${day}일 ${hour}:${minute}`;
}

// 이 컴포넌트가 받는 값 (Java로 치면 생성자 파라미터)
interface WeatherCardProps {
  weather: CurrentWeather | null;
  skyCode: number | null; // 가장 가까운 시각 예보의 하늘상태 (예보를 못 받으면 null)
  errorMessage: string | null; // 현재 날씨를 못 가져왔을 때의 메시지
  onRetry: () => void;
  retrying: boolean;
  locationLabel: string | null; // 어디 날씨인지 (예: '서울 삼청동', 실패 시 '종로구 부근'). 모르면 null
}

export function WeatherCard({ weather, skyCode, errorMessage, onRetry, retrying, locationLabel }: WeatherCardProps) {
  // 현재 날씨를 한 번도 못 받았으면: 카드 자리에 에러 안내 (아직 요청 전이면 그리지 않는다)
  if (!weather) {
    if (!errorMessage) {
      return null;
    }
    return (
      <div className="weather-card-error">
        <h2>현재 날씨</h2>
        <CardError message={errorMessage} onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }

  // 비·눈이 오면 강수형태, 아니면 하늘상태(맑음/구름많음/흐림)로 보여준다
  let emoji = '🌤️';
  let description = '강수 없음';
  if (weather.precipitationTypeCode !== 0) {
    emoji = PRECIPITATION_EMOJI[weather.precipitationTypeCode] || '🌡️';
    description = weather.precipitationType;
  } else if (skyCode !== null && SKY_DISPLAY[skyCode]) {
    [emoji, description] = SKY_DISPLAY[skyCode];
  }

  return (
    <div className="weather-card">
      <p className="emoji">{emoji}</p>
      <p className="temperature">{Math.round(weather.temperature)}°C</p>
      {/* 체감온도가 기온과 1도 넘게 다를 때만 (바람 없는 날은 숨긴다) */}
      {Math.abs(weather.feelsLikeTemperature - weather.temperature) >= 1 && (
        <p className="feels-like">체감 {Math.round(weather.feelsLikeTemperature)}°C</p>
      )}
      <p className="description">{description}</p>
      <div className="details">
        <span>습도 {weather.humidity}%</span>
        <span>풍속 {weather.windSpeed}m/s</span>
        <span>1시간 강수 {weather.rainfall1h}mm</span>
      </div>
      <p className="base-time">
        {locationLabel && `${locationLabel} · `}
        {formatBaseDateTime(weather.baseDate, weather.baseTime)} 관측
      </p>

      {/* 이전 날씨는 있는데 이번 새로고침만 실패했을 때 */}
      {errorMessage && <StaleNotice light />}
    </div>
  );
}
