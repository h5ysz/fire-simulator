// GCC LAB Fire Simulator — question image upload (admin browser)
// =====================================================================
// The server filesystem is read-only on Vercel, so an uploaded
// question image is downscaled/compressed HERE, in the admin's
// browser (max ~1280px, ~300KB), and stored as a data URL inside
// the question-bank settings JSON. The server re-validates type and
// size on save (validateSim3dQuestionImage).

import {
  SIM3D_QUESTION_IMAGE_MAX_BYTES,
  SIM3D_QUESTION_IMAGE_MAX_DIMENSION,
} from "@/lib/simulations/sim3d-questions";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length / 4) * 3) - padding;
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> path (older browsers / odd files).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("IMAGE_LOAD_FAILED"));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Reads an image file from the admin's device and returns a data URL
 * within the storage caps. Throws Error("IMAGE_TYPE") for non
 * JPG/PNG/WebP files and Error("IMAGE_TOO_LARGE") if it cannot be
 * compressed enough.
 */
export async function compressQuestionImage(file: File): Promise<string> {
  if (!ACCEPTED_TYPES.has(file.type)) throw new Error("IMAGE_TYPE");
  const bitmap = await loadBitmap(file);
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  if (!sourceWidth || !sourceHeight) throw new Error("IMAGE_LOAD_FAILED");

  let scale = Math.min(
    1,
    SIM3D_QUESTION_IMAGE_MAX_DIMENSION / Math.max(sourceWidth, sourceHeight),
  );
  // Shrink until the encoded image fits the byte cap. WebP first
  // (keeps transparency, smallest), then JPEG on a white background.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("IMAGE_LOAD_FAILED");
    context.drawImage(bitmap, 0, 0, width, height);
    for (const [type, quality] of [
      ["image/webp", 0.85],
      ["image/webp", 0.7],
      ["image/jpeg", 0.85],
      ["image/jpeg", 0.7],
      ["image/jpeg", 0.55],
    ] as const) {
      if (type === "image/jpeg") {
        // JPEG has no transparency: composite on white first.
        const flat = document.createElement("canvas");
        flat.width = width;
        flat.height = height;
        const flatContext = flat.getContext("2d");
        if (!flatContext) continue;
        flatContext.fillStyle = "#ffffff";
        flatContext.fillRect(0, 0, width, height);
        flatContext.drawImage(canvas, 0, 0);
        const dataUrl = flat.toDataURL(type, quality);
        if (dataUrl.startsWith("data:image/jpeg") && dataUrlBytes(dataUrl) <= SIM3D_QUESTION_IMAGE_MAX_BYTES) {
          return dataUrl;
        }
      } else {
        const dataUrl = canvas.toDataURL(type, quality);
        // Browsers without WebP encoding silently return PNG.
        if (dataUrl.startsWith("data:image/webp") && dataUrlBytes(dataUrl) <= SIM3D_QUESTION_IMAGE_MAX_BYTES) {
          return dataUrl;
        }
      }
    }
    scale *= 0.75;
  }
  throw new Error("IMAGE_TOO_LARGE");
}
