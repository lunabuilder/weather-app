import express from 'express';
import type { Request, Response } from 'express';
import axios from 'axios';
import { httpClient, isTimeoutError } from '../utils/httpClient.js';
import { parseLatLon } from '../utils/location.js';
import type { LocationQuery } from '../utils/location.js';
import type { Region } from '../types/weather.js';
import { buildRegionLabel } from '../utils/regionLabel.js';
import type { KakaoRegionDocument } from '../utils/regionLabel.js';

const router = express.Router();

// 카카오 REST API 키 — 동네 이름 조회용 (카카오맵 사용 설정 ON 필요)
const REST_API_KEY = process.env.KAKAO_REST_API_KEY;
const COORD_TO_REGION_URL = 'https://dapi.kakao.com/v2/local/geo/coord2regioncode.json';

// 같은 동네는 다시 묻지 않는다 (소수 셋째 자리 ≈ 100m 단위, 하루 동안)
const REGION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const regionCache = new Map<string, { region: Region; expiresAt: number }>();

interface KakaoRegionResponse {
  documents?: KakaoRegionDocument[];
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
      label: buildRegionLabel(document),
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
