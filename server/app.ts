// Express 앱 조립 (라우트 등록만 하고, 실행(listen)은 하지 않는다)
//
// 같은 앱을 두 곳에서 쓰기 때문에 "조립"과 "실행"을 나눴다:
// - 내 컴퓨터: server/index.ts 가 이 앱을 import 해서 5000번 포트로 실행
// - Vercel 배포: api/index.ts 가 이 앱을 서버리스 함수로 그대로 내보냄
// (Spring Boot로 치면 컨트롤러 등록은 같고, 내장 톰캣으로 띄우냐 다른 곳에 올리냐만 다른 것)
//
// 상대 경로 import 끝에 .js를 붙이는 이유:
// Vercel은 .ts를 .js로 하나씩 변환만 하고 묶지(번들) 않는다. 이때 Node.js ESM은 확장자 없는 경로를
// 찾지 못하므로, 변환 후 파일 이름(.js)으로 적어 둔다. TypeScript와 tsx는 .js를 보고 .ts를 찾아 준다.
import express from 'express';
import cors from 'cors';
import weatherKmaRoutes from './routes/weatherKma.js';
import airKoreaRoutes from './routes/airKorea.js';
import pollenKmaRoutes from './routes/pollenKma.js';
import kakaoLocalRoutes from './routes/kakaoLocal.js';

const app = express();

app.use(cors());
app.use(express.json());

// 기상청 날씨 (/api/weather-kma/current, /api/weather-kma/forecast)
app.use('/api/weather-kma', weatherKmaRoutes);

// 에어코리아 미세먼지 (/api/air-korea/dust)
app.use('/api/air-korea', airKoreaRoutes);

// 기상청 꽃가루 위험지수 (/api/pollen-kma)
app.use('/api/pollen-kma', pollenKmaRoutes);

// 카카오 동네 이름 (/api/location/region)
app.use('/api/location', kakaoLocalRoutes);

// 서버 동작 확인용
app.get('/api/health', (_req, res) => {
  res.json({ message: 'Weather API Server' });
});

export default app;
