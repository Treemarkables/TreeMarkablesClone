// Vision + transcription helpers for Voice Annotate on a quoting photo.
// Uses the repo's existing OpenAI client, GPT default model, and Whisper.

import OpenAI, { toFile } from "openai";
import {
  createChatCompletion,
  aiFailure,
} from "./openaiModels";
import {
  visionOutputToAnnotationShapes,
  VoiceAnnotateError,
  type NativeAnnotationShape,
  type VoiceAnnotateRequest,
} from "@shared/voicePhotoAnnotations";

export const VOICE_ANNOTATE_PROMPT = `You mark up an arborist's quoting photo so a client can see the work.

The arborist said what should happen. Look at the photo and return JSON only:
{"annotations":[...]}

Each annotation is one of:
- {"kind":"arrow","label":"Remove dead limb","color":"red","x":0-1000,"y":0-1000,"x2":0-1000,"y2":0-1000}
- {"kind":"circle","label":"Protect fence","color":"yellow","x":0-1000,"y":0-1000,"r":0-1000}
- {"kind":"rect","label":"Clear driveway","color":"red","x":0-1000,"y":0-1000,"w":0-1000,"h":0-1000}
- {"kind":"cut","label":"Crown lift 2m","color":"red","points":[x1,y1,x2,y2,...]}
- {"kind":"label","label":"Keep oak","color":"white","x":0-1000,"y":0-1000}

Coordinates are 0-1000 across the photo: x=0 is the left edge, x=1000 is the right edge, y=0 is the top, y=1000 is the bottom.
The arrow tail (x,y) sits near the label; the head (x2,y2) points at the limb, tree, or hazard.
Use a cut line along a crown-lift or prune line. Circle a hazard, union, or the item to remove. Rect only when a box is clearer.

Labels must be short, client-facing, and specific: "Remove dead limb", "Crown lift 2m", "Protect fence". Max 32 characters. No jargon a homeowner would not understand. NZ English.

Only mark work the arborist asked for. If they mention a side ("left", "over the driveway"), match that side of the photo. 2 to 8 marks is typical. If the photo does not show the named tree or limb, still place the closest reasonable mark and keep the label honest.

Return JSON only.`;

const VISION_TIMEOUT_MS = 45_000;

export function voiceAnnotateFailure(error: unknown, fallback: string): { status: number; message: string } {
  if (error instanceof VoiceAnnotateError) {
    return { status: error.status, message: error.message };
  }
  return aiFailure(error, fallback);
}

export async function transcribeVoiceAnnotateAudio(
  client: OpenAI,
  buffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<string> {
  if (!buffer.length) {
    throw new VoiceAnnotateError(400, "The recording was empty. Try speaking again.");
  }
  const file = await toFile(buffer, filename, { type: mimeType || "audio/webm" });
  const transcription = await client.audio.transcriptions.create({
    file,
    model: "whisper-1",
    language: "en",
    prompt:
      "New Zealand arborist describing tree work on a quoting photo: prune, crown lift, deadwood, limb, canopy, stump, hedge, oak, fence, driveway.",
  });
  const text = (typeof transcription === "string" ? transcription : transcription.text ?? "").trim();
  if (!text) {
    throw new VoiceAnnotateError(422, "Could not hear any words in that recording. Try again.");
  }
  return text;
}

export async function annotatePhotoFromInstruction(
  client: OpenAI,
  request: VoiceAnnotateRequest,
): Promise<NativeAnnotationShape[]> {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new VoiceAnnotateError(503, "AI is not configured (the API key was rejected).");
  }

  let raw = "";
  try {
    const response = await createChatCompletion(client, {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `${VOICE_ANNOTATE_PROMPT}\n\nArborist instruction:\n${request.instruction}` },
            { type: "image_url", image_url: { url: request.imageBase64, detail: "high" } },
          ],
        },
      ],
      json: true,
      timeoutMs: VISION_TIMEOUT_MS,
    });
    raw = response.choices[0]?.message?.content ?? "";
  } catch (error) {
    const failure = voiceAnnotateFailure(error, "Could not mark up that photo");
    throw new VoiceAnnotateError(failure.status, failure.message);
  }

  const shapes = visionOutputToAnnotationShapes(raw, request.imageWidth, request.imageHeight);
  if (shapes.length === 0) {
    throw new VoiceAnnotateError(
      422,
      "The photo markup came back empty. Tweak the instruction and try again.",
    );
  }
  return shapes;
}
