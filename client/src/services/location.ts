// 현재 위치(위경도)를 가져오는 기능을 한 곳에 모아둔 파일
//
// 지금은 브라우저의 navigator.geolocation을 쓴다.
// 나중에 Capacitor로 앱을 만들 때는 이 파일만 Capacitor Geolocation 플러그인으로 바꾸면 된다.
// (컴포넌트나 훅에서 navigator.geolocation을 직접 부르지 않는다)

import type { GeoLocation } from '../types/weather';

// 위치를 기다리는 최대 시간 (밀리초)
const LOCATION_TIMEOUT_MS = 10000;

// 위치 실패 사유 코드(GeolocationPositionError.code) → 안내 문구
const LOCATION_ERROR_MESSAGES: Record<number, string> = {
  1: '위치 권한이 꺼져 있어요', // PERMISSION_DENIED
  2: '현재 위치를 찾지 못했어요', // POSITION_UNAVAILABLE
  3: '위치 확인이 오래 걸려요', // TIMEOUT
};

// 현재 위치를 { latitude, longitude } 형태로 돌려준다. 실패하면 에러를 던진다.
export function getCurrentLocation(): Promise<GeoLocation> {
  return new Promise((resolve, reject) => {
    // 브라우저가 위치 기능을 지원하지 않는 경우
    if (!navigator.geolocation) {
      reject(new Error('이 브라우저는 위치 기능을 지원하지 않아요'));
      return;
    }

    // 위치 요청 (처음에는 브라우저가 사용자에게 권한을 물어본다)
    navigator.geolocation.getCurrentPosition(
      // 성공: 위경도만 꺼내서 넘긴다
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      // 실패: 브라우저 에러 문구(영어) 대신 사유별 한국어 안내
      (error) => {
        reject(new Error(LOCATION_ERROR_MESSAGES[error.code] || '현재 위치를 가져오지 못했어요'));
      },
      // 옵션: 폰에서는 GPS 수준으로 정확하게, 최대 대기 시간, 1분 이내 위치는 재사용
      {
        enableHighAccuracy: true,
        timeout: LOCATION_TIMEOUT_MS,
        maximumAge: 60 * 1000,
      },
    );
  });
}
