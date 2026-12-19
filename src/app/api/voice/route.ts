// POST multipart {file} → { text, language }: a spoken question in any Indian language, in English.
// POST json {text, lang} → { audio }: the answer read aloud (base64 WAV).
import { hearInEnglish, speak } from "@/lib/kaaran/sarvam";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!process.env.SARVAM_API_KEY) return Response.json({ error: "Voice needs the Sarvam key on the server." }, { status: 503 });
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof Blob) || file.size > 4 * 1024 * 1024) return Response.json({ error: "Send one short audio clip." }, { status: 400 });
      return Response.json(await hearInEnglish(file), { headers: { "cache-control": "no-store" } });
    }
    const { text, lang } = (await req.json()) as { text?: string; lang?: string };
    if (!text) return Response.json({ error: "Nothing to read." }, { status: 400 });
    return Response.json({ audio: await speak(text, lang || "en-IN") }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: "Voice service didn't answer. Try again or type the question." }, { status: 502 });
  }
}
