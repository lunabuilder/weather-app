// 체감온도 계산 (기상청 기상자료개방포털 산출식)
// 여름철(5~9월): 기온 + 습도(습구온도), 겨울철(10~4월): 기온 + 바람

const SUMMER_MONTHS = [5, 6, 7, 8, 9];

// 겨울철 공식은 기온 10°C 이하, 풍속 1.3 m/s 이상일 때만 쓴다 (그 밖에는 기온 그대로)
const WIND_CHILL_MAX_TEMPERATURE = 10;
const WIND_CHILL_MIN_WIND_SPEED = 1.3;

// 소수 첫째 자리까지
function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

// 습구온도 (Stull 추정식). 기온(°C)과 상대습도(%)로 계산
export function calculateWetBulbTemperature(temperature: number, humidity: number): number {
  return (
    temperature * Math.atan(0.151977 * Math.sqrt(humidity + 8.313659)) +
    Math.atan(temperature + humidity) -
    Math.atan(humidity - 1.67633) +
    0.00391838 * Math.pow(humidity, 1.5) * Math.atan(0.023101 * humidity) -
    4.686035
  );
}

// 여름철 체감온도 (2022.6.2. 바뀐 기상청 산출식)
export function calculateSummerFeelsLike(temperature: number, humidity: number): number {
  const wetBulb = calculateWetBulbTemperature(temperature, humidity);
  const feelsLike =
    -0.2442 +
    0.55399 * wetBulb +
    0.45535 * temperature -
    0.0022 * wetBulb * wetBulb +
    0.00278 * wetBulb * temperature +
    3.0;
  return roundToOneDecimal(feelsLike);
}

// 겨울철 체감온도 (JAG/TI 공식). 풍속은 m/s로 받아 km/h로 바꿔 넣는다
export function calculateWindChill(temperature: number, windSpeedMs: number): number {
  if (temperature > WIND_CHILL_MAX_TEMPERATURE || windSpeedMs < WIND_CHILL_MIN_WIND_SPEED) {
    return temperature;
  }
  const windSpeedKmh = windSpeedMs * 3.6;
  const windFactor = Math.pow(windSpeedKmh, 0.16);
  const feelsLike = 13.12 + 0.6215 * temperature - 11.37 * windFactor + 0.3965 * windFactor * temperature;
  return roundToOneDecimal(feelsLike);
}

// 계절에 맞는 체감온도 (month: 한국 시각 1~12월)
export function calculateFeelsLike(temperature: number, humidity: number, windSpeedMs: number, month: number): number {
  if (SUMMER_MONTHS.includes(month)) {
    return calculateSummerFeelsLike(temperature, humidity);
  }
  return calculateWindChill(temperature, windSpeedMs);
}
