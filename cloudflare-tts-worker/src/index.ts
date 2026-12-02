import {
  generateSecMsGec,
  TRUSTED_CLIENT_TOKEN,
  CHROMIUM_MAJOR_VERSION,
  SEC_MS_GEC_VERSION,
} from "./sec-ms-gec";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

interface CloudflareWebSocket extends WebSocket {
  accept(): void;
}

interface SpeechRequestBody {
  input?: string;
  voice?: string;
  speed?: number;
  model?: string;
  response_format?: string;
}

function cleanInputText(input: string): string {
  // 1. Strip non-printable control characters except \t, \n, \r
  let text = input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "");
  // 2. Strip zero-width characters, invisible formatting, BOM
  text = text.replace(/[\u200B-\u200F\u2028-\u202F\uFEFF\u2060-\u206F\uFFF0-\uFFFF]/g, "");
  // 3. Strip emojis and pictographs
  text = text.replace(/\p{Extended_Pictographic}|\p{Emoji_Presentation}/gu, "");
  // 4. Collapse whitespace
  text = text.trim().replace(/\s+/g, " ");
  return text;
}

function hasAlphanumeric(text: string): boolean {
  // Check for letters, numbers in any language script (Vietnamese, Chinese, etc.)
  return /[\p{L}\p{N}]/u.test(text);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatVoiceName(voice: string): string {
  const match = voice.match(/^([a-z]{2,})-([A-Z]{2,})-(.+Neural)$/);
  if (match) {
    let lang = match[1];
    let region = match[2];
    let name = match[3];
    if (name.includes("-")) {
      region = `${region}-${name.slice(0, name.indexOf("-"))}`;
      name = name.slice(name.indexOf("-") + 1);
    }
    return `Microsoft Server Speech Text to Speech Voice (${lang}-${region}, ${name})`;
  }
  return voice;
}

function dateToString(): string {
  const d = new Date();
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${days[d.getUTCDay()]} ${months[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

function generateRandomHex(byteCount = 16): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function synthesizeSpeech(
  text: string,
  voice: string,
  rate: string
): Promise<Uint8Array> {
  const secMsGec = generateSecMsGec(TRUSTED_CLIENT_TOKEN);
  const connectionId = crypto.randomUUID().replace(/-/g, "");
  const muid = generateRandomHex(16);

  const wssUrl =
    `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
    `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&ConnectionId=${connectionId}` +
    `&Sec-MS-GEC=${secMsGec}` +
    `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

  const upgradeHeaders: Record<string, string> = {
    "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR_VERSION}.0.0.0`,
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br, zstd",
    Pragma: "no-cache",
    "Cache-Control": "no-cache",
    Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
    "Sec-WebSocket-Version": "13",
    Cookie: `muid=${muid};`,
    Upgrade: "websocket",
  };

  const response = await fetch(wssUrl, {
    headers: upgradeHeaders,
  });

  const ws = (response as Response & { webSocket?: CloudflareWebSocket }).webSocket;
  if (response.status !== 101 || !ws) {
    throw new Error(`Upstream WebSocket handshake failed (HTTP ${response.status})`);
  }

  ws.accept();

  // Send speech.config
  const timestamp = dateToString();
  const configMsg =
    `X-Timestamp:${timestamp}\r\n` +
    `Content-Type:application/json; charset=utf-8\r\n` +
    `Path:speech.config\r\n\r\n` +
    `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;
  ws.send(configMsg);

  // Send ssml
  const requestId = crypto.randomUUID().replace(/-/g, "");
  const fullVoiceName = formatVoiceName(voice);
  const ssml =
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
    `<voice name='${fullVoiceName}'>` +
    `<prosody pitch='+0Hz' rate='${rate}' volume='+0%'>` +
    `${escapeXml(text)}` +
    `</prosody>` +
    `</voice>` +
    `</speak>`;

  const ssmlMsg =
    `X-RequestId:${requestId}\r\n` +
    `Content-Type:application/ssml+xml\r\n` +
    `X-Timestamp:${timestamp}Z\r\n` +
    `Path:ssml\r\n\r\n` +
    `${ssml}`;
  ws.send(ssmlMsg);

  return new Promise<Uint8Array>((resolve, reject) => {
    const audioChunks: Uint8Array[] = [];
    let audioReceived = false;
    let settled = false;

    const cleanup = () => {
      ws.removeEventListener("message", onMessage);
      ws.removeEventListener("close", onClose);
      ws.removeEventListener("error", onError);
    };

    const doneError = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const doneSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (!audioReceived || audioChunks.length === 0) {
        reject(new Error("No audio was received from Edge TTS service."));
        return;
      }
      // Concatenate audio chunks
      const totalLen = audioChunks.reduce((acc, chunk) => acc + chunk.length, 0);
      const combined = new Uint8Array(totalLen);
      let offset = 0;
      for (const chunk of audioChunks) {
        combined.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(combined);
    };

    const onMessage = (event: MessageEvent) => {
      if (settled) return;
      const data = event.data;

      if (typeof data === "string") {
        if (data.includes("Path:turn.end")) {
          doneSuccess();
        }
        return;
      }

      let u8: Uint8Array | null = null;
      if (data instanceof ArrayBuffer) {
        u8 = new Uint8Array(data);
      } else if (ArrayBuffer.isView(data)) {
        u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      }
      if (u8 && u8.length >= 2) {
        const headerLen = (u8[0] << 8) | u8[1];
        if (u8.length >= 2 + headerLen) {
          const audioData = u8.subarray(2 + headerLen);
          if (audioData.length > 0) {
            audioReceived = true;
            audioChunks.push(audioData);
          }
        }
      }
    };

    const onClose = () => {
      if (!settled) {
        if (audioReceived) {
          doneSuccess();
        } else {
          doneError(new Error("WebSocket closed prematurely without audio."));
        }
      }
    };

    const onError = (evt: Event) => {
      doneError(new Error(`WebSocket encountered an error: ${evt.type}`));
    };

    ws.addEventListener("message", onMessage);
    ws.addEventListener("close", onClose);
    ws.addEventListener("error", onError);

    // Timeout safety after 15 seconds
    setTimeout(() => {
      if (!settled) {
        doneError(new Error("Edge TTS request timed out after 15 seconds."));
      }
    }, 15000);
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    // GET /health
    if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
      return new Response(
        JSON.stringify({ status: "ok", service: "cloudflare-tts-worker" }),
        {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json",
          },
        }
      );
    }

    // POST /v1/audio/speech
    if (request.method === "POST" && (url.pathname === "/v1/audio/speech" || url.pathname === "/audio/speech")) {
      let body: SpeechRequestBody;
      try {
        body = (await request.json()) as SpeechRequestBody;
      } catch {
        return new Response(
          JSON.stringify({ detail: "Invalid JSON body" }),
          {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }

      const rawInput = typeof body.input === "string" ? body.input : "";
      const cleanText = cleanInputText(rawInput);

      if (!hasAlphanumeric(cleanText)) {
        return new Response(null, {
          status: 204,
          headers: CORS_HEADERS,
        });
      }

      const voice = typeof body.voice === "string" && body.voice.trim()
        ? body.voice.trim()
        : "vi-VN-HoaiMyNeural";

      const speed = typeof body.speed === "number" && Number.isFinite(body.speed)
        ? Math.min(2.0, Math.max(0.5, body.speed))
        : 1.0;
      const pct = Math.round((speed - 1.0) * 100);
      const rate = `${pct >= 0 ? "+" : ""}${pct}%`;

      const MAX_WORKER_RETRIES = 3;
      let lastError: unknown = null;

      for (let attempt = 1; attempt <= MAX_WORKER_RETRIES; attempt++) {
        try {
          const audioBytes = await synthesizeSpeech(cleanText, voice, rate);
          return new Response(audioBytes.buffer as ArrayBuffer, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "audio/mpeg",
              "Content-Length": audioBytes.length.toString(),
            },
          });
        } catch (err: unknown) {
          lastError = err;
          if (attempt < MAX_WORKER_RETRIES) {
            await new Promise((resolve) => setTimeout(resolve, attempt * 400));
          }
        }
      }

      const detail = lastError instanceof Error ? lastError.message : String(lastError);
      return new Response(
        JSON.stringify({ detail }),
        {
          status: 502,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json",
          },
        }
      );
    }

    // 404 Not Found
    return new Response(
      JSON.stringify({ detail: "Not Found" }),
      {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  },
};
