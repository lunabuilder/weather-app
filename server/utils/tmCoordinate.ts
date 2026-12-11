// 위경도(WGS84)를 에어코리아가 쓰는 TM 좌표(tmX, tmY)로 변환
//
// 에어코리아 "근처 측정소 조회" API는 위경도가 아니라 TM 좌표(미터 단위 평면 좌표)를 받는다.
// TM(횡단 메르카토르)은 지구(곡면)를 평면 지도로 펼치는 방법 중 하나이고,
// 한국은 중부원점(북위 38도, 동경 127도)을 기준으로 한 좌표계를 쓴다.
//
// 투영 공식은 길고 실수하기 쉬워서, 검증된 좌표 변환 라이브러리(proj4)를 사용한다.
// (Java로 치면 직접 구현하지 않고 GeoTools 같은 라이브러리를 쓰는 것과 같다)
// 결과는 수십 미터 수준으로 정확하다. "가장 가까운 측정소 찾기"에는 충분하다.

import proj4 from 'proj4';

// 한국 중부원점 TM 좌표계 정의 (EPSG:5181과 같은 설정)
// - +proj=tmerc : 횡단 메르카토르 투영
// - +lat_0=38 +lon_0=127 : 원점 (북위 38도, 동경 127도)
// - +x_0=200000 +y_0=500000 : 원점에 더하는 값 (좌표가 음수가 되지 않도록)
// - +ellps=GRS80 : 지구 타원체 모양
const KOREA_CENTRAL_TM = '+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +units=m +no_defs';

// TM 좌표 (단위: 미터)
export interface TmCoordinate {
  tmX: number;
  tmY: number;
}

// 위도, 경도를 받아서 TM 좌표를 돌려준다
export function convertLatLonToTm(latitude: number, longitude: number): TmCoordinate {
  // proj4는 [경도, 위도] 순서로 받는다 (x가 경도, y가 위도라서 순서 주의!)
  const projected = proj4('WGS84', KOREA_CENTRAL_TM, [longitude, latitude]);

  // 결과도 [x, y] 순서
  const tmX = projected[0];
  const tmY = projected[1];

  return { tmX: tmX, tmY: tmY };
}
