import { WeatherCard } from './components/WeatherCard/WeatherCard';
import { OutfitCard } from './components/OutfitCard/OutfitCard';
import { ForecastCard } from './components/ForecastCard/ForecastCard';
import { DustCard } from './components/DustCard/DustCard';
import { PollenCard } from './components/PollenCard/PollenCard';
import { SkeletonCards } from './components/Skeleton/Skeleton';
import { useWeather } from './hooks/useWeather';
import { useAutoRefresh, formatUpdatedAt } from './hooks/useAutoRefresh';
import { isSameClothes, recommendOutfit, recommendTomorrowOutfit, shouldShowTomorrowPreview } from './utils/outfit';
import type { OutfitInput, OutfitRecommendation } from './utils/outfit';
import type { TomorrowPreview } from './components/OutfitCard/OutfitCard';
import type { CurrentWeather, DailyForecast, Dust, Forecast, Pollen, Region } from './types/weather';
import './App.css';

// 우산 판단에 쓰는 앞으로의 시간 (밤 11시 이후 "오늘" 예보가 없을 때도 동작하도록 시간별 예보 기준)
const UPCOMING_RAIN_HOURS = 12;

// 현재 날씨 + 예보 + 미세먼지 + 꽃가루를 옷차림 추천 함수에 넘길 모양으로 만든다
// 못 받은 값은 null로 넘긴다
function buildOutfitInput(
  weather: CurrentWeather,
  forecast: Forecast | null,
  dust: Dust | null,
  pollen: Pollen | null,
): OutfitInput {
  // 오늘 예보 (23시 발표 이후에는 '내일'부터 시작해서 없을 수 있음)
  let today: DailyForecast | null = null;
  if (forecast && forecast.daily.length > 0 && forecast.daily[0].dayLabel === '오늘') {
    today = forecast.daily[0];
  }

  // 강수확률: 앞으로 12시간 중 가장 높은 값
  let maxPrecipitationProbability: number | null = null;
  const upcomingHours = forecast ? forecast.hourly.slice(0, UPCOMING_RAIN_HOURS) : [];
  if (upcomingHours.length > 0) {
    maxPrecipitationProbability = Math.max(...upcomingHours.map((hour) => hour.precipitationProbability));
  }

  // 일교차: 오늘 최저·최고, 오늘 예보가 없으면 앞으로 24시간 기온으로 대신
  let minTemperature: number | null = today ? today.minTemperature : null;
  let maxTemperature: number | null = today ? today.maxTemperature : null;
  if (!today && forecast && forecast.hourly.length > 0) {
    const temperatures = forecast.hourly.map((hour) => hour.temperature);
    minTemperature = Math.min(...temperatures);
    maxTemperature = Math.max(...temperatures);
  }

  return {
    currentTemperature: weather.temperature,
    feelsLikeTemperature: weather.feelsLikeTemperature,
    currentPrecipitationTypeCode: weather.precipitationTypeCode,
    minTemperature: minTemperature,
    maxTemperature: maxTemperature,
    maxPrecipitationProbability: maxPrecipitationProbability,
    dustGradeCode: dust ? dust.worstGradeCode : null,
    maxPollenRiskCode: pollen ? pollen.maxRiskCode : null,
  };
}

// 저녁이면 내일 옷차림 미리보기 (내일 예보가 없으면 null)
function buildTomorrowPreview(
  forecast: Forecast | null,
  todayRecommendation: OutfitRecommendation | null,
  now: Date,
): TomorrowPreview | null {
  if (!forecast || !shouldShowTomorrowPreview(now)) {
    return null;
  }
  const tomorrow = forecast.daily.find((day) => day.dayLabel === '내일');
  if (!tomorrow) {
    return null;
  }
  const recommendation = recommendTomorrowOutfit(tomorrow);
  if (!recommendation) {
    return null;
  }
  return {
    minTemperature: tomorrow.minTemperature,
    maxTemperature: tomorrow.maxTemperature,
    sky: tomorrow.sky,
    recommendation: recommendation,
    sameClothesAsToday: todayRecommendation !== null && isSameClothes(todayRecommendation, recommendation),
  };
}

// 어디 날씨인지 보여줄 이름: 동네 이름 → 가장 가까운 미세먼지 측정소 → 꽃가루 조회 지역(시·도)
function getLocationLabel(region: Region | null, dust: Dust | null, pollen: Pollen | null): string | null {
  if (region) {
    return region.label;
  }
  if (dust) {
    return `${dust.stationName} 부근`;
  }
  if (pollen) {
    return pollen.areaName;
  }
  return null;
}

function App() {
  // 현재 위치 날씨와 예보 (화면이 열리면 자동으로 불러온다)
  const {
    weather,
    forecast,
    dust,
    pollen,
    region,
    loading,
    error,
    forecastError,
    dustError,
    pollenError,
    locationNotice,
    lastUpdatedAt,
    fetchWeather,
  } = useWeather();

  // 처음 불러오는 중 (아직 한 번도 결과를 못 받음)
  const isFirstLoad = loading && lastUpdatedAt === null;

  // 앱으로 돌아왔을 때·켜 둔 채 10분이 지나면 자동으로 다시 불러온다
  const now = useAutoRefresh(fetchWeather, lastUpdatedAt, loading);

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

      {/* 마지막 업데이트 시각 */}
      {lastUpdatedAt !== null && <p className="updated-at">{formatUpdatedAt(lastUpdatedAt, now)}</p>}

      {/* 위치를 못 가져왔을 때 안내 */}
      {locationNotice && <p className="notice">{locationNotice}</p>}

      {/* 현재 날씨 → 옷차림 → 예보 → 미세먼지 → 꽃가루 순서 (CLAUDE.md) (가장 궁금한 것부터) */}
      {isFirstLoad ? (
        // 처음 불러오는 동안: 카드 모양 회색 틀
        <SkeletonCards />
      ) : (
        <>
          <WeatherCard
            weather={weather}
            skyCode={forecast && forecast.hourly.length > 0 ? forecast.hourly[0].skyCode : null}
            errorMessage={error}
            onRetry={fetchWeather}
            retrying={loading}
            locationLabel={getLocationLabel(region, dust, pollen)}
          />
          <OutfitCard recommendation={outfitRecommendation} tomorrow={buildTomorrowPreview(forecast, outfitRecommendation, new Date(now))} />
          <ForecastCard forecast={forecast} errorMessage={forecastError} onRetry={fetchWeather} retrying={loading} />
          <DustCard dust={dust} errorMessage={dustError} onRetry={fetchWeather} retrying={loading} />
          <PollenCard pollen={pollen} errorMessage={pollenError} onRetry={fetchWeather} retrying={loading} />
        </>
      )}
    </div>
  );
}

export default App;
