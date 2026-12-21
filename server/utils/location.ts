// 쿼리스트링의 위경도(?lat=..&lon=..)를 숫자로 읽는 공용 함수
//
// 날씨, 미세먼지, 꽃가루 라우트가 모두 같은 방식으로 위치를 받으므로 한 곳에 모아 둔다.

// 쿼리 파라미터 모양 (?lat=..&lon=..). 쿼리는 항상 문자열로 들어온다
export interface LocationQuery {
  lat?: string;
  lon?: string;
}

// 숫자로 바꾼 위경도
export interface LatLon {
  latitude: number; // 위도
  longitude: number; // 경도
}

// 쿼리에서 위경도를 꺼낸다. 없거나 숫자가 아니면 null (→ 각 라우트가 기본 위치를 쓴다)
export function parseLatLon(query: LocationQuery): LatLon | null {
  // 둘 중 하나라도 없으면 위치 없음
  if (query.lat === undefined || query.lon === undefined) {
    return null;
  }

  // 문자열을 숫자로 바꾼다 (예: '37.585' → 37.585)
  const latitude = Number(query.lat);
  const longitude = Number(query.lon);

  // NaN, Infinity 같은 잘못된 값이면 위치 없음으로 본다
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return { latitude: latitude, longitude: longitude };
}
