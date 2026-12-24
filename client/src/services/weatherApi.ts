import type { CurrentWeather, Dust, Forecast, GeoLocation, Pollen, Region } from '../types/weather';

// 서버 API 주소 (앱 전환을 위해 항상 환경변수를 거친다)
// 개발 중에는 '/api' → vite.config.ts 프록시가 Node 서버로 넘겨준다
const API_BASE_URL: string = import.meta.env.VITE_API_URL || '/api';

// 위치 정보를 쿼리스트링으로 만든다 (위치가 없으면 빈 문자열 → 서버 기본 위치 사용)
function buildLocationQuery(location: GeoLocation | null): string {
  const params = new URLSearchParams();
  if (location) {
    params.set('lat', String(location.latitude));
    params.set('lon', String(location.longitude));
  }
  return params.toString();
}

// 서버를 호출하고, 실패하면 서버가 보낸 에러 메시지로 에러를 던진다
// <T>는 제네릭: 호출하는 쪽에서 응답 타입을 정한다 (Java의 제네릭 메서드와 같음)
async function requestJson<T>(path: string, fallbackErrorMessage: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`);
  } catch {
    // 서버에 아예 닿지 못함 (오프라인, 서버 꺼짐 등)
    throw new Error(navigator.onLine ? '서버에 연결하지 못했어요' : '인터넷 연결을 확인해 주세요');
  }

  if (!response.ok) {
    // 에러 응답이 JSON이 아닐 수도 있으니 조심해서 읽는다
    let errorMessage = fallbackErrorMessage;
    try {
      const errorBody: { error?: string } = await response.json();
      if (errorBody.error) {
        errorMessage = errorBody.error;
      }
    } catch {
      // JSON이 아니면 기본 메시지 사용
    }
    throw new Error(errorMessage);
  }

  // 서버가 약속한 모양(T)으로 온다고 믿고 넘긴다 (실행 중 검사는 하지 않음)
  return (await response.json()) as T;
}

export const weatherApi = {
  // 기상청 초단기실황 (현재 날씨) 조회
  getCurrentWeather(location: GeoLocation | null): Promise<CurrentWeather> {
    const query = buildLocationQuery(location);
    return requestJson<CurrentWeather>(`/weather-kma/current?${query}`, '현재 날씨를 가져오지 못했습니다');
  },

  // 기상청 단기예보 (오늘/내일/모레 + 24시간) 조회
  getForecast(location: GeoLocation | null): Promise<Forecast> {
    const query = buildLocationQuery(location);
    return requestJson<Forecast>(`/weather-kma/forecast?${query}`, '예보를 가져오지 못했습니다');
  },

  // 에어코리아 미세먼지 (가까운 측정소) 조회
  getDust(location: GeoLocation | null): Promise<Dust> {
    const query = buildLocationQuery(location);
    return requestJson<Dust>(`/air-korea/dust?${query}`, '미세먼지 정보를 가져오지 못했습니다');
  },

  // 기상청 꽃가루 위험지수 조회 (비시즌이면 inSeason: false로 온다)
  getPollen(location: GeoLocation | null): Promise<Pollen> {
    const query = buildLocationQuery(location);
    return requestJson<Pollen>(`/pollen-kma?${query}`, '꽃가루 정보를 가져오지 못했습니다');
  },

  // 카카오 동네 이름 조회 (위치가 있을 때만 부른다)
  getRegion(location: GeoLocation): Promise<Region> {
    const query = buildLocationQuery(location);
    return requestJson<Region>(`/location/region?${query}`, '동네 이름을 가져오지 못했습니다');
  },
};
