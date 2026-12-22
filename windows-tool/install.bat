@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================
echo  LINE 語音輸入 - Windows 安裝程式
echo ========================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo 找不到 Python。
  echo 請先到 https://www.python.org/downloads/windows/ 安裝 Python 3.10 以上版本，
  echo 安裝時請勾選 Add python.exe to PATH，完成後再重新執行 install.bat。
  echo.
  pause
  exit /b 1
)

echo 正在建立虛擬環境 .venv ...
python -m venv .venv
if errorlevel 1 (
  echo 建立虛擬環境失敗。請確認 Python 安裝完整後再試一次。
  pause
  exit /b 1
)

call ".venv\Scripts\activate.bat"
echo 正在更新 pip ...
python -m pip install --upgrade pip
echo 正在安裝所需套件，第一次可能需要幾分鐘 ...
pip install -r requirements.txt
if errorlevel 1 (
  echo 套件安裝失敗。請確認網路連線後再執行一次 install.bat。
  pause
  exit /b 1
)

if not exist "config.json" (
  copy /Y "config.example.json" "config.json" >nul
  echo 已建立 config.json，請用記事本打開並填入 Groq API 金鑰。
) else (
  echo 已偵測到既有的 config.json，不會覆蓋您的設定。
)

echo.
echo 安裝完成。
echo 1. 用記事本打開 config.json，填入 groq_api_key
echo 2. 或把 engine 改成 local，即可使用本機離線辨識（免金鑰）
echo 3. 接著執行 start.bat
echo.
pause
