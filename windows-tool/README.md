# LINE 語音輸入 Windows 快捷鍵工具

這是給 Windows 電腦使用的語音轉文字工具。您可以在 LINE 電腦版或其他視窗裡，用快捷鍵把說話內容轉成**臺灣繁體中文**，並自動貼上。

## 這個工具能做什麼

- 預設按 **F8** 開始／結束錄音
- 可選 Groq Whisper、OpenAI，或本機離線 faster-whisper（完全免金鑰）
- 自動把結果轉成臺灣繁體中文
- 自動複製到剪貼簿，並送出 Ctrl+V 貼到目前視窗

## 安裝前準備

1. 請使用 Windows 10 或 Windows 11。
2. 請先安裝 Python 3.10 以上版本：  
   https://www.python.org/downloads/windows/
3. 安裝 Python 時，請務必勾選 **Add python.exe to PATH**。
4. 請確認電腦有可用的麥克風。

## 安裝步驟

1. 把 `line-voice-windows.zip` 解壓縮到任意資料夾，例如桌面或「文件」。
2. 打開解壓後的資料夾。
3. 對 `install.bat` 點兩下。
4. 等待畫面顯示「安裝完成」。第一次安裝需要網路，時間可能較久。
5. 用記事本打開 `config.json`。
6. 若使用 Groq（建議）：
   - 到 https://console.groq.com/keys 申請免費金鑰
   - 把金鑰貼到 `groq_api_key` 後面的引號中間
   - 確認 `engine` 是 `groq`
7. 若要完全免金鑰：
   - 把 `engine` 改成 `local`
   - 第一次辨識時會下載本機模型，請保持網路暢通
8. 存檔後，對 `start.bat` 點兩下啟動。
9. 黑色視窗請保持開啟，不要關掉。

## 怎麼用在 LINE

1. 先啟動 `start.bat`。
2. 打開 LINE 電腦版，點進聊天輸入框。
3. 預設是 toggle 模式：按一下 **F8** 開始說話，再按一下 **F8** 結束。
4. 工具會辨識、轉成臺灣繁體中文、複製，並自動貼上。
5. 確認文字後即可送出。

## 設定說明（config.json）

| 欄位 | 說明 |
| --- | --- |
| `hotkey` | 快捷鍵，預設 `f8` |
| `mode` | `toggle` 為按一下開始、再按一下結束；`hold` 為按住錄音、放開結束 |
| `engine` | `groq`、`openai` 或 `local` |
| `groq_api_key` | Groq 金鑰 |
| `groq_model` | 預設 `whisper-large-v3-turbo`，也可改 `whisper-large-v3` |
| `openai_api_key` | OpenAI 金鑰 |
| `openai_model` | 預設 `gpt-4o-mini-transcribe`，也可改 `whisper-1` |
| `faster_whisper_model` | 本機模型大小，例如 `small`、`medium` |
| `auto_paste` | `true` 會自動貼上；`false` 只複製到剪貼簿 |
| `polish` | `true` 會再做口語順稿，去掉贅字並補標點 |
| `max_record_seconds` | 最長錄音秒數，預設 90 |

## 一分鐘申請 Groq 金鑰

1. 開啟 https://console.groq.com/keys
2. 註冊或登入，可用 Google 帳號
3. 點 **Create API Key**
4. 名稱可填「LINE語音」
5. 立刻複製以 `gsk_` 開頭的金鑰
6. 貼到 `config.json` 的 `groq_api_key`
7. 存檔後重新啟動 `start.bat`

## 常見問題

**按了 F8 沒反應**  
請確認 `start.bat` 的視窗還開著，並先點一下要輸入文字的視窗。

**出現找不到 Python**  
請重新安裝 Python，並勾選 Add python.exe to PATH。

**出現金鑰錯誤**  
請確認金鑰沒有多餘空白，也還沒被刪除。

**本機模式第一次很慢**  
這是正常的，因為正在下載模型。之後就可以離線使用。

**不想自動貼上**  
把 `auto_paste` 改成 `false`，辨識後再到 LINE 手動貼上。

## 隱私說明

- 金鑰只存在您自己電腦的 `config.json`
- 使用 Groq 或 OpenAI 時，錄音會由這支工具直接送到該服務商
- 使用 `local` 模式時，辨識完全在您的電腦上進行
- 本工具不會把金鑰上傳到 GitHub Pages 網站
