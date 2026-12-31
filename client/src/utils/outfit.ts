// ─────────────────────────────────────────────
// 옷차림 추천 로직
// 흐름: ① 기준 기온 → ② 기온 구간별 옷 → ③ 우산 → ④ 일교차 → ⑤ 미세먼지 → ⑥ 꽃가루
// ─────────────────────────────────────────────

// 입력: 추천에 쓰는 날씨 값 (예보를 못 받으면 null)
export interface OutfitInput {
  currentTemperature: number;
  feelsLikeTemperature: number | null; // 체감온도 (없으면 현재 기온으로 판단)
  currentPrecipitationTypeCode: number; // 지금 강수형태 (0 없음, 1 비, 2 비/눈, 3 눈, 5 빗방울, 6 빗방울눈날림, 7 눈날림)
  minTemperature: number | null;
  maxTemperature: number | null;
  maxPrecipitationProbability: number | null;
  dustGradeCode: number | null; // 미세먼지·초미세먼지 중 나쁜 쪽 등급 (1 좋음, 2 보통, 3 나쁨, 4 매우나쁨). 못 받으면 null
  maxPollenRiskCode: number | null; // 꽃가루 종류 중 가장 높은 위험 코드 (0 낮음, 1 보통, 2 높음, 3 매우높음). 비시즌/못 받으면 null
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
export const SMALL_UMBRELLA_PROBABILITY_THRESHOLD = 30; // 강수확률(%) 이상이면 작은 우산 안내
export const TEMPERATURE_GAP_THRESHOLD = 10; // 일교차(℃) 이상이면 겉옷 안내
export const DUST_GRADE_THRESHOLD = 3; // 미세먼지 등급(3 나쁨) 이상이면 마스크 안내
export const POLLEN_RISK_THRESHOLD = 2; // 꽃가루 위험(2 높음) 이상이면 안경/마스크 안내

// ── 기온 구간표 (CLAUDE.md, 따뜻한 구간부터) ──
export const TEMPERATURE_RANGES: TemperatureRange[] = [
  { minTemperature: 28, clothes: ['민소매', '반팔', '반바지', '린넨 소재'] },
  { minTemperature: 23, clothes: ['반팔', '얇은 셔츠', '반바지', '면바지'] },
  { minTemperature: 17, clothes: ['얇은 가디건', '긴팔', '면바지', '청바지'] },
  { minTemperature: 12, clothes: ['자켓', '가디건', '맨투맨', '니트'] },
  { minTemperature: 5, clothes: ['코트', '히트텍', '니트', '두꺼운 바지'] },
  { minTemperature: -Infinity, clothes: ['패딩', '두꺼운 코트', '목도리', '기모'] },
];

// ① 기준 기온: 체감온도 (바람 부는 겨울날은 기온보다 낮다). 없으면 현재 기온. 일교차는 ④에서 따로 안내
function getBaseTemperature(input: OutfitInput): number {
  return input.feelsLikeTemperature ?? input.currentTemperature;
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

// 눈만 오는 강수형태 코드 (나머지 0 이외 코드는 비가 섞임)
const SNOW_ONLY_CODES = [3, 7];

// ③ 지금 비·눈 + 강수확률 → 우산 안내 (확률 30% 미만이고 지금 안 오면 null)
function getRainTip(currentPrecipitationTypeCode: number, probability: number | null): string | null {
  // 확률을 알면 문구 뒤에 붙여서 판단은 사용자에게 맡긴다
  const probabilityNote = probability === null ? '' : ` (12시간 내 최대 ${probability}%)`;

  // 지금 실제로 내리고 있으면 확률과 상관없이 안내
  if (SNOW_ONLY_CODES.includes(currentPrecipitationTypeCode)) {
    return `☃️ 지금 눈이 와요${probabilityNote}`;
  }
  if (currentPrecipitationTypeCode !== 0) {
    return `☔ 지금 비가 와요, 우산 챙기세요${probabilityNote}`;
  }
  if (probability === null) {
    return null;
  }
  if (probability >= RAIN_PROBABILITY_THRESHOLD) {
    return `☂️ 비 올 확률 ${probability}%, 우산 챙기세요`;
  }
  if (probability >= SMALL_UMBRELLA_PROBABILITY_THRESHOLD) {
    return `🌂 비 올 확률 ${probability}%, 작은 우산 있으면 좋아요`;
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

// ⑤ 미세먼지 등급 → 마스크 안내 (못 받았거나 기준 미만이면 null)
function getDustTip(dustGradeCode: number | null): string | null {
  if (dustGradeCode === null) {
    return null;
  }
  if (dustGradeCode >= DUST_GRADE_THRESHOLD) {
    return '😷 미세먼지 나쁨, 마스크 챙기세요';
  }
  return null;
}

// ⑥ 꽃가루 위험 코드 → 안경/마스크 안내 (비시즌/못 받았거나 기준 미만이면 null)
function getPollenTip(maxPollenRiskCode: number | null): string | null {
  if (maxPollenRiskCode === null) {
    return null;
  }
  if (maxPollenRiskCode >= POLLEN_RISK_THRESHOLD) {
    return '🌼 꽃가루 많음, 안경이나 마스크 챙기세요';
  }
  return null;
}

// 진입점: 위 단계를 모아 결과 조립
export function recommendOutfit(input: OutfitInput): OutfitRecommendation {
  const baseTemperature = getBaseTemperature(input);
  const clothes = getClothesForTemperature(baseTemperature);

  const tips: string[] = [];

  const rainTip = getRainTip(input.currentPrecipitationTypeCode, input.maxPrecipitationProbability);
  if (rainTip !== null) {
    tips.push(rainTip);
  }

  const temperatureGapTip = getTemperatureGapTip(input.minTemperature, input.maxTemperature);
  if (temperatureGapTip !== null) {
    tips.push(temperatureGapTip);
  }

  const dustTip = getDustTip(input.dustGradeCode);
  if (dustTip !== null) {
    tips.push(dustTip);
  }

  const pollenTip = getPollenTip(input.maxPollenRiskCode);
  if (pollenTip !== null) {
    tips.push(pollenTip);
  }

  return { clothes, tips };
}

// ─────────────────────────────────────────────
// 내일 옷차림 미리보기 (저녁에 내일 입을 옷을 고를 때)
// ─────────────────────────────────────────────

// 이 시각(로컬 시각)부터 내일 옷차림을 함께 보여준다
export const TOMORROW_PREVIEW_START_HOUR = 18;

// 내일 미리보기를 보여줄 시간인지 (18:00~23:59)
export function shouldShowTomorrowPreview(now: Date): boolean {
  return now.getHours() >= TOMORROW_PREVIEW_START_HOUR;
}

// 입력: 내일 일별 예보 값
export interface TomorrowOutfitInput {
  minTemperature: number | null;
  maxTemperature: number | null;
  maxPrecipitationProbability: number | null;
}

// 내일 추천. 출근길 기준이라 아침 최저기온으로 옷을 고른다 (최저가 없으면 최고기온)
// 미세먼지·꽃가루는 내일 값이 없어서 빼고, 비는 내일 최대 강수확률로 안내한다
export function recommendTomorrowOutfit(input: TomorrowOutfitInput): OutfitRecommendation | null {
  const baseTemperature = input.minTemperature ?? input.maxTemperature;
  if (baseTemperature === null) {
    return null;
  }
  return recommendOutfit({
    currentTemperature: baseTemperature,
    feelsLikeTemperature: null,
    currentPrecipitationTypeCode: 0, // 아직 오지 않은 날이라 "지금 비" 안내는 쓰지 않는다
    minTemperature: input.minTemperature,
    maxTemperature: input.maxTemperature,
    maxPrecipitationProbability: input.maxPrecipitationProbability,
    dustGradeCode: null,
    maxPollenRiskCode: null,
  });
}

// 두 추천의 옷 목록이 같은지 (같으면 내일 칸에서 옷 태그를 생략한다)
export function isSameClothes(a: OutfitRecommendation, b: OutfitRecommendation): boolean {
  return a.clothes.length === b.clothes.length && a.clothes.every((item, index) => item === b.clothes[index]);
}
