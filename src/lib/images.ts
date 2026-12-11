const PREVIEW_EDGE = 160;
const DISPLAY_EDGE = 768;
const CHUNK = 8;

export type PreparedImage = {
  name: string;
  aspect: number;
  preview: Blob;
  display: Blob;
};

export async function readImageFiles(files: File[]): Promise<{ images: PreparedImage[]; skipped: number }> {
  const images: PreparedImage[] = [];
  let skipped = 0;
  for (let index = 0; index < files.length; index += 1) {
    if (index > 0 && index % CHUNK === 0) await yieldToMain();
    const file = files[index];
    if (!file || !isUploadableImage(file)) {
      skipped += 1;
      continue;
    }
    try {
      images.push(await readImageFile(file));
    } catch {
      skipped += 1;
    }
  }
  return { images, skipped };
}

export async function blobsFromDataUrl(src: string): Promise<Omit<PreparedImage, "name">> {
  const response = await fetch(src);
  if (!response.ok) throw new Error("Could not read image");
  const blob = await response.blob();
  const bitmap = await loadBitmap(blob);
  try {
    return await encodeBitmap(bitmap);
  } finally {
    bitmap.close?.();
  }
}

export function yieldToMain() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function readImageFile(file: File): Promise<PreparedImage> {
  const bitmap = await bitmapFromFile(file);
  try {
    return { name: prettifyName(file.name), ...(await encodeBitmap(bitmap)) };
  } finally {
    bitmap.close?.();
  }
}

async function bitmapFromFile(file: File): Promise<ImageBitmap> {
  try {
    return await loadBitmap(file);
  } catch (error) {
    if (!isHeic(file)) throw error;
    const { heicTo } = await import("heic-to");
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
    return loadBitmap(jpeg);
  }
}

function isUploadableImage(file: File) {
  return file.type.startsWith("image/") || isHeicName(file.name);
}

function isHeic(file: File) {
  return /^image\/hei[cf]/i.test(file.type) || isHeicName(file.name);
}

function isHeicName(name: string) {
  return /\.hei[cf]$/i.test(name);
}

async function encodeBitmap(bitmap: ImageBitmap): Promise<Omit<PreparedImage, "name">> {
  if (bitmap.width < 1 || bitmap.height < 1) throw new Error("Empty image");
  const display = await jpegBlob(bitmap, DISPLAY_EDGE, 0.8);
  const preview = await jpegBlob(bitmap, PREVIEW_EDGE, 0.8);
  return { preview, display, aspect: bitmap.width / bitmap.height };
}

async function jpegBlob(bitmap: ImageBitmap, maxEdge: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read image");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Could not read image");
  return blob;
}

async function loadBitmap(source: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(source);
  } catch {
    const url = URL.createObjectURL(source);
    try {
      const image = await loadHtmlImage(url);
      return await createImageBitmap(image);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function loadHtmlImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read image"));
    image.src = url;
  });
}

function prettifyName(filename: string) {
  const base = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return (base || "Photo").slice(0, 48);
}
