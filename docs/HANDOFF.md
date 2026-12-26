# audio-trim 接手紀錄

> 狀態：**已完成本機交付與驗收（`v001 · Beta`），待 GH 發布員統一建倉發布**
> 日期：2026-12-26（Asia/Taipei）

## 目前狀態與 GH 單線解耦交接

- **版號**：`v001 · Beta`（`version.js` 維持標準 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne`）。
- **本機狀態**：已完成高品質 80/20 MVP 實作、專屬波形雙手柄圖示、單檔 `offline.html` 建置、完整自動化驗收與乾淨本機 `git commit`。
- **GH 發布狀態**：依新 App 首發 GH 單線解耦原則，**未執行** `gh repo create`、`git push`、Pages 啟用、`publish-app.mjs --publish` 或 `directory-queue`。待常駐窗口「**GH 發布員**」單線排隊接手：
  - 預定 Repo：`peterkuo/audio-trim`（public，branch: `main`，Pages source: `main` root）
  - 預定正式網址：`https://peterkuo.github.io/audio-trim/`
  - 公開目錄名稱：`tools/directory-names.json` 已填齊 18 語系並通過 `validateDirectoryNames` 驗證（不加硬地區 `data-region` 標記，屬通用型工具）。
  - `webApps` 公開清單同步：待 GH 發布員建倉、推送、驗收 Pages 後投遞 `directory-queue`。

## 產品定位與核心賣點

- **定位**：純本機 Web Audio API 波形剪輯器與鈴聲製作器（零上傳保護私人錄音）。
- **一句介紹草稿**：拖放音檔即剪、雙手柄精準至 0.1 秒、淡入淡出與峰值正規化，一鍵純本機匯出標準 WAV（零上傳、離線可用）。
- **已實作核心功能**：
  - 拖放或選檔載入 `MP3 / WAV / M4A / OGG`（亦相容 `.aac/.flac/.webm` 瀏覽器可解碼格式）
  - 內建純 JS 合成 8.0 秒溫暖和弦範例音訊（首屏 1 秒可用、不依賴外部音檔或 `OfflineAudioContext`）
  - HiDPI Canvas 高清晰波形圖，即時呈現選區、淡入／淡出曲線、正規化放大預覽與 −0.3 dBFS 參考線
  - 雙手柄拖曳選取起訖時間（精準至 0.1 秒、44px 觸控熱區、`setPointerCapture`、支援平移選區及鍵盤方向鍵微調）
  - 起點／終點 `−0.1 / +0.1` 步進與手動輸入（支援秒數或 `MM:SS.d`）
  - 選區試聽與循環播放（`Space` 播放／停止、即時赭紅播放頭）
  - 淡入／淡出秒數滑桿（上限自動限制為選區長度一半）＋峰值正規化開關（目標 −0.3 dBFS，靜音區間安全不爆音）
  - 純本機 16-bit PCM RIFF/WAVE 編碼器與一鍵匯出（檔名自動消毒）
  - R053 分享二分：純個人工具，分享鈕收進「？」說明頁頂端（僅分享固定公開網址，絕不含音檔）
  - 全站許願箱連結：保留於「？」說明頁底部（`https://peterkuo.github.io/webApps/feedback/?app=audio-trim&v=v001&lang=...`），離線單檔保留且僅放行該精確前綴
  - `canApplyUpdate()` 保護已載入私人音檔的使用者，避免手動檢查更新時誤重載遺失編輯狀態

## 施工前查核與適用條件

- **查核日期**：2026-12-26（全自動授權開工）
- **已檢視規範**：`C:\projects\webApp\AGENTS.md`、`webapp-kit/AGENTS.md`、`webapp-kit/publishing.md`、`webapp-kit/docs/TASTE.md`
- **目標裝置**：全裝置（桌面 1280×800、手機直向 390×844、手機橫向 844×390、平板）
- **硬體權限**：無（純本機檔案選擇與 Web Audio API，不請求麥克風／鏡頭）
- **Beta 暫緩項目（轉正前補齊）**：
  - 16 個非中英語系的 `audio-trim` 專屬 UI 字串目前以英文安全回退（通用介面與 `tools/directory-names.json` 均已齊備 18 語）。
  - Beta 轉正前須執行 5 角色黑盒假人驗貨（Persona QA）並補實機 Safari/Chrome iOS/Android 音檔解碼與下載驗證。

## 檔案分工、資料保存、版本與快取機制

- `index.html` / `style.css`：主畫面與「？」說明頁、無印風暖紙白／墨綠／赭紅低彩度實體工具樣式。
- `audio-dsp.js`：純計算 DSP 與 16-bit PCM WAV 編碼模組（同時相容瀏覽器與 Node 單元測試）。
- `app.js`：UI 控制器、HiDPI Canvas 繪圖、Pointer 雙手柄拖曳、播放、匯出、R053 分享、生命週期資源回收。
- `locales.js`：18 語系完整 key 結構（通用鍵 18 語、`audio-trim` 專屬鍵 `zh-TW` / `en` + 英文回退）。
- `site.js` / `download.js` / `versions.js` / `sw.js`：雙快取隔離（瀏覽器自動查版 vs 主畫面手動更新）、GoatCounter 統計隔離、離線下載與歷史版本框架。
- `localStorage`：僅保存語言偏好（`audio-trim.language`）與非音訊開關（`audio-trim.prefs`: `loop`, `normalize`），全程 `try/catch` 容錯；音檔僅存於記憶體。
- `offline.html`：由 `node tools/offline.mjs` 產生，內嵌 CSS 與核心腳本，不含統計與更新腳本，保留 `#feedback` 連結。
- `icons/app-180.png`, `app-192.png`, `app-512.png`：由 `tools/icons.mjs` 以 2×2 超採樣繪製的專屬波形雙手柄圖示。

## 測試結果與未驗證項目

- **已通過（2026-12-26）**：
  - `node tools/prepare-preview.mjs`：`Preview v001` 成功產生 `offline.html`
  - `node --test tools/verify.mjs`：20/20 PASS（含 18 語、`directory-names.json`、離線單檔與 CSP/歷史建置檢查、GoatCounter 隔離、孤兒控件檢查、DSP 與 WAV Header 單元測試）
  - `node ../webapp-kit/tools/stability-lint.mjs audio-trim`：`0 error(s), 0 warn(s)`
  - `node ../webapp-kit/tools/stability-smoke.mjs audio-trim`：`5/5 gates PASS`（`clean-load`, `corrupt-storage`, `viewports-overflow`, `offline-mode`, `rapid-clicks`）
  - 無頭瀏覽器深度 DOM QA（桌面 1280×800、手機 390×844、`de`/`ar` RTL、`file://` `offline.html`）：0 `console.error` / `pageerror`、0 水平溢位、0 Hit-Test 遮擋、0 過小觸控按鈕（≥ 44px）、選區微調／Fade／Normalize／Loop／WAV 匯出與 R053 分享對話框全正常。
- **待實機驗證**：
  - iOS Safari / Android Chrome 實體手機匯入 M4A / OGG / MP3 解碼與 WAV 下載體驗、主畫面安裝與安全區視覺、螢幕閱讀器朗讀。
- **待 GH 發布員執行**：
  - GitHub 建倉、推送、Pages 部署與正式站驗收、`webApps` 公開目錄收錄與 Sitemap 更新、GoatCounter 線上計數核實。

## 本機預覽、測試與發布指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
node ../webapp-kit/tools/stability-lint.mjs audio-trim
node ../webapp-kit/tools/stability-smoke.mjs audio-trim
```

## 共用測試清單

- 已透過 `node ../webapp-kit/tools/catalog.mjs --add audio-trim` 登記 Local 清單（實際狀態以完成訊息為準）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T16:40:37.345Z
- **GitHub 儲存庫**：https://github.com/peterkuo/audio-trim（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/audio-trim/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs audio-trim --sync --queue` 投遞至 `webApps` 待合批收錄。
