// 내 컴퓨터에서 개발할 때 쓰는 서버 실행 파일 (Vercel 배포에서는 쓰지 않는다)

// .env 파일을 가장 먼저 읽는다 (아래 라우트 파일들이 process.env 값을 쓰기 때문에 순서 중요)
import 'dotenv/config';
import app from './app.js';

const PORT = Number(process.env.PORT) || 5000;

// 기상청 API허브 인증키 누락 경고 (날씨, 예보)
if (!process.env.WEATHER_HUB_SERVICE_KEY) {
  console.warn('⚠️  WEATHER_HUB_SERVICE_KEY가 없습니다. server/.env를 확인하세요.');
}

// 공공데이터포털 인증키 누락 경고 (미세먼지, 꽃가루)
if (!process.env.DATA_GO_KR_SERVICE_KEY) {
  console.warn('⚠️  DATA_GO_KR_SERVICE_KEY가 없습니다. 미세먼지/꽃가루가 동작하지 않아요. server/.env를 확인하세요.');
}

// 카카오 키 누락 경고 (동네 이름)
if (!process.env.KAKAO_REST_API_KEY) {
  console.warn('⚠️  KAKAO_REST_API_KEY가 없습니다. 동네 이름 대신 측정소 이름이 보여요. server/.env를 확인하세요.');
}

// 서버 동작 확인용 (기존 주소 유지)
app.get('/', (_req, res) => {
  res.json({ message: 'Weather API Server' });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
