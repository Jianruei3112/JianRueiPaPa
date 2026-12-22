@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo 尚未安裝。請先執行 install.bat。
  pause
  exit /b 1
)

if not exist "config.json" (
  copy /Y "config.example.json" "config.json" >nul
  echo 已建立 config.json。若要使用 Groq，請先填入金鑰後再重新啟動。
)

echo 正在啟動 LINE 語音輸入快捷鍵工具...
echo 啟動後請保持這個視窗開啟。預設快捷鍵是 F8。
echo.
".venv\Scripts\python.exe" voice_to_line.py
echo.
echo 工具已結束。
pause
