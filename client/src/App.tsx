import { WeatherCard } from './components/WeatherCard/WeatherCard';
import { OutfitCard } from './components/OutfitCard/OutfitCard';
import { ForecastCard } from './components/ForecastCard/ForecastCard';
import { DustCard } from './components/DustCard/DustCard';
import { PollenCard } from './components/PollenCard/PollenCard';
import { useWeather } from './hooks/useWeather';
import { recommendOutfit } from './utils/outfit';
import type { OutfitInput, OutfitRecommendation } from './utils/outfit';
import type { CurrentWeather, DailyForecast, Dust, Forecast, Pollen } from './types/weather';
import './App.css';

// 현재 날씨 + 오늘 예보 + 미세먼지 + 꽃가루를 옷차림 추천 함수에 넘길 모양으로 만든다
// 못 받은 값은 null로 넘긴다
function buildOutfitInput(
  weather: CurrentWeather,
  forecast: Forecast | null,
  dust: Dust | null,
  pollen: Pollen | null,
): OutfitInput {
  // 오늘 예보 (daily 첫 번째가 '오늘')
  let today: DailyForecast | null = null;
  if (forecast && forecast.daily.length > 0 && forecast.daily[0].dayLabel === '오늘') {
    today = forecast.daily[0];
  }

  return {
    currentTemperature: weather.temperature,
    minTemperature: today ? today.minTemperature : null,
    maxTemperature: today ? today.maxTemperature : null,
    maxPrecipitationProbability: today ? today.maxPrecipitationProbability : null,
    dustGradeCode: dust ? dust.worstGradeCode : null,
    maxPollenRiskCode: pollen ? pollen.maxRiskCode : null,
  };
}

function App() {
  // 현재 위치 날씨와 예보 (화면이 열리면 자동으로 불러온다)
  const { weather, forecast, dust, pollen, loading, error, forecastError, dustError, pollenError, locationNotice, fetchWeather } =
    useWeather();

  // 현재 날씨가 있을 때만 옷차림을 계산한다
  let outfitRecommendation: OutfitRecommendation | null = null;
  if (weather) {
    outfitRecommendation = recommendOutfit(buildOutfitInput(weather, forecast, dust, pollen));
  }

  return (
    <div className="app">
      <h1>날씨 앱</h1>

      {/* 다시 불러오기 버튼 */}
      <button className="refresh-button" onClick={fetchWeather} disabled={loading}>
        {loading ? '불러오는 중...' : '새로고침'}
      </button>

      {/* 위치를 못 가져왔을 때 안내 */}
      {locationNotice && <p className="notice">{locationNotice}</p>}

      {/* 현재 날씨 에러 메시지 */}
      {error && <p className="error">{error}</p>}

      {/* 현재 날씨 → 옷차림 → 예보 → 미세먼지 → 꽃가루 순서 (CLAUDE.md) (가장 궁금한 것부터) */}
      <WeatherCard weather={weather} />
      <OutfitCard recommendation={outfitRecommendation} />
      <ForecastCard forecast={forecast} errorMessage={forecastError} />
      <DustCard dust={dust} errorMessage={dustError} />
      <PollenCard pollen={pollen} errorMessage={pollenError} />
    </div>
  );
}

export default App;
