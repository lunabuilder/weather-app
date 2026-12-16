import axios from 'axios';

// 외부 API(기상청·에어코리아)가 응답 없이 멈춰도 이 시간 뒤에는 실패로 끝낸다
export const REQUEST_TIMEOUT_MS = 5000;

export const httpClient = axios.create({ timeout: REQUEST_TIMEOUT_MS });

// 시간 초과로 실패했는지
export function isTimeoutError(error: unknown): boolean {
  return axios.isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
}
