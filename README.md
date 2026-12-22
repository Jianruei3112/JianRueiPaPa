# LINE 語音輸入

這是給簡睿使用的純靜態網頁工具，可在 iPhone 與電腦瀏覽器把語音轉成**臺灣繁體中文**，再複製到 LINE。網站沒有後端，放到 GitHub Pages 就能使用。

正式網址：https://jianruei3112.github.io/JianRueiPaPa/

## 功能

- iPhone Safari / 主畫面 App：大麥克風按鈕、音量條、複製文字、開啟 LINE
- 語音辨識引擎：Groq Whisper（建議）、OpenAI、Google Gemini、瀏覽器即時辨識（免金鑰試用）
- 所有辨識結果都會轉成臺灣繁體中文
- 可選口語順稿：去掉贅字並補上標點
- Windows 電腦版快捷鍵工具：下載 `line-voice-windows.zip`

## 立刻使用網頁版

1. 用 iPhone 的 Safari 開啟上方網址。不要用 LINE 內建瀏覽器。
2. 點分享圖示，再點「加入主畫面」。
3. 到「設定」分頁，依照教學申請免費 Groq 金鑰並儲存。
4. 回到「語音」分頁，點麥克風開始說話。
5. 辨識完成後點「複製文字」，再到 LINE 貼上。

還沒金鑰時，可先在設定改選「瀏覽器即時辨識（免金鑰試用）」。

## API 金鑰存在哪裡

金鑰只存在您自己裝置的瀏覽器 localStorage，並由瀏覽器直接送到您選擇的服務商。這個網站沒有伺服器，也不會收集金鑰。

## Windows 電腦版

1. 打開網站的「Windows」分頁，下載 `line-voice-windows.zip`
2. 解壓縮後先執行 `install.bat`
3. 在 `config.json` 填入 Groq 金鑰，或把引擎改成 `local`
4. 執行 `start.bat`
5. 在 LINE 電腦版按 F8 錄音，文字會自動貼上

詳細步驟請看網站「Windows」分頁，或壓縮檔內的 `README.md`。

## 放到 GitHub Pages

這個儲存庫根目錄已經是完整靜態網站，不需要建置。

1. 打開 GitHub 儲存庫的 Settings → Pages
2. Source 選 Deploy from a branch
3. Branch 選 `main`，資料夾選 `/ (root)`
4. 儲存後稍等片刻，即可用上方網址開啟

所有路徑都使用相對路徑，例如 `./styles.css`、`./app.js`，因此放在 `/JianRueiPaPa/` 子路徑也能正常載入。

## 檔案說明

- `index.html`、`styles.css`、`app.js`：網頁主程式
- `manifest.json`、`icon-192.png`、`icon-512.png`、`sw.js`：主畫面 App 設定
- `vendor/opencc-js-full.js`：簡體轉臺灣繁體
- `windows-tool/`：Windows 工具原始碼
- `line-voice-windows.zip`：Windows 工具壓縮檔
- `.nojekyll`：讓 GitHub Pages 直接提供靜態檔案
