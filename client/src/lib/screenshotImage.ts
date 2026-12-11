/** Longest edge of a screenshot sent to lead extraction. Keeps iPhone PNGs small enough to upload. */
export const SCREENSHOT_MAX_EDGE = 1600;
export const SCREENSHOT_JPEG_QUALITY = 0.82;

export const HEIC_SCREENSHOT_MESSAGE =
  "This photo is in HEIC format, which screenshot reading can't open. Save it as a JPEG, or upload a screenshot (those are PNG).";

export function isHeicFile(file: { type?: string; name?: string }): boolean {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  return type.includes("heic") || type.includes("heif") || name.endsWith(".heic") || name.endsWith(".heif");
}

export function fitWithin(
  width: number,
  height: number,
  maxEdge = SCREENSHOT_MAX_EDGE,
): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Toast text. A specific server message is shown as-is; a dropped connection is not left blank. */
export function screenshotErrorDescription(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  if (!message || /failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  if (/<\s*!doctype|<\s*html/i.test(message) || (/^\d{3}:/.test(message) && message.length > 180)) {
    return "Reading the screenshot timed out or the server returned an error page. Try again, or paste the message text.";
  }
  return message;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the compressed screenshot."));
    };
    reader.onerror = () => reject(new Error("Could not read the compressed screenshot."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Draw the photo to a JPEG no larger than 1600px on the long edge.
 * iOS can decode HEIC into a bitmap; other browsers get a clear error instead of a failed upload.
 */
export async function prepareScreenshotForUpload(file: File): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  const heic = isHeicFile(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      heic
        ? HEIC_SCREENSHOT_MESSAGE
        : "That file isn't a readable image. Use a PNG or JPEG screenshot.",
    );
  }

  try {
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the screenshot on this device.");
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", SCREENSHOT_JPEG_QUALITY);
    });
    if (!blob) {
      throw new Error(heic ? HEIC_SCREENSHOT_MESSAGE : "Could not compress the screenshot. Try a PNG or JPEG.");
    }
    const dataUrl = await blobToDataUrl(blob);
    const base64 = dataUrl.split(",")[1];
    if (!base64) throw new Error("Could not read the compressed screenshot.");
    return { base64, mimeType: "image/jpeg" };
  } finally {
    bitmap.close();
  }
}
