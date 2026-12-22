(() => {
  "use strict";

  const STORAGE_SETTINGS = "lineVoice.settings.v1";
  const STORAGE_HISTORY = "lineVoice.history.v1";
  const MAX_HISTORY = 30;
  const MAX_RECORD_MS = 90 * 1000;
  const WHISPER_PROMPT =
    "以下為臺灣繁體中文口語內容，請加上自然標點符號，保留中英夾雜，一律使用臺灣繁體中文。";
  const POLISH_PROMPT =
    "請將以下臺灣口語逐字稿整理成適合 LINE 傳送的文字。請去掉嗯、啊、那個等贅字，補上自然標點，但不要改變原意、語氣或用詞。一律使用臺灣繁體中文。只輸出整理後的文字，不要加任何說明。";
  const GEMINI_TRANSCRIBE_PROMPT =
    "請將這段語音轉成文字。以下為臺灣繁體中文口語內容，請加上自然標點符號，保留中英夾雜，一律使用臺灣繁體中文。只輸出辨識結果，不要加任何說明或引號。";

  const TAIWAN_GLOSSARY = [
    ["剪下板", "剪貼簿"],
    ["剪切板", "剪貼簿"],
    ["剪貼板", "剪貼簿"],
    ["語音識別", "語音辨識"],
    ["語音識別系統", "語音辨識系統"],
    ["默認", "預設"],
    ["軟體", "軟體"],
    ["信息", "資訊"],
    ["視頻", "影片"],
    ["內存", "記憶體"],
    ["硬盤", "硬碟"],
    ["鼠標", "滑鼠"],
    ["打印", "列印"],
    ["服務器", "伺服器"],
    ["程序", "程式"],
    ["文件夾", "資料夾"],
    ["屏幕", "螢幕"],
    ["短信", "簡訊"],
    ["博客", "部落格"],
    ["U盤", "隨身碟"],
    ["激光", "雷射"],
    ["數碼", "數位"],
    ["質量", "品質"],
    ["網絡", "網路"],
    ["設置", "設定"],
    ["點擊", "點一下"]
  ];

  const ENGINE_LABELS = {
    groq: "Groq Whisper（建議）",
    openai: "OpenAI",
    gemini: "Google Gemini",
    webspeech: "瀏覽器即時辨識（免金鑰試用）"
  };

  const els = {
    tabs: [...document.querySelectorAll(".tab")],
    panels: {
      home: document.getElementById("panel-home"),
      iphone: document.getElementById("panel-iphone"),
      windows: document.getElementById("panel-windows"),
      settings: document.getElementById("panel-settings")
    },
    statusPill: document.getElementById("statusPill"),
    timer: document.getElementById("timer"),
    meter: document.getElementById("meter"),
    meterBars: [...document.querySelectorAll("#meter span")],
    micBtn: document.getElementById("micBtn"),
    micLabel: document.getElementById("micLabel"),
    engineChip: document.getElementById("engineChip"),
    errorBox: document.getElementById("errorBox"),
    transcript: document.getElementById("transcript"),
    autoCopyToggle: document.getElementById("autoCopyToggle"),
    copyBtn: document.getElementById("copyBtn"),
    clearBtn: document.getElementById("clearBtn"),
    historyList: document.getElementById("historyList"),
    engineSelect: document.getElementById("engineSelect"),
    groqKey: document.getElementById("groqKey"),
    groqModel: document.getElementById("groqModel"),
    openaiKey: document.getElementById("openaiKey"),
    openaiModel: document.getElementById("openaiModel"),
    geminiKey: document.getElementById("geminiKey"),
    polishToggle: document.getElementById("polishToggle"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    toast: document.getElementById("toast")
  };

  const state = {
    settings: loadSettings(),
    recording: false,
    busy: false,
    mediaStream: null,
    mediaRecorder: null,
    chunks: [],
    mimeType: "",
    startedAt: 0,
    timerId: 0,
    maxTimerId: 0,
    audioContext: null,
    analyser: null,
    meterRaf: 0,
    speech: null,
    liveFinal: ""
  };

  let converter = null;
  let toastTimer = 0;

  function defaultSettings() {
    return {
      engine: "groq",
      groqKey: "",
      groqModel: "whisper-large-v3-turbo",
      openaiKey: "",
      openaiModel: "gpt-4o-mini-transcribe",
      geminiKey: "",
      polish: false,
      autoCopy: true
    };
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      return { ...defaultSettings(), ...(raw ? JSON.parse(raw) : {}) };
    } catch {
      return defaultSettings();
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings));
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function saveHistory(list) {
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(list.slice(0, MAX_HISTORY)));
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("is-show"), 2200);
  }

  function showError(message) {
    els.errorBox.textContent = message;
    els.errorBox.classList.add("is-show");
  }

  function clearError() {
    els.errorBox.textContent = "";
    els.errorBox.classList.remove("is-show");
  }

  function setStatus(text, kind) {
    els.statusPill.textContent = text;
    els.statusPill.classList.toggle("is-recording", kind === "recording");
    els.statusPill.classList.toggle("is-busy", kind === "busy");
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function switchTab(name) {
    els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.tab === name));
    Object.entries(els.panels).forEach(([key, panel]) => {
      panel.classList.toggle("is-active", key === name);
    });
  }

  function applySettingsToForm() {
    const s = state.settings;
    els.engineSelect.value = s.engine;
    els.groqKey.value = s.groqKey || "";
    els.groqModel.value = s.groqModel;
    els.openaiKey.value = s.openaiKey || "";
    els.openaiModel.value = s.openaiModel;
    els.geminiKey.value = s.geminiKey || "";
    els.polishToggle.checked = !!s.polish;
    els.autoCopyToggle.checked = s.autoCopy !== false;
    els.engineChip.textContent = `目前引擎：${ENGINE_LABELS[s.engine] || s.engine}`;
  }

  function collectSettingsFromForm() {
    state.settings = {
      engine: els.engineSelect.value,
      groqKey: els.groqKey.value.trim(),
      groqModel: els.groqModel.value,
      openaiKey: els.openaiKey.value.trim(),
      openaiModel: els.openaiModel.value,
      geminiKey: els.geminiKey.value.trim(),
      polish: els.polishToggle.checked,
      autoCopy: els.autoCopyToggle.checked
    };
    saveSettings();
    applySettingsToForm();
  }

  function initConverter() {
    try {
      if (window.OpenCC && typeof window.OpenCC.Converter === "function") {
        converter = window.OpenCC.Converter({ from: "cn", to: "twp" });
      }
    } catch (err) {
      console.warn("OpenCC 初始化失敗", err);
      converter = null;
    }
  }

  function toTaiwanTraditional(text) {
    let out = String(text || "");
    if (converter) {
      try {
        out = converter(out);
      } catch (err) {
        console.warn("OpenCC 轉換失敗", err);
      }
    }
    for (const [from, to] of TAIWAN_GLOSSARY) {
      if (from !== to) out = out.split(from).join(to);
    }
    return out.trim();
  }

  async function copyText(text) {
    const value = String(text || "");
    if (!value) {
      showToast("目前沒有可複製的文字");
      return false;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        showToast("已複製到剪貼簿");
        return true;
      }
    } catch {
      // iOS Safari 有時會擋 Clipboard API，改走舊方法。
    }
    const helper = document.createElement("textarea");
    helper.value = value;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "0";
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    helper.setSelectionRange(0, value.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(helper);
    showToast(ok ? "已複製到剪貼簿" : "複製失敗，請長按文字手動複製");
    return ok;
  }

  function renderHistory() {
    const list = loadHistory();
    if (!list.length) {
      els.historyList.innerHTML = '<p class="empty">還沒有紀錄。完成一次辨識後會出現在這裡。</p>';
      return;
    }
    els.historyList.innerHTML = list
      .map((item, index) => {
        const time = new Date(item.createdAt).toLocaleString("zh-TW", { hour12: false });
        return `<article class="history-item">
          <div>
            <p class="history-text"></p>
            <p class="history-meta">${time}</p>
          </div>
          <div class="history-actions">
            <button class="mini-btn" type="button" data-copy="${index}">複製</button>
            <button class="mini-btn" type="button" data-delete="${index}">刪除</button>
          </div>
        </article>`;
      })
      .join("");
    [...els.historyList.querySelectorAll(".history-text")].forEach((node, index) => {
      node.textContent = list[index].text;
    });
  }

  function addHistory(text) {
    const value = String(text || "").trim();
    if (!value) return;
    const list = loadHistory().filter((item) => item.text !== value);
    list.unshift({ text: value, createdAt: Date.now() });
    saveHistory(list);
    renderHistory();
  }

  function pickMimeType() {
    const types = [
      "audio/mp4",
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/ogg"
    ];
    if (window.MediaRecorder && typeof MediaRecorder.isTypeSupported === "function") {
      for (const type of types) {
        if (MediaRecorder.isTypeSupported(type)) return type;
      }
    }
    return "";
  }

  function extensionForMime(mime) {
    const value = String(mime || "").toLowerCase();
    if (value.includes("mp4") || value.includes("m4a") || value.includes("aac")) return "m4a";
    if (value.includes("ogg")) return "ogg";
    if (value.includes("wav")) return "wav";
    if (value.includes("mpeg") || value.includes("mp3")) return "mp3";
    return "webm";
  }

  function stopTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        /* ignore */
      }
    });
  }

  function stopMeter() {
    if (state.meterRaf) cancelAnimationFrame(state.meterRaf);
    state.meterRaf = 0;
    els.meter.classList.remove("is-live");
    els.meterBars.forEach((bar) => {
      bar.style.height = "8px";
    });
    if (state.audioContext) {
      state.audioContext.close().catch(() => {});
    }
    state.audioContext = null;
    state.analyser = null;
  }

  function startMeter(stream) {
    stopMeter();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    source.connect(analyser);
    state.audioContext = ctx;
    state.analyser = analyser;
    els.meter.classList.add("is-live");
    const timeData = new Uint8Array(analyser.fftSize);
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!state.analyser) return;
      if (state.audioContext && state.audioContext.state === "suspended") {
        state.audioContext.resume().catch(() => {});
      }
      state.analyser.getByteTimeDomainData(timeData);
      state.analyser.getByteFrequencyData(freqData);
      let sum = 0;
      for (let i = 0; i < timeData.length; i += 1) {
        const v = (timeData[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / timeData.length);
      let freqSum = 0;
      for (let i = 0; i < freqData.length; i += 1) freqSum += freqData[i];
      const freqLevel = freqSum / (freqData.length * 255);
      const level = Math.min(1, Math.max(rms * 5.5, freqLevel * 1.8));
      els.meterBars.forEach((bar, index) => {
        const threshold = (index + 1) / els.meterBars.length;
        const active = level >= threshold * 0.55;
        const wobble = 0.65 + ((index * 17) % 7) / 10;
        const height = Math.max(8, Math.round(8 + level * 34 * wobble));
        bar.style.height = `${active ? height : 8}px`;
        bar.style.background = active ? "#e07a5f" : "#efb3a4";
      });
      state.meterRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  function startTimer() {
    state.startedAt = Date.now();
    els.timer.textContent = "00:00";
    clearInterval(state.timerId);
    state.timerId = setInterval(() => {
      els.timer.textContent = formatTime(Date.now() - state.startedAt);
    }, 200);
    clearTimeout(state.maxTimerId);
    state.maxTimerId = setTimeout(() => {
      if (state.recording) {
        showToast("已達最長錄音時間，自動結束");
        stopRecording();
      }
    }, MAX_RECORD_MS);
  }

  function stopTimer() {
    clearInterval(state.timerId);
    clearTimeout(state.maxTimerId);
    state.timerId = 0;
    state.maxTimerId = 0;
  }

  function setRecordingUi(isRecording) {
    state.recording = isRecording;
    els.micBtn.classList.toggle("is-recording", isRecording);
    els.micLabel.textContent = isRecording ? "點一下結束" : "點一下開始";
    els.micBtn.setAttribute("aria-label", isRecording ? "結束錄音" : "開始錄音");
    setStatus(isRecording ? "錄音中" : "準備錄音", isRecording ? "recording" : "");
  }

  function setBusy(isBusy, text) {
    state.busy = isBusy;
    els.micBtn.disabled = isBusy;
    if (isBusy) setStatus(text || "辨識中", "busy");
    else if (!state.recording) setStatus("準備錄音", "");
  }

  function missingKeyMessage(engine) {
    if (engine === "groq") return "尚未填寫 Groq API 金鑰。請到「設定」分頁貼上金鑰後再試。也可先改用「瀏覽器即時辨識」試用。";
    if (engine === "openai") return "尚未填寫 OpenAI API 金鑰。請到「設定」分頁貼上金鑰後再試。";
    if (engine === "gemini") return "尚未填寫 Google Gemini API 金鑰。請到「設定」分頁貼上金鑰後再試。";
    return "尚未完成設定，請到「設定」分頁確認。";
  }

  function mapHttpError(engine, status, payloadText) {
    const snippet = String(payloadText || "").slice(0, 180);
    if (status === 401 || status === 403) {
      return `${ENGINE_LABELS[engine] || engine} 的 API 金鑰無效或沒有權限，請到「設定」重新確認。`;
    }
    if (status === 429) {
      return "目前請求次數過多或額度不足，請稍後再試。";
    }
    if (status === 413) {
      return "錄音檔太大，請縮短說話時間後再試一次。";
    }
    if (status >= 500) {
      return "語音辨識服務暫時無法使用，請稍後再試。";
    }
    return `辨識失敗（${status}）。${snippet ? "服務回覆：" + snippet : "請稍後再試。"}`;
  }

  async function readErrorPayload(response) {
    try {
      const text = await response.text();
      try {
        const json = JSON.parse(text);
        return json.error?.message || json.message || text;
      } catch {
        return text;
      }
    } catch {
      return "";
    }
  }

  async function transcribeGroq(blob, filename) {
    const key = state.settings.groqKey;
    if (!key) throw new Error(missingKeyMessage("groq"));
    const form = new FormData();
    form.append("file", blob, filename);
    form.append("model", state.settings.groqModel || "whisper-large-v3-turbo");
    form.append("language", "zh");
    form.append("prompt", WHISPER_PROMPT);
    form.append("response_format", "json");
    form.append("temperature", "0");
    let response;
    try {
      response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form
      });
    } catch {
      throw new Error("無法連線到 Groq。請確認網路後再試一次。");
    }
    if (!response.ok) {
      throw new Error(mapHttpError("groq", response.status, await readErrorPayload(response)));
    }
    const data = await response.json();
    return data.text || "";
  }

  async function transcribeOpenAI(blob, filename) {
    const key = state.settings.openaiKey;
    if (!key) throw new Error(missingKeyMessage("openai"));
    const form = new FormData();
    form.append("file", blob, filename);
    form.append("model", state.settings.openaiModel || "gpt-4o-mini-transcribe");
    form.append("language", "zh");
    form.append("prompt", WHISPER_PROMPT);
    let response;
    try {
      response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form
      });
    } catch {
      throw new Error("無法連線到 OpenAI。請確認 API 金鑰與網路後再試一次。");
    }
    if (!response.ok) {
      throw new Error(mapHttpError("openai", response.status, await readErrorPayload(response)));
    }
    const data = await response.json();
    return data.text || "";
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || "");
        const comma = result.indexOf(",");
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error("讀取錄音失敗，請再試一次。"));
      reader.readAsDataURL(blob);
    });
  }

  async function transcribeGemini(blob) {
    const key = state.settings.geminiKey;
    if (!key) throw new Error(missingKeyMessage("gemini"));
    const base64 = await blobToBase64(blob);
    const mimeType = blob.type || "audio/mp4";
    let response;
    try {
      response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: GEMINI_TRANSCRIBE_PROMPT },
                  { inline_data: { mime_type: mimeType, data: base64 } }
                ]
              }
            ]
          })
        }
      );
    } catch {
      throw new Error("無法連線到 Google Gemini。請確認網路後再試一次。");
    }
    if (!response.ok) {
      throw new Error(mapHttpError("gemini", response.status, await readErrorPayload(response)));
    }
    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((part) => part.text || "").join("").trim();
  }

  async function polishText(text) {
    const engine = state.settings.engine;
    if (!state.settings.polish || engine === "webspeech") return text;
    const input = String(text || "").trim();
    if (!input) return input;

    if (engine === "groq") {
      if (!state.settings.groqKey) return input;
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.settings.groqKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.2,
          messages: [
            { role: "system", content: POLISH_PROMPT },
            { role: "user", content: input }
          ]
        })
      });
      if (!response.ok) return input;
      const data = await response.json();
      return data?.choices?.[0]?.message?.content?.trim() || input;
    }

    if (engine === "openai") {
      if (!state.settings.openaiKey) return input;
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.settings.openaiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.2,
          messages: [
            { role: "system", content: POLISH_PROMPT },
            { role: "user", content: input }
          ]
        })
      });
      if (!response.ok) return input;
      const data = await response.json();
      return data?.choices?.[0]?.message?.content?.trim() || input;
    }

    if (engine === "gemini") {
      if (!state.settings.geminiKey) return input;
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": state.settings.geminiKey
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${POLISH_PROMPT}\n\n${input}` }] }]
          })
        }
      );
      if (!response.ok) return input;
      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      return parts.map((part) => part.text || "").join("").trim() || input;
    }

    return input;
  }

  async function finalizeTranscript(rawText) {
    let text = toTaiwanTraditional(rawText);
    if (!text) {
      throw new Error("沒有辨識到清楚的語音內容，請靠近麥克風後再試一次。");
    }
    if (state.settings.polish) {
      setBusy(true, "順稿中");
      try {
        text = toTaiwanTraditional(await polishText(text));
      } catch {
        // 順稿失敗時仍保留原始辨識結果。
      }
    }
    els.transcript.value = text;
    addHistory(text);
    if (state.settings.autoCopy !== false) {
      await copyText(text);
    } else {
      showToast("辨識完成");
    }
  }

  async function transcribeBlob(blob, mimeType) {
    const engine = state.settings.engine;
    if (engine !== "webspeech") {
      if (engine === "groq" && !state.settings.groqKey) throw new Error(missingKeyMessage("groq"));
      if (engine === "openai" && !state.settings.openaiKey) throw new Error(missingKeyMessage("openai"));
      if (engine === "gemini" && !state.settings.geminiKey) throw new Error(missingKeyMessage("gemini"));
    }
    const filename = `recording.${extensionForMime(mimeType || blob.type)}`;
    let raw = "";
    if (engine === "groq") raw = await transcribeGroq(blob, filename);
    else if (engine === "openai") raw = await transcribeOpenAI(blob, filename);
    else if (engine === "gemini") raw = await transcribeGemini(blob);
    else throw new Error("目前引擎不需要上傳錄音。");
    await finalizeTranscript(raw);
  }

  function getSpeechRecognition() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  async function startWebSpeech() {
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      throw new Error("這個瀏覽器不支援即時語音辨識。請改用 Safari / Chrome，或到設定改用 Groq 金鑰模式。");
    }
    const recognition = new Ctor();
    recognition.lang = "zh-TW";
    recognition.interimResults = true;
    recognition.continuous = true;
    state.liveFinal = "";
    state.speech = recognition;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) state.liveFinal += piece;
        else interim += piece;
      }
      els.transcript.value = toTaiwanTraditional(`${state.liveFinal}${interim}`);
    };
    recognition.onerror = (event) => {
      const code = event.error || "";
      if (code === "not-allowed") {
        showError("麥克風權限被拒絕。請允許使用麥克風後再試。");
      } else if (code !== "aborted" && code !== "no-speech") {
        showError("即時辨識發生問題，請再試一次。");
      }
    };
    recognition.onend = async () => {
      if (!state.recording) return;
      // 某些瀏覽器會自行結束，若仍在錄音狀態就再啟動。
      try {
        recognition.start();
      } catch {
        /* ignore */
      }
    };

    try {
      recognition.start();
    } catch {
      throw new Error("無法啟動瀏覽器即時辨識，請再試一次。");
    }

    // 仍開啟麥克風以顯示音量條。
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.mediaStream = stream;
      startMeter(stream);
    } catch {
      // 即時辨識本身可能已取得麥克風，音量條失敗不阻斷。
    }
  }

  async function startMediaRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("這個瀏覽器無法使用麥克風。請改用 Safari 或 Chrome 開啟。");
    }
    if (!window.MediaRecorder) {
      throw new Error("這個瀏覽器不支援錄音。請更新 iOS / Safari，或改用電腦版 Chrome。");
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1
        }
      });
    } catch (err) {
      const name = err && err.name;
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        throw new Error("麥克風權限被拒絕。請到 Safari 設定允許此網站使用麥克風。");
      }
      if (name === "NotFoundError") {
        throw new Error("找不到麥克風，請確認裝置已連接麥克風。");
      }
      throw new Error("無法開啟麥克風，請確認權限與裝置後再試。");
    }

    const mimeType = pickMimeType();
    let recorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    state.mediaStream = stream;
    state.mediaRecorder = recorder;
    state.chunks = [];
    state.mimeType = recorder.mimeType || mimeType || "";

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) state.chunks.push(event.data);
    };
    recorder.start();
    startMeter(stream);
  }

  async function startRecording() {
    clearError();
    if (state.busy) return;
    const engine = state.settings.engine;
    if (engine === "groq" && !state.settings.groqKey) {
      showError(missingKeyMessage("groq"));
      showToast("請先到設定填寫 Groq 金鑰");
      return;
    }
    if (engine === "openai" && !state.settings.openaiKey) {
      showError(missingKeyMessage("openai"));
      showToast("請先到設定填寫 OpenAI 金鑰");
      return;
    }
    if (engine === "gemini" && !state.settings.geminiKey) {
      showError(missingKeyMessage("gemini"));
      showToast("請先到設定填寫 Gemini 金鑰");
      return;
    }

    try {
      if (engine === "webspeech") await startWebSpeech();
      else await startMediaRecording();
      setRecordingUi(true);
      startTimer();
    } catch (err) {
      cleanupRecording();
      showError(err.message || "無法開始錄音。");
    }
  }

  function cleanupRecording() {
    stopTimer();
    stopMeter();
    if (state.speech) {
      try {
        state.speech.onend = null;
        state.speech.stop();
      } catch {
        /* ignore */
      }
    }
    state.speech = null;
    if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
      try {
        state.mediaRecorder.stop();
      } catch {
        /* ignore */
      }
    }
    state.mediaRecorder = null;
    stopTracks(state.mediaStream);
    state.mediaStream = null;
    setRecordingUi(false);
  }

  async function stopWebSpeech() {
    const finalText = state.liveFinal || els.transcript.value;
    cleanupRecording();
    setBusy(true, "整理文字中");
    try {
      await finalizeTranscript(finalText);
    } catch (err) {
      showError(err.message || "辨識失敗，請再試一次。");
    } finally {
      setBusy(false);
    }
  }

  function stopMediaRecording() {
    return new Promise((resolve) => {
      const recorder = state.mediaRecorder;
      if (!recorder) {
        cleanupRecording();
        resolve(null);
        return;
      }
      recorder.onstop = () => {
        const mimeType = state.mimeType || recorder.mimeType || "audio/webm";
        const blob = new Blob(state.chunks, { type: mimeType });
        stopMeter();
        stopTracks(state.mediaStream);
        state.mediaStream = null;
        state.mediaRecorder = null;
        stopTimer();
        setRecordingUi(false);
        resolve({ blob, mimeType });
      };
      try {
        if (recorder.state !== "inactive") recorder.stop();
        else recorder.onstop();
      } catch {
        cleanupRecording();
        resolve(null);
      }
    });
  }

  async function stopRecording() {
    if (!state.recording || state.busy) return;
    if (state.settings.engine === "webspeech") {
      await stopWebSpeech();
      return;
    }
    const result = await stopMediaRecording();
    if (!result || !result.blob || result.blob.size < 64) {
      showError("錄音時間太短，請再說一次。");
      return;
    }
    setBusy(true, "辨識中");
    try {
      await transcribeBlob(result.blob, result.mimeType);
    } catch (err) {
      showError(err.message || "辨識失敗，請再試一次。");
    } finally {
      setBusy(false);
    }
  }

  function bindEvents() {
    els.tabs.forEach((tab) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    });

    els.micBtn.addEventListener("click", () => {
      if (state.recording) stopRecording();
      else startRecording();
    });

    els.copyBtn.addEventListener("click", () => copyText(els.transcript.value));
    els.clearBtn.addEventListener("click", () => {
      els.transcript.value = "";
      clearError();
      showToast("已清空");
    });

    els.autoCopyToggle.addEventListener("change", () => {
      state.settings.autoCopy = els.autoCopyToggle.checked;
      saveSettings();
    });

    els.saveSettingsBtn.addEventListener("click", () => {
      collectSettingsFromForm();
      showToast("設定已儲存，金鑰只留在這台裝置");
    });

    els.historyList.addEventListener("click", (event) => {
      const copyIndex = event.target.getAttribute("data-copy");
      const deleteIndex = event.target.getAttribute("data-delete");
      const list = loadHistory();
      if (copyIndex !== null) {
        const item = list[Number(copyIndex)];
        if (item) {
          els.transcript.value = item.text;
          copyText(item.text);
        }
      }
      if (deleteIndex !== null) {
        list.splice(Number(deleteIndex), 1);
        saveHistory(list);
        renderHistory();
        showToast("已刪除這筆紀錄");
      }
    });

    window.addEventListener("pagehide", () => {
      if (state.recording) cleanupRecording();
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  initConverter();
  applySettingsToForm();
  renderHistory();
  bindEvents();
  registerServiceWorker();

  window.LineVoiceApp = {
    toTaiwanTraditional,
    missingKeyMessage,
    pickMimeType,
    extensionForMime,
    getSettings: () => ({ ...state.settings })
  };
})();
