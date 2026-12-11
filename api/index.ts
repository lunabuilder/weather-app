// Vercel 서버리스 함수 진입점
//
// Vercel은 api/ 폴더의 파일을 하나씩 서버리스 함수로 만든다.
// 여기서는 내 컴퓨터에서 쓰는 Express 앱(server/app.ts)을 그대로 내보낸다.
// vercel.json의 rewrites 설정으로 /api/로 시작하는 모든 요청이 이 함수로 들어오고,
// 그 다음은 Express가 평소처럼 주소를 보고 라우트를 찾아간다.
// (Spring으로 치면 DispatcherServlet 하나가 모든 요청을 받아 컨트롤러로 나눠 주는 것과 같다)
//
// API 키는 Vercel 대시보드 → Settings → Environment Variables에 넣는다 (.env 파일은 올리지 않음)
import app from '../server/app.js';

export default app;
