# -*- coding: utf-8 -*-
"""Windows 快捷鍵語音轉文字工具：錄音後轉成臺灣繁體中文，並貼到目前視窗。"""

from __future__ import annotations

import io
import json
import sys
import threading
import time
import wave
from pathlib import Path

import numpy as np
import pyperclip
import requests
import sounddevice as sd
from pynput import keyboard

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config.json"
EXAMPLE_PATH = ROOT / "config.example.json"

WHISPER_PROMPT = "以下為臺灣繁體中文口語內容，請加上自然標點符號，保留中英夾雜，一律使用臺灣繁體中文。"
POLISH_PROMPT = (
    "請將以下臺灣口語逐字稿整理成適合 LINE 傳送的文字。"
    "請去掉嗯、啊、那個等贅字，補上自然標點，但不要改變原意、語氣或用詞。"
    "一律使用臺灣繁體中文。只輸出整理後的文字，不要加任何說明。"
)

TAIWAN_GLOSSARY = {
    "剪下板": "剪貼簿",
    "剪切板": "剪貼簿",
    "剪貼板": "剪貼簿",
    "語音識別": "語音辨識",
    "網絡": "網路",
    "設置": "設定",
    "信息": "資訊",
    "視頻": "影片",
    "內存": "記憶體",
    "硬盤": "硬碟",
    "鼠標": "滑鼠",
    "打印": "列印",
    "服務器": "伺服器",
    "程序": "程式",
    "文件夾": "資料夾",
    "屏幕": "螢幕",
    "短信": "簡訊",
    "博客": "部落格",
    "激光": "雷射",
    "數碼": "數位",
    "質量": "品質",
}


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        if EXAMPLE_PATH.exists():
            CONFIG_PATH.write_text(EXAMPLE_PATH.read_text(encoding="utf-8"), encoding="utf-8")
            print("已從 config.example.json 建立 config.json。")
        else:
            raise FileNotFoundError("找不到 config.json，請先執行 install.bat。")
    with CONFIG_PATH.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    defaults = {
        "hotkey": "f8",
        "mode": "toggle",
        "engine": "groq",
        "groq_api_key": "",
        "groq_model": "whisper-large-v3-turbo",
        "openai_api_key": "",
        "openai_model": "gpt-4o-mini-transcribe",
        "faster_whisper_model": "small",
        "language": "zh",
        "auto_paste": True,
        "polish": False,
        "sample_rate": 16000,
        "max_record_seconds": 90,
    }
    defaults.update(data or {})
    return defaults


def to_taiwan_traditional(text: str) -> str:
    value = (text or "").strip()
    if not value:
        return ""
    try:
        from opencc import OpenCC

        converter = OpenCC("s2twp")
        value = converter.convert(value)
    except Exception as exc:  # noqa: BLE001
        print(f"OpenCC 轉換失敗，改用原文：{exc}")
    for src, dst in TAIWAN_GLOSSARY.items():
        value = value.replace(src, dst)
    return value.strip()


def wav_bytes_from_frames(frames: list[np.ndarray], sample_rate: int) -> bytes:
    if not frames:
        audio = np.zeros((0, 1), dtype=np.int16)
    else:
        audio = np.concatenate(frames, axis=0)
        if audio.dtype != np.int16:
            audio = np.clip(audio, -1.0, 1.0)
            audio = (audio * 32767).astype(np.int16)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(audio.tobytes())
    return buffer.getvalue()


class Recorder:
    def __init__(self, sample_rate: int) -> None:
        self.sample_rate = sample_rate
        self.frames: list[np.ndarray] = []
        self.stream = None
        self.lock = threading.Lock()
        self.recording = False

    def _callback(self, indata, frames, time_info, status) -> None:  # noqa: ANN001
        if status:
            print(f"錄音狀態：{status}")
        with self.lock:
            if self.recording:
                self.frames.append(indata.copy())

    def start(self) -> None:
        with self.lock:
            self.frames = []
            self.recording = True
        self.stream = sd.InputStream(
            samplerate=self.sample_rate,
            channels=1,
            dtype="float32",
            callback=self._callback,
        )
        self.stream.start()

    def stop(self) -> bytes:
        with self.lock:
            self.recording = False
            frames = list(self.frames)
        if self.stream is not None:
            try:
                self.stream.stop()
                self.stream.close()
            except Exception:
                pass
            self.stream = None
        return wav_bytes_from_frames(frames, self.sample_rate)


def transcribe_groq(wav_data: bytes, config: dict) -> str:
    key = (config.get("groq_api_key") or "").strip()
    if not key:
        raise RuntimeError("尚未填寫 Groq API 金鑰。請打開 config.json，在 groq_api_key 貼上金鑰。")
    files = {"file": ("recording.wav", wav_data, "audio/wav")}
    data = {
        "model": config.get("groq_model") or "whisper-large-v3-turbo",
        "language": config.get("language") or "zh",
        "prompt": WHISPER_PROMPT,
        "response_format": "json",
        "temperature": "0",
    }
    headers = {"Authorization": f"Bearer {key}"}
    try:
        response = requests.post(
            "https://api.groq.com/openai/v1/audio/transcriptions",
            headers=headers,
            files=files,
            data=data,
            timeout=60,
        )
    except requests.RequestException as exc:
        raise RuntimeError(f"無法連線到 Groq，請確認網路：{exc}") from exc
    if response.status_code in (401, 403):
        raise RuntimeError("Groq API 金鑰無效或沒有權限，請重新確認 config.json。")
    if response.status_code == 429:
        raise RuntimeError("Groq 請求次數過多或額度不足，請稍後再試。")
    if not response.ok:
        raise RuntimeError(f"Groq 辨識失敗（{response.status_code}）：{response.text[:200]}")
    return (response.json().get("text") or "").strip()


def transcribe_openai(wav_data: bytes, config: dict) -> str:
    key = (config.get("openai_api_key") or "").strip()
    if not key:
        raise RuntimeError("尚未填寫 OpenAI API 金鑰。請打開 config.json，在 openai_api_key 貼上金鑰。")
    files = {"file": ("recording.wav", wav_data, "audio/wav")}
    data = {
        "model": config.get("openai_model") or "gpt-4o-mini-transcribe",
        "language": config.get("language") or "zh",
        "prompt": WHISPER_PROMPT,
    }
    headers = {"Authorization": f"Bearer {key}"}
    try:
        response = requests.post(
            "https://api.openai.com/v1/audio/transcriptions",
            headers=headers,
            files=files,
            data=data,
            timeout=90,
        )
    except requests.RequestException as exc:
        raise RuntimeError(f"無法連線到 OpenAI，請確認網路：{exc}") from exc
    if response.status_code in (401, 403):
        raise RuntimeError("OpenAI API 金鑰無效或沒有權限，請重新確認 config.json。")
    if response.status_code == 429:
        raise RuntimeError("OpenAI 請求次數過多或額度不足，請稍後再試。")
    if not response.ok:
        raise RuntimeError(f"OpenAI 辨識失敗（{response.status_code}）：{response.text[:200]}")
    return (response.json().get("text") or "").strip()


_LOCAL_MODEL = None


def transcribe_local(wav_data: bytes, config: dict) -> str:
    global _LOCAL_MODEL
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise RuntimeError("尚未安裝 faster-whisper。請重新執行 install.bat。") from exc

    model_size = config.get("faster_whisper_model") or "small"
    if _LOCAL_MODEL is None:
        print(f"正在載入本機模型 {model_size}，第一次會下載，請稍候...")
        _LOCAL_MODEL = WhisperModel(model_size, device="cpu", compute_type="int8")

    tmp_path = ROOT / "_tmp_recording.wav"
    tmp_path.write_bytes(wav_data)
    try:
        segments, _info = _LOCAL_MODEL.transcribe(
            str(tmp_path),
            language=config.get("language") or "zh",
            initial_prompt=WHISPER_PROMPT,
            vad_filter=True,
        )
        text = "".join(segment.text for segment in segments).strip()
    finally:
        try:
            tmp_path.unlink(missing_ok=True)
        except Exception:
            pass
    return text


def polish_text(text: str, config: dict) -> str:
    if not config.get("polish"):
        return text
    engine = (config.get("engine") or "groq").lower()
    try:
        if engine == "groq" and (config.get("groq_api_key") or "").strip():
            response = requests.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {config['groq_api_key'].strip()}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "llama-3.3-70b-versatile",
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": POLISH_PROMPT},
                        {"role": "user", "content": text},
                    ],
                },
                timeout=60,
            )
            if response.ok:
                return (response.json()["choices"][0]["message"]["content"] or text).strip()
        if engine == "openai" and (config.get("openai_api_key") or "").strip():
            response = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {config['openai_api_key'].strip()}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "gpt-4o-mini",
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": POLISH_PROMPT},
                        {"role": "user", "content": text},
                    ],
                },
                timeout=60,
            )
            if response.ok:
                return (response.json()["choices"][0]["message"]["content"] or text).strip()
    except Exception as exc:  # noqa: BLE001
        print(f"口語順稿失敗，改用原始辨識結果：{exc}")
    return text


def paste_text(text: str, auto_paste: bool) -> None:
    pyperclip.copy(text)
    print("已複製到剪貼簿。")
    if not auto_paste:
        return
    time.sleep(0.08)
    controller = keyboard.Controller()
    with controller.pressed(keyboard.Key.ctrl):
        controller.press("v")
        controller.release("v")
    print("已自動貼上到目前視窗。")


def parse_hotkey(name: str):
    value = (name or "f8").strip().lower()
    if value.startswith("f") and value[1:].isdigit():
        return getattr(keyboard.Key, value)
    if len(value) == 1:
        return keyboard.KeyCode.from_char(value)
    special = getattr(keyboard.Key, value, None)
    if special is None:
        raise RuntimeError(f"無法辨識快捷鍵：{name}")
    return special


class App:
    def __init__(self, config: dict) -> None:
        self.config = config
        self.recorder = Recorder(int(config.get("sample_rate") or 16000))
        self.mode = (config.get("mode") or "toggle").lower()
        self.hotkey = parse_hotkey(config.get("hotkey") or "f8")
        self.busy = False
        self.hold_active = False
        self.max_timer: threading.Timer | None = None
        self.lock = threading.Lock()

    def start_recording(self) -> None:
        with self.lock:
            if self.busy or self.recorder.recording:
                return
            print("開始錄音...")
            self.recorder.start()
            max_seconds = int(self.config.get("max_record_seconds") or 90)
            self.max_timer = threading.Timer(max_seconds, self._auto_stop)
            self.max_timer.daemon = True
            self.max_timer.start()

    def _auto_stop(self) -> None:
        if self.recorder.recording:
            print("已達最長錄音時間，自動結束。")
            self.stop_and_transcribe()

    def stop_and_transcribe(self) -> None:
        with self.lock:
            if not self.recorder.recording or self.busy:
                return
            self.busy = True
            if self.max_timer:
                self.max_timer.cancel()
                self.max_timer = None
            print("結束錄音，開始辨識...")
            wav_data = self.recorder.stop()

        try:
            if len(wav_data) < 1000:
                raise RuntimeError("錄音時間太短，請再說一次。")
            engine = (self.config.get("engine") or "groq").lower()
            if engine == "groq":
                raw = transcribe_groq(wav_data, self.config)
            elif engine == "openai":
                raw = transcribe_openai(wav_data, self.config)
            elif engine == "local":
                raw = transcribe_local(wav_data, self.config)
            else:
                raise RuntimeError("engine 只能是 groq、openai 或 local。")
            text = to_taiwan_traditional(raw)
            if not text:
                raise RuntimeError("沒有辨識到清楚的語音內容，請再試一次。")
            text = to_taiwan_traditional(polish_text(text, self.config))
            print(f"辨識結果：{text}")
            paste_text(text, bool(self.config.get("auto_paste", True)))
        except Exception as exc:  # noqa: BLE001
            print(f"錯誤：{exc}")
        finally:
            self.busy = False
            print("準備就緒。")

    def on_press(self, key) -> None:  # noqa: ANN001
        if key != self.hotkey:
            return
        if self.mode == "hold":
            if not self.hold_active:
                self.hold_active = True
                self.start_recording()
            return
        if self.recorder.recording:
            threading.Thread(target=self.stop_and_transcribe, daemon=True).start()
        else:
            self.start_recording()

    def on_release(self, key) -> None:  # noqa: ANN001
        if key != self.hotkey:
            return
        if self.mode == "hold" and self.hold_active:
            self.hold_active = False
            threading.Thread(target=self.stop_and_transcribe, daemon=True).start()

    def run(self) -> None:
        engine = (self.config.get("engine") or "groq").lower()
        hotkey_name = (self.config.get("hotkey") or "f8").upper()
        print("========================================")
        print(" LINE 語音輸入 Windows 快捷鍵工具")
        print("========================================")
        print(f"引擎：{engine}")
        print(f"模式：{self.mode}")
        print(f"快捷鍵：{hotkey_name}")
        if self.mode == "hold":
            print(f"按住 {hotkey_name} 開始錄音，放開後會辨識並貼上。")
        else:
            print(f"按一下 {hotkey_name} 開始錄音，再按一下結束。")
        print("請先點進 LINE 或其他要輸入文字的視窗。")
        print("結束工具請在這個視窗按 Ctrl+C。")
        print("準備就緒。")
        with keyboard.Listener(on_press=self.on_press, on_release=self.on_release) as listener:
            listener.join()


def main() -> int:
    if sys.platform != "win32":
        print("這個工具是給 Windows 使用的。")
    try:
        config = load_config()
        App(config).run()
    except KeyboardInterrupt:
        print("\n已結束。")
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"啟動失敗：{exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
