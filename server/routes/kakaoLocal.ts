import express from 'express';
import type { Request, Response } from 'express';
import axios from 'axios';
import { httpClient, isTimeoutError } from '../utils/httpClient.js';
import { parseLatLon } from '../utils/location.js';
import type { LocationQuery } from '../utils/location.js';
import type { Region } from '../types/weather.js';

const router = express.Router();

// 카카오 REST API 키 — 동네 이름 조회용 (카카오맵 사용 설정 ON 필요)
const REST_API_KEY = process.env.KAKAO_REST_API_KEY;
const COORD_TO_REGION_URL = 'https://dapi.kakao.com/v2/local/geo/coord2regioncode.json';

// 같은 동네는 다시 묻지 않는다 (소수 셋째 자리 ≈ 100m 단위, 하루 동안)
const REGION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const regionCache = new Map<string, { region: Region; expiresAt: number }>();

// 카카오 응답의 지역 하나. region_type: 'H' 행정동, 'B' 법정동
interface KakaoRegionDocument {
  region_type: 'H' | 'B';
  region_1depth_name: string; // 시·도 (예: '서울특별시')
  region_2depth_name: string; // 시·군·구 (예: '종로구')
  region_3depth_name: string; // 읍·면·동 (예: '삼청동')
}

interface KakaoRegionResponse {
  documents?: KakaoRegionDocument[];
}

// 시·도 정식 이름 → 짧은 이름 (예: '서울특별시' → '서울', '충청북도' → '충북')
const SHORT_PROVINCE_NAMES: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원특별자치도: '강원',
  강원도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라북도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
};

// 화면에 쓸 이름: 큰 지역 + 동
// - 특별시·광역시·세종: 시·도 짧은 이름 (예: '서울 삼청동')
// - 도: 시·군 이름 (예: '수원 영통1동', '양평 양평읍')
function buildLabel(document: KakaoRegionDocument): string {
  const province = document.region_1depth_name;
  const town = document.region_3depth_name;

  let area = SHORT_PROVINCE_NAMES[province] ?? province;
  if (province.endsWith('도') && document.region_2depth_name !== '') {
    // '수원시 영통구' → '수원시' → '수원'
    const city = document.region_2depth_name.split(' ')[0];
    area = city.length > 2 ? city.replace(/[시군]$/, '') : city;
  }

  return town === '' ? area : `${area} ${town}`;
}

// 카카오 에러 응답을 안내 문구로 바꾼다
function sendKakaoError(res: Response, error: unknown): void {
  if (isTimeoutError(error)) {
    res.status(504).json({ error: '카카오 응답이 늦어요. 잠시 후 다시 시도해 주세요' });
    return;
  }
  if (axios.isAxiosError(error) && error.response) {
    const kakaoMessage = (error.response.data as { message?: string } | undefined)?.message;
    let message = `카카오 API 오류: ${kakaoMessage ?? error.response.status}`;
    // 키는 맞는데 권한이 없을 때 (카카오맵 사용 설정이 꺼져 있으면 이 에러)
    if (error.response.status === 403) {
      message = `${message} (카카오 개발자 콘솔에서 카카오맵 사용 설정을 확인해 주세요)`;
    }
    res.status(error.response.status).json({ error: message });
    return;
  }
  res.status(500).json({ error: '동네 이름을 가져오지 못했습니다' });
}

// ─────────────────────────────────────────────
// 위경도 → 동네 이름 (카카오 로컬 API, 행정동 기준)
// 사용 예: GET /api/location/region?lat=37.585&lon=126.982
// ─────────────────────────────────────────────
router.get('/region', async (req: Request<object, unknown, unknown, LocationQuery>, res: Response) => {
  if (!REST_API_KEY) {
    res.status(500).json({ error: '서버에 KAKAO_REST_API_KEY가 설정되지 않았습니다' });
    return;
  }

  const location = parseLatLon(req.query);
  if (location === null) {
    res.status(400).json({ error: '위치(lat, lon)가 필요해요' });
    return;
  }

  const cacheKey = `${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}`;
  const cached = regionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.region);
    return;
  }

  try {
    const response = await httpClient.get<KakaoRegionResponse>(COORD_TO_REGION_URL, {
      headers: { Authorization: `KakaoAK ${REST_API_KEY}` },
      params: { x: location.longitude, y: location.latitude }, // 카카오는 x가 경도, y가 위도
    });

    const documents = response.data.documents ?? [];
    const document = documents.find((item) => item.region_type === 'H') ?? documents[0];
    if (!document) {
      // 바다 위 등 행정구역이 없는 곳
      res.status(404).json({ error: '이 위치의 동네 이름이 없어요' });
      return;
    }

    const region: Region = {
      province: document.region_1depth_name,
      district: document.region_2depth_name,
      town: document.region_3depth_name,
      label: buildLabel(document),
    };
    regionCache.set(cacheKey, { region: region, expiresAt: Date.now() + REGION_CACHE_TTL_MS });

    // 동네 이름은 거의 안 바뀌므로 CDN(Vercel)도 하루 캐시
    res.set('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=86400');
    res.json(region);
  } catch (error) {
    sendKakaoError(res, error);
  }
});

export default router;
