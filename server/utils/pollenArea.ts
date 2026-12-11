// 위경도로 꽃가루 지수 조회용 지역코드(areaNo)를 찾는다
//
// 기상청 꽃가루 지수 API는 위경도가 아니라 행정구역코드(10자리)를 받는다.
// 주소 변환(역지오코딩) API를 하나 더 붙이는 대신, 시·도마다 대표 지점(시청/도청 등)의
// 위경도를 표로 두고 "가장 가까운 대표 지점"의 시·도 코드를 쓴다.
// 꽃가루 지수는 넓은 지역 단위로 발표되므로 시·도 단위면 충분하다.
// (도 경계 근처에서는 옆 시·도로 잡힐 수 있다. 큰 도는 대표 지점을 여러 개 둬서 줄였다)

// 시·도 하나의 정보
interface PollenArea {
  areaName: string; // 화면에 보여줄 이름
  areaNos: string[]; // 조회에 쓸 지역코드 (앞에서부터 시도, 데이터가 없으면 다음 코드로 재시도)
  points: { latitude: number; longitude: number }[]; // 대표 지점들
}

// 시·도 목록
// 강원(42→51), 전북(45→52)은 특별자치도가 되면서 코드가 바뀌었다.
// 기상청 쪽이 어느 코드를 쓰는지 바뀔 수 있어서 새 코드를 먼저, 옛 코드를 다음으로 둔다.
const POLLEN_AREAS: PollenArea[] = [
  { areaName: '서울', areaNos: ['1100000000'], points: [{ latitude: 37.5665, longitude: 126.978 }] },
  { areaName: '부산', areaNos: ['2600000000'], points: [{ latitude: 35.1796, longitude: 129.0756 }] },
  { areaName: '대구', areaNos: ['2700000000'], points: [{ latitude: 35.8714, longitude: 128.6014 }] },
  { areaName: '인천', areaNos: ['2800000000'], points: [{ latitude: 37.4563, longitude: 126.7052 }] },
  { areaName: '광주', areaNos: ['2900000000'], points: [{ latitude: 35.1595, longitude: 126.8526 }] },
  { areaName: '대전', areaNos: ['3000000000'], points: [{ latitude: 36.3504, longitude: 127.3845 }] },
  { areaName: '울산', areaNos: ['3100000000'], points: [{ latitude: 35.5384, longitude: 129.3114 }] },
  { areaName: '세종', areaNos: ['3600000000', '3611000000'], points: [{ latitude: 36.48, longitude: 127.289 }] },
  {
    areaName: '경기',
    areaNos: ['4100000000'],
    points: [
      { latitude: 37.2752, longitude: 127.0095 }, // 수원 (경기남부)
      { latitude: 37.7381, longitude: 127.0337 }, // 의정부 (경기북부)
    ],
  },
  {
    areaName: '강원',
    areaNos: ['5100000000', '4200000000'],
    points: [
      { latitude: 37.8813, longitude: 127.7298 }, // 춘천 (영서)
      { latitude: 37.7519, longitude: 128.8761 }, // 강릉 (영동)
    ],
  },
  { areaName: '충북', areaNos: ['4300000000'], points: [{ latitude: 36.6357, longitude: 127.4914 }] },
  {
    areaName: '충남',
    areaNos: ['4400000000'],
    points: [
      { latitude: 36.6588, longitude: 126.6728 }, // 홍성 (도청)
      { latitude: 36.8151, longitude: 127.1139 }, // 천안
    ],
  },
  { areaName: '전북', areaNos: ['5200000000', '4500000000'], points: [{ latitude: 35.8203, longitude: 127.1088 }] },
  {
    areaName: '전남',
    areaNos: ['4600000000'],
    points: [
      { latitude: 34.8161, longitude: 126.4629 }, // 무안 (도청)
      { latitude: 34.9507, longitude: 127.4872 }, // 순천
    ],
  },
  {
    areaName: '경북',
    areaNos: ['4700000000'],
    points: [
      { latitude: 36.576, longitude: 128.5056 }, // 안동 (도청)
      { latitude: 36.019, longitude: 129.3435 }, // 포항
      { latitude: 36.1195, longitude: 128.3446 }, // 구미
    ],
  },
  {
    areaName: '경남',
    areaNos: ['4800000000'],
    points: [
      { latitude: 35.2383, longitude: 128.6924 }, // 창원 (도청)
      { latitude: 35.18, longitude: 128.1076 }, // 진주
    ],
  },
  { areaName: '제주', areaNos: ['5000000000'], points: [{ latitude: 33.4996, longitude: 126.5312 }] },
];

// 위치가 없을 때 쓰는 기본 지역 (서울, 다른 API의 기본 위치와 맞춤)
const DEFAULT_AREA_INDEX = 0;

// 찾은 결과
export interface PollenAreaMatch {
  areaName: string;
  areaNos: string[];
}

// 두 지점 사이의 "대략적인" 거리 제곱 (가까운 순서 비교용이라 정확한 km는 필요 없다)
// 경도 1도의 실제 길이는 위도가 높을수록 짧아지므로 cos(위도)를 곱해 보정한다
function approximateDistanceSquared(latitude1: number, longitude1: number, latitude2: number, longitude2: number): number {
  const averageLatitudeRadian = (((latitude1 + latitude2) / 2) * Math.PI) / 180;
  const latitudeGap = latitude1 - latitude2;
  const longitudeGap = (longitude1 - longitude2) * Math.cos(averageLatitudeRadian);
  return latitudeGap * latitudeGap + longitudeGap * longitudeGap;
}

// 위경도에서 가장 가까운 시·도를 찾는다. 위치가 없으면(null) 서울
export function findPollenArea(latitude: number | null, longitude: number | null): PollenAreaMatch {
  // 위치가 없으면 기본 지역
  if (latitude === null || longitude === null) {
    const defaultArea = POLLEN_AREAS[DEFAULT_AREA_INDEX];
    return { areaName: defaultArea.areaName, areaNos: defaultArea.areaNos };
  }

  // 모든 대표 지점과의 거리를 비교해서 가장 가까운 시·도를 고른다
  let nearestArea = POLLEN_AREAS[DEFAULT_AREA_INDEX];
  let nearestDistance = Infinity;
  for (const area of POLLEN_AREAS) {
    for (const point of area.points) {
      const distance = approximateDistanceSquared(latitude, longitude, point.latitude, point.longitude);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestArea = area;
      }
    }
  }

  return { areaName: nearestArea.areaName, areaNos: nearestArea.areaNos };
}
