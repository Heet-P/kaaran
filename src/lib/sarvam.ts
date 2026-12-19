// Sarvam AI: Indian-language speech and translation. Server-only (uses SARVAM_API_KEY).
const BASE = "https://api.sarvam.ai";

export const LANGS = [
  { code: "en-IN", label: "English", short: "EN" },
  { code: "hi-IN", label: "हिन्दी", short: "HI" },
  { code: "gu-IN", label: "ગુજરાતી", short: "GU" },
  { code: "ta-IN", label: "தமிழ்", short: "TA" },
  { code: "mr-IN", label: "मराठी", short: "MR" },
] as const;

async function post<T>(path: string, body: unknown, ms = 20000): Promise<T> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("no Sarvam key");
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const res = await fetch(BASE + path, { method: "POST", signal: ac.signal, headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Sarvam ${path} ${res.status}`);
    return data as T;
  } finally {
    clearTimeout(t);
  }
}

export async function translate(text: string, to: string, from = "en-IN") {
  if (!text.trim() || to === from) return text;
  const r = await post<{ translated_text?: string }>("/translate", { input: text.slice(0, 1900), source_language_code: from, target_language_code: to, model: "sarvam-translate:v1" });
  return r.translated_text ?? text;
}

export async function speak(text: string, lang: string) {
  const r = await post<{ audios?: string[] }>("/text-to-speech", { text: text.slice(0, 1500), target_language_code: lang, model: "bulbul:v3" }, 30000);
  if (!r.audios?.[0]) throw new Error("no audio");
  return r.audios[0];
}

/** Speech in any supported Indian language → English text (and the detected language). */
export async function hearInEnglish(file: Blob) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("no Sarvam key");
  const form = new FormData();
  form.append("file", file, "question.webm");
  form.append("model", "saaras:v4");
  form.append("mode", "translate");
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 40000);
  try {
    const res = await fetch(BASE + "/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: form, signal: ac.signal });
    const data = (await res.json().catch(() => ({}))) as { transcript?: string; language_code?: string | null };
    if (!res.ok) throw new Error(`Sarvam stt ${res.status}`);
    return { text: (data.transcript ?? "").trim(), language: data.language_code ?? null };
  } finally {
    clearTimeout(t);
  }
}
