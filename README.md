# 日語練習帳 N5・N4

給剛背完五十音的人：像參考書一樣有系統，但每一課都能動手練習。每天一課，大約 30 分鐘。

- **30 課**：第 1–20 課是 N5 核心文法，第 21–30 課是 N4 常用文法
- **5 堂預備課**：招呼語、數字、星期與日期、年齡與樓層、家族，排在第 1 課前面（不算進綜合測驗）
- **每課 4 步驟**：單字 → 文法（接續公式、例句、台灣人常犯的錯、小試身手）→ 生活會話角色扮演 → 8 題練習（最後再加 3 題前面學完的課，優先挑錯題本裡的）
- **會話模式**：除了從選項挑回應，還可以開「只聽聲音」（對方的台詞先遮住，聽不懂再看字幕）和「自己說」（只給中文提示，自己開口說完再看答案、自評），兩個可以同時開
- **題型**：選擇、句子重組、打字（可以直接打羅馬拼音）、聽力
- **每日任務**：今天要學的課＋到期的單字卡、例句卡和數字卡，完成就在月曆上蓋章、累積連續天數
- **複習**：單字卡間隔複習（快忘記時才出現；記得兩次以上的單字改成看中文想日文）＋例句卡（每個文法點挑一句，看中文說出整句日文）＋數字卡（76 張日期、年齡、樓層、量詞的特殊念法，看數字說念法，卡背對照容易搞混的念法；讀完那課的文法才加入，每天最多排 6 張新卡）＋錯題本（隔天以後答對才移除）＋數字練習（價錢、時間、日期、年齡與樓層，每次隨機出 10 題：聽日文寫數字，或看數字打念法）
- **綜合測驗**：每 5 課一份，共 6 份。5 課的文法和單字混在一起出 30 題（每課文法 4 題＋單字 2 題，每次重新抽），80% 合格；結果頁會標出哪一課要回去複習。答錯的文法題進錯題本，答錯的單字會排回今天的單字卡
- **主題單字**：索引頁的「主題」分頁，11 個主題（數字的特殊念法、顏色、身體與症狀、交通、點餐…）共 273 個字，可以全部播放，查詢用，不進單字卡
- **其他**：振假名開關、遮住中文自我測驗、瀏覽器日語朗讀、索引查詢、深色模式、可加到手機主畫面離線使用
- **雲端同步**（選用）：用 Email 登入後，手機和電腦的進度自動合併

## 在自己電腦上執行

需要 [Node.js](https://nodejs.org/) 20 以上。

```bash
npm install
npm run dev
```

打開 <http://localhost:5173> 就能用。沒有設定 Supabase 也能完整使用，進度會存在瀏覽器裡。

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 開發模式（改程式會即時更新） |
| `npm run build` | 型別檢查 + 打包到 `dist/` |
| `npm run preview` | 預覽打包結果（<http://localhost:4173/learn_japanese/>） |
| `npm run check:data` | 檢查課程資料：振假名格式、答案、會話角色等 |

> 這台電腦的環境變數有 `NODE_ENV=production`，會讓 npm 略過開發用套件。專案裡的 `.npmrc`（`include=dev`）已經處理好了，照常 `npm install` 就行。

## 設定雲端同步（Supabase）

只有你自己使用的話，Supabase 的免費方案就很夠用。

1. **建立專案**：到 [supabase.com](https://supabase.com) 註冊，按 New project。Region 選 Tokyo 或 Singapore 會比較快。
2. **建立資料表**：左側 SQL Editor → 貼上 [`supabase/schema.sql`](supabase/schema.sql) 的內容 → Run。
3. **設定登入網址**：Authentication → URL Configuration
   - Site URL：`https://lily0902.github.io/learn_japanese/`
   - Redirect URLs 加入兩個：`http://localhost:5173/**`、`https://lily0902.github.io/learn_japanese/**`
4. **讓信裡也有驗證碼**（建議）：Authentication → Email Templates，在「Magic Link」和「Confirm signup」兩個範本裡加一行 `驗證碼：{{ .Token }}`。
   登入連結必須在「按下寄送的那個瀏覽器」打開；如果你在電腦上按寄送、卻在手機收信，就改輸入信裡的 6 位數驗證碼。
5. **填入金鑰**：Project Settings → API，複製 Project URL 和 `anon` `public` key。
   - 本機：把 `.env.example` 複製成 `.env.local`，填入這兩個值，重新 `npm run dev`
   - GitHub Pages：repo 的 Settings → Secrets and variables → Actions → **Variables**，新增 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`
6. **登入一次**：到網站的「設定 → 雲端同步」輸入 Email，收信登入。
7. **關閉註冊**：第一次登入成功後，到 Authentication → Sign In / Providers，關掉「Allow new users to sign up」。這樣就只有你能登入。

**安全性**：`anon` key 本來就是設計給前端用的公開金鑰，資料靠資料表的 Row Level Security 保護——每個登入的人只能讀寫自己那一列。

**同步規則**：兩台裝置都有學的話會自動合併，不會互相覆蓋。課程步驟只要任一邊完成就算完成；單字卡、例句卡、錯題和設定以最後更新的為準（還沒複習過的新卡不會蓋掉另一邊的紀錄）。

## 部署到 GitHub Pages

1. 把專案 push 到 GitHub 的 `main` 分支。
2. repo 的 Settings → Pages → Source 選 **GitHub Actions**。
3. 之後每次 push 到 `main`，[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 會自動檢查課程資料、打包並部署。

網址會是 <https://lily0902.github.io/learn_japanese/>。用手機瀏覽器打開後選「加到主畫面」，就能像 App 一樣使用，沒網路時也能打開。

## 專案結構

```
src/
├── data/            課程內容（n5-part1.ts、n5-part2.ts、n4.ts）與資料型別 types.ts
├── lib/             不依賴 React 的工具：振假名、羅馬拼音轉假名、語音、間隔複習、日期
├── state/           全域狀態（store.ts）、動作（actions.ts）、查詢（selectors.ts）、
│                    合併規則（merge.ts）、Supabase 同步（sync.ts）
├── components/      共用元件：版面、圖示、振假名文字、朗讀按鈕、印章、提示訊息
├── pages/           各頁面：今日、目錄、課程、綜合測驗、複習、索引、設定
├── unit/            課程的四個步驟：單字、文法、會話、練習
└── quiz/            題目引擎：選擇、聽力、重組、打字；綜合測驗的出題規則（exam.ts）
```

狀態管理沒有用額外套件，而是用 React 內建的 `useSyncExternalStore` 接一個小型 store（[`src/state/store.ts`](src/state/store.ts)），適合拿來理解 React 怎麼訂閱外部資料。

## 新增或修改課程

課程都在 `src/data/`，格式說明寫在 [`src/data/types.ts`](src/data/types.ts)。重點：

- 振假名寫成 `食[た]べます`，漢字後面直接接 `[讀音]`
- `**重點**` 會變成螢光筆，`（　）` 會變成填空底線
- 選項陣列的**第一個**永遠是正確答案，畫面上會自動打亂

- 文法點和練習題加在陣列**最後**：錯題本用順序當 id，插在中間會對錯題目

改完跑一次 `npm run check:data`，它會抓出格式錯誤、沒有說明的錯誤選項、打字題答案無法用假名輸入等問題，也會把每份綜合測驗實際抽 200 次，確認題數和自動產生的單字題都正常。

補充已上線的內容時，在 [`src/data/updates.ts`](src/data/updates.ts) 加一筆紀錄（改錯字不用），已經學完那個步驟的話，首頁就會提醒回去看。`npm run check:data` 發現內容數量變了會報錯，加完紀錄跑 `npm run check:data -- --accept` 更新數量表（`scripts/content-counts.json`）。

### 重音

單字的重音在 [`src/data/accents.ts`](src/data/accents.ts)，是腳本產生的，不要手動改。它同時查 UniDic 和 Wiktionary，以下六種狀態會寫進網站：

- **一致**：兩邊一樣；兩邊列的重音只有部分相同時，採用共同的那個
- **規則**：〜ます形。單一動詞的〜ます、〜ません，重音核在倒數第 2 拍，〜ました 在倒數第 3 拍。名詞＋します：名詞是平板，核在「ま」；不是平板的話，核跟名詞一樣。規則推出來的跟 Wiktionary 不同時，改列「不一致」
- **採用 Wiktionary**：複合詞 UniDic 沒有整個詞的重音，Wiktionary 有而且註明了出處，用它的第一個值
- **規則推論**：看過報告之後照構詞規律直接決定的。這類決定都寫在 [`lookup.py`](scripts/accent/lookup.py) 的 `MANUAL`、`NOUN_HEAD`、`NO_MARK`、`EXTRA_NOTES`，重跑也會保留
- **兩個 Wiktionary 一致**：上面都查不到的，再查 ja.wiktionary，跟 en.wiktionary 一樣才採用。ja 和 en 的編者常常互相參考，不算完全獨立，可信度比「一致」低
- **人工確認**：有人查過辭典的，填在 [`scripts/accent/checked.csv`](scripts/accent/checked.csv)，優先於上面所有判斷

「〜」開頭的詞尾、助詞和 `NO_MARK` 裡的詞標「不標」。其他狀態（不一致、缺資料、複合詞）列在 `scripts/accent/accent-report.csv`，不顯示在網站上。

腳本也會產生 `SPEAK_KANJI`：單字平常念假名，避免「何」這種多音字念錯，但有些字的假名單獨念，會配到別的同音字、念出別的重音，例如 あめ 會被當成 飴（平板），不是 雨（頭高）。這些字朗讀時改念漢字。條件是漢字本身的讀音和重音都對得上；只有一個字的漢字，則要真的配到同音字才改。

**查辭典補重音**：在 `checked.csv` 的「重音」欄填數字（0 = 平板，n = 第 n 拍之後下降），「出處」欄寫查的辭典，再重跑 `lookup.py`。用 Excel 編輯時，存檔要選「CSV UTF-8（逗號分隔）」。不要改 `accent-report.csv` 的「採用」欄，那是腳本產生的，重跑會蓋掉。CSV 的 acc_ref 欄是 Wiktionary 引用的辭典：DJR 是大辭林，NHK 是 NHK 日本語發音アクセント辭典，SMK 是新明解國語辭典（後面的數字是版次）。新增或改了單字之後重跑：

```bash
pip install fugashi unidic-lite        # 第一次才需要
npx tsx scripts/accent/export-words.ts
python scripts/accent/lookup.py        # Wiktionary 每秒查一次，全部大約 10～15 分鐘；查過的有快取
```
