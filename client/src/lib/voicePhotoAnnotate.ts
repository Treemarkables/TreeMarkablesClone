import { fitWithin } from "@/lib/screenshotImage";
import type { AnnotationShape } from "@/components/PhotoAnnotator";

export const VOICE_ANNOTATE_MAX_EDGE = 1280;
export const VOICE_ANNOTATE_JPEG_QUALITY = 0.82;

export interface VoiceAnnotateImagePayload {
  imageBase64: string;
  mimeType: string;
  imageWidth: number;
  imageHeight: number;
}

export function voiceAnnotateErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  if (!message || /failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  if (/<\s*!doctype|<\s*html/i.test(message) || (/^\d{3}:/.test(message) && message.length > 180)) {
    return "Voice markup timed out or the server returned an error page. Try again.";
  }
  return message;
}

export async function photoToVoiceAnnotatePayload(
  image: HTMLImageElement,
): Promise<VoiceAnnotateImagePayload> {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!(imageWidth > 0) || !(imageHeight > 0)) {
    throw new Error("The photo is still loading. Try again in a moment.");
  }
  const size = fitWithin(imageWidth, imageHeight, VOICE_ANNOTATE_MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the photo for markup.");
  ctx.drawImage(image, 0, 0, size.width, size.height);
  let imageBase64: string;
  try {
    imageBase64 = canvas.toDataURL("image/jpeg", VOICE_ANNOTATE_JPEG_QUALITY);
  } catch {
    throw new Error("Could not read the photo for markup.");
  }
  return {
    imageBase64,
    mimeType: "image/jpeg",
    imageWidth,
    imageHeight,
  };
}

async function readError(res: Response): Promise<string> {
  const json = (await res.json().catch(() => null)) as { message?: string } | null;
  if (json?.message) return json.message;
  const text = await res.text().catch(() => "");
  return text || `Request failed (${res.status})`;
}

export async function transcribeVoiceAnnotateAudio(blob: Blob, filename: string): Promise<string> {
  const formData = new FormData();
  formData.append("audio", blob, filename);
  const res = await fetch("/api/photo-annotations/voice-transcribe", {
    method: "POST",
    credentials: "include",
    body: formData,
  });
  if (!res.ok) throw new Error(await readError(res));
  const json = (await res.json()) as { transcript?: string };
  const transcript = json.transcript?.trim() ?? "";
  if (!transcript) throw new Error("Could not hear any words in that recording. Try again.");
  return transcript;
}

export async function requestVoicePhotoAnnotations(params: {
  instruction: string;
  image: VoiceAnnotateImagePayload;
}): Promise<AnnotationShape[]> {
  const res = await fetch("/api/photo-annotations/voice", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instruction: params.instruction,
      imageBase64: params.image.imageBase64,
      mimeType: params.image.mimeType,
      imageWidth: params.image.imageWidth,
      imageHeight: params.image.imageHeight,
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const json = (await res.json()) as { annotations?: AnnotationShape[] };
  if (!Array.isArray(json.annotations) || json.annotations.length === 0) {
    throw new Error("The photo markup came back empty. Tweak the instruction and try again.");
  }
  return json.annotations;
}

export function recorderFilename(mimeType: string): string {
  if (mimeType.includes("mp4") || mimeType.includes("m4a") || mimeType.includes("aac")) {
    return "voice-annotate.m4a";
  }
  if (mimeType.includes("wav")) return "voice-annotate.wav";
  return "voice-annotate.webm";
}

export function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
  if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
  return "";
}

export function prefersRecorderCapture(): boolean {
  if (typeof window === "undefined") return true;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return true;
  const speech =
    (window as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
    (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  return !speech;
}
