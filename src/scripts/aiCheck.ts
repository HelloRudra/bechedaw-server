import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("GEMINI_API_KEY is missing in .env");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: key, apiVersion: "v1beta" });
for (const model of [process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-flash-latest"]) {
  if (!model) continue;
  try {
    const r = await ai.models.generateContent({ model, contents: "Reply with the single word: ready" });
    console.log(`OK   ${model}: ${r.text?.trim()}`);
  } catch (e) {
    console.log(`FAIL ${model}: ${(e as Error).message.slice(0, 160)}`);
  }
}
process.exit(0);
