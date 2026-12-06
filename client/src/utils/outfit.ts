// ─────────────────────────────────────────────
// 옷차림 추천 로직
// 흐름: ① 기준 기온 → ② 기온 구간별 옷 → ③ 우산 → ④ 일교차
// ─────────────────────────────────────────────

// 입력: 추천에 쓰는 날씨 값 (예보를 못 받으면 null)
export interface OutfitInput {
  currentTemperature: number;
  minTemperature: number | null;
  maxTemperature: number | null;
  maxPrecipitationProbability: number | null;
}

// 출력: 추천 옷 + 추가 안내
export interface OutfitRecommendation {
  clothes: string[];
  tips: string[];
}

// 기온 구간 하나 (이 기온 이상이면 이 옷)
interface TemperatureRange {
  minTemperature: number;
  clothes: string[];
}

// ── 기준값 (정해서 바꾸기) ──
export const RAIN_PROBABILITY_THRESHOLD = 60; // 강수확률(%) 이상이면 우산 안내
export const TEMPERATURE_GAP_THRESHOLD = 10; // 일교차(℃) 이상이면 겉옷 안내

// ── 기온 구간표 (CLAUDE.md, 따뜻한 구간부터) ──
export const TEMPERATURE_RANGES: TemperatureRange[] = [
  { minTemperature: 28, clothes: ['민소매', '반팔', '반바지', '린넨 소재'] },
  { minTemperature: 23, clothes: ['반팔', '얇은 셔츠', '반바지', '면바지'] },
  { minTemperature: 17, clothes: ['얇은 가디건', '긴팔', '면바지', '청바지'] },
  { minTemperature: 12, clothes: ['자켓', '가디건', '맨투맨', '니트'] },
  { minTemperature: 5, clothes: ['코트', '히트텍', '니트', '두꺼운 바지'] },
  { minTemperature: -Infinity, clothes: ['패딩', '두꺼운 코트', '목도리', '기모'] },
];

// ① 기준 기온: 지금 체감하는 현재 기온 (일교차는 ④에서 따로 안내)
function getBaseTemperature(input: OutfitInput): number {
  return input.currentTemperature;
}

// ② 기온 → 옷 목록 (따뜻한 구간부터 보다가 처음 맞는 구간)
function getClothesForTemperature(temperature: number): string[] {
  for (const range of TEMPERATURE_RANGES) {
    if (temperature >= range.minTemperature) {
      return range.clothes;
    }
  }
  // 마지막 구간이 -Infinity라 여기까지 오지 않지만, NaN 등 예외 대비
  return [];
}

// ③ 강수확률 → 우산 안내 (예보 없거나 기준 미만이면 null)
function getRainTip(probability: number | null): string | null {
  if (probability === null) {
    return null;
  }
  if (probability >= RAIN_PROBABILITY_THRESHOLD) {
    return `☂️ 비 올 확률 ${probability}%, 우산 챙기세요`;
  }
  return null;
}

// ④ 최저·최고 → 일교차 안내 (예보 없거나 기준 미만이면 null)
function getTemperatureGapTip(minTemperature: number | null, maxTemperature: number | null): string | null {
  if (minTemperature === null || maxTemperature === null) {
    return null;
  }
  const gap = maxTemperature - minTemperature;
  if (gap >= TEMPERATURE_GAP_THRESHOLD) {
    return `🧥 일교차 ${Math.round(gap)}°C, 겉옷 챙기세요`;
  }
  return null;
}

// 진입점: 위 단계를 모아 결과 조립
export function recommendOutfit(input: OutfitInput): OutfitRecommendation {
  const baseTemperature = getBaseTemperature(input);
  const clothes = getClothesForTemperature(baseTemperature);

  const tips: string[] = [];

  const rainTip = getRainTip(input.maxPrecipitationProbability);
  if (rainTip !== null) {
    tips.push(rainTip);
  }

  const temperatureGapTip = getTemperatureGapTip(input.minTemperature, input.maxTemperature);
  if (temperatureGapTip !== null) {
    tips.push(temperatureGapTip);
  }

  return { clothes, tips };
}
