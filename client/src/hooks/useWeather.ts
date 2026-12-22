import { useState, useCallback, useEffect } from 'react';
import { weatherApi } from '../services/weatherApi';
import { getCurrentLocation } from '../services/location';
import type { CurrentWeather, Dust, Forecast, GeoLocation, Pollen, Region } from '../types/weather';

// 에러 객체에서 메시지를 꺼낸다 (catch로 잡힌 값은 Error가 아닐 수도 있어서 타입이 unknown)
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function useWeather() {
  // 현재 날씨 데이터 (아직 없으면 null)
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  // 예보 데이터 (오늘/내일/모레 + 시간별)
  const [forecast, setForecast] = useState<Forecast | null>(null);
  // 로딩 중 여부
  const [loading, setLoading] = useState(false);
  // 현재 날씨 에러 메시지
  const [error, setError] = useState<string | null>(null);
  // 예보 에러 메시지 (예보만 실패해도 현재 날씨는 보여주기 위해 따로 관리)
  const [forecastError, setForecastError] = useState<string | null>(null);
  // 미세먼지 데이터와 에러 (날씨와 따로: 미세먼지만 실패해도 나머지는 보여준다)
  const [dust, setDust] = useState<Dust | null>(null);
  const [dustError, setDustError] = useState<string | null>(null);
  // 꽃가루 데이터와 에러
  const [pollen, setPollen] = useState<Pollen | null>(null);
  const [pollenError, setPollenError] = useState<string | null>(null);
  // 동네 이름 (실패하면 null → 화면은 측정소 이름으로 대신한다)
  const [region, setRegion] = useState<Region | null>(null);
  // 마지막으로 불러온 시각 (ms, 아직 없으면 null) → 자동 새로고침과 "N분 전 업데이트"에 쓴다
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  // 위치 안내 문구 (위치를 못 가져와서 기본 위치를 쓸 때 표시)
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  // 현재 위치로 날씨와 예보를 불러온다
  const fetchWeather = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForecastError(null);
    setDustError(null);
    setPollenError(null);
    setLocationNotice(null);

    // 1단계: 위치 가져오기 (실패해도 기본 위치로 계속 진행)
    let location: GeoLocation | null = null;
    try {
      location = await getCurrentLocation();
    } catch (locationError) {
      setLocationNotice(`${getErrorMessage(locationError)}. 서울 종로 기준으로 보여드려요.`);
    }

    // 2단계: 현재 날씨, 예보, 미세먼지, 꽃가루, 동네 이름을 동시에 요청
    // Promise.all은 하나라도 실패하면 전체가 실패하므로,
    // 각각의 성공/실패를 따로 받을 수 있는 Promise.allSettled를 쓴다
    // (4개를 차례로 기다리면 느리니까 한꺼번에 보내고 모두 끝날 때까지 기다린다)
    const [weatherResult, forecastResult, dustResult, pollenResult, regionResult] = await Promise.allSettled([
      weatherApi.getCurrentWeather(location),
      weatherApi.getForecast(location),
      weatherApi.getDust(location),
      weatherApi.getPollen(location),
      location ? weatherApi.getRegion(location) : Promise.resolve(null), // 위치가 없으면 기본 위치라 동네 이름도 없다
    ]);

    // 현재 날씨 결과 반영
    if (weatherResult.status === 'fulfilled') {
      setWeather(weatherResult.value);
    } else {
      setWeather(null);
      setError(getErrorMessage(weatherResult.reason));
    }

    // 예보 결과 반영
    if (forecastResult.status === 'fulfilled') {
      setForecast(forecastResult.value);
    } else {
      setForecast(null);
      setForecastError(getErrorMessage(forecastResult.reason));
    }

    // 미세먼지 결과 반영
    if (dustResult.status === 'fulfilled') {
      setDust(dustResult.value);
    } else {
      setDust(null);
      setDustError(getErrorMessage(dustResult.reason));
    }

    // 꽃가루 결과 반영
    if (pollenResult.status === 'fulfilled') {
      setPollen(pollenResult.value);
    } else {
      setPollen(null);
      setPollenError(getErrorMessage(pollenResult.reason));
    }

    // 동네 이름 결과 반영 (실패해도 에러를 띄우지 않는다)
    setRegion(regionResult.status === 'fulfilled' ? regionResult.value : null);

    setLastUpdatedAt(Date.now());
    setLoading(false);
  }, []);

  // 화면이 처음 열릴 때 한 번 자동으로 불러온다
  useEffect(() => {
    fetchWeather();
  }, [fetchWeather]);

  return {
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
  };
}
