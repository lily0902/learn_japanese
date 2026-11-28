import { createHashRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from 'react-router-dom';
import { Layout } from './components/Layout';
import Home from './pages/Home';
import Toc from './pages/Toc';
import UnitPage from './pages/UnitPage';
import ExamPage from './pages/ExamPage';
import Review from './pages/Review';
import IndexPage from './pages/IndexPage';
import Settings from './pages/Settings';

/*
 * 用 hash 路由（網址長得像 #/unit/3），放在 GitHub Pages 上重新整理也不會 404。
 * 用 data router（createHashRouter）才能用 useBlocker：綜合測驗作答中離開要先確認
 */
const routes = createRoutesFromElements(
  <Route element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="toc" element={<Toc />} />
    <Route path="unit/:id/:step?" element={<UnitPage />} />
    <Route path="exam/:id" element={<ExamPage />} />
    <Route path="review/:mode?" element={<Review />} />
    <Route path="index/:tab?/:topic?" element={<IndexPage />} />
    <Route path="settings" element={<Settings />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route>,
);

// 第一次 render 才建立：main.tsx 可能先改寫網址（登入錯誤導到設定頁），router 要讀到改寫後的網址。
// 放在模組層只建一次（StrictMode 會把 useState 的初始化跑兩次，多建的那個會一直監聽網址）
let router: ReturnType<typeof createHashRouter> | undefined;

export default function App() {
  router ??= createHashRouter(routes);
  return <RouterProvider router={router} />;
}
