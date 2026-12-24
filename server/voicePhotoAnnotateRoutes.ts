// Authenticated Voice Annotate routes. Session staff only — same gate as
// other quoting / photo tools. No schema change.

import type { Express, Request, Response } from "express";
import multer from "multer";
import OpenAI from "openai";
import {
  sniffAudioFilename,
  validateVoiceAnnotateRequest,
  VoiceAnnotateError,
} from "@shared/voicePhotoAnnotations";
import {
  annotatePhotoFromInstruction,
  transcribeVoiceAnnotateAudio,
  voiceAnnotateFailure,
} from "./voicePhotoAnnotate";

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/aac",
  "audio/ogg",
  "audio/webm",
  "audio/webm;codecs=opus",
  "video/webm",
]);

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function requireSession(req: Request, res: Response): boolean {
  if (!req.session?.employeeId) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return false;
  }
  return true;
}

async function guardAi(req: Request, res: Response, feature: string): Promise<boolean> {
  const businessId = req.session.businessId;
  if (!businessId) return true;
  const usageMeter = await import("./services/usageMeter");
  const ok = await usageMeter.guard("ai", businessId, feature);
  if (!ok) {
    res.status(429).json({
      success: false,
      message: "Monthly AI limit reached — upgrade your plan or wait for the next billing cycle.",
    });
    return false;
  }
  return true;
}

async function recordAi(businessId: string | undefined, feature: string): Promise<void> {
  if (!businessId) return;
  const usageMeter = await import("./services/usageMeter");
  await usageMeter.recordUsage("ai", businessId, { feature });
}

function openaiClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new VoiceAnnotateError(503, "AI is not configured (the API key was rejected).");
  }
  return new OpenAI({ apiKey });
}

export function registerVoicePhotoAnnotateRoutes(app: Express): void {

  app.post("/api/photo-annotations/voice-transcribe", audioUpload.single("audio"), async (req: Request, res: Response) => {
    try {
      if (!requireSession(req, res)) return;
      if (!req.file?.buffer?.length) {
        return res.status(400).json({ success: false, message: "No audio recording uploaded" });
      }
      const mime = (req.file.mimetype || "").toLowerCase();
      if (mime && !ALLOWED_AUDIO_MIME_TYPES.has(mime) && !mime.startsWith("audio/")) {
        return res.status(400).json({ success: false, message: "That audio format is not supported." });
      }
      if (!(await guardAi(req, res, "voice_photo_annotate"))) return;

      const transcript = await transcribeVoiceAnnotateAudio(
        openaiClient(),
        req.file.buffer,
        mime || "audio/webm",
        sniffAudioFilename(mime, req.file.originalname),
      );
      await recordAi(req.session.businessId, "voice_photo_annotate");
      return res.json({ success: true, transcript });
    } catch (error) {
      const failure = voiceAnnotateFailure(error, "Could not transcribe that recording");
      console.error("Voice annotate transcription failed:", error);
      return res.status(failure.status).json({ success: false, message: failure.message });
    }
  });

  app.post("/api/photo-annotations/voice", async (req: Request, res: Response) => {
    try {
      if (!requireSession(req, res)) return;
      const request = validateVoiceAnnotateRequest(req.body);
      if (!(await guardAi(req, res, "voice_photo_annotate"))) return;

      const annotations = await annotatePhotoFromInstruction(openaiClient(), request);
      await recordAi(req.session.businessId, "voice_photo_annotate");
      return res.json({ success: true, annotations, instruction: request.instruction });
    } catch (error) {
      if (error instanceof VoiceAnnotateError) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      const failure = voiceAnnotateFailure(error, "Could not mark up that photo");
      console.error("Voice annotate vision failed:", error);
      return res.status(failure.status).json({ success: false, message: failure.message });
    }
  });
}
