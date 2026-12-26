"use client";

const maxInput = 15 * 1024 * 1024;
const maxUpload = 650 * 1024;

async function isPhoto(file: File) {
  // Check the actual format too. A renamed file can have a misleading MIME type.
  const header = new DataView(await file.slice(0, 12).arrayBuffer());
  if (header.byteLength < 12) return false;
  if (header.getUint16(0) === 0xffd8 && header.getUint8(2) === 0xff) return true;
  if (header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a) return true;
  return header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250;
}

export async function preparePhoto(file: File): Promise<File> {
  if (!file?.size) throw new Error("This photo is empty. Please choose another photo.");
  if (file.size > maxInput) throw new Error("Please choose a photo up to 15 MB.");
  if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Please choose a JPEG, PNG or WebP photo.");
  }

  let image: ImageBitmap | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (!await isPhoto(file)) throw new Error();
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = image;
    if (!width || !height) throw new Error();
    const scale = Math.min(1, 1600 / width, 1200 / height);
    canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error();

    // Keep detail in busy photos by reducing dimensions before sacrificing more quality.
    for (const factor of [1, 0.8, 0.6]) {
      canvas.width = Math.max(1, Math.round(width * scale * factor));
      canvas.height = Math.max(1, Math.round(height * scale * factor));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.72]) {
        const blob = await encode(canvas, quality);
        if (!blob?.size || blob.type !== "image/jpeg") throw new Error();
        if (blob.size <= maxUpload) return new File([blob], "photo.jpg", { type: blob.type });
      }
    }
    throw new Error();
  } catch {
    throw new Error("We couldn't prepare this photo. Try a different JPEG, PNG or WebP photo.");
  } finally {
    image?.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
}

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
}
