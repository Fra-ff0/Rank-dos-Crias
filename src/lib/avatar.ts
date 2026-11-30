/**
 * Faz corte quadrado centralizado e redimensionamento para no máximo 256x256px
 * no cliente, gerando um Blob WebP (ou JPEG fallback) bem abaixo de 512 KB.
 */
export async function compressAvatarToBlob(
  file: File,
  maxSize = 256
): Promise<{ blob: Blob; ext: "webp" | "jpg"; contentType: string }> {
  const image = await loadImageFromFile(file);

  const canvas = document.createElement("canvas");
  canvas.width = maxSize;
  canvas.height = maxSize;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível processar a imagem no navegador.");
  }

  const side = Math.min(image.width, image.height);
  const sx = Math.floor((image.width - side) / 2);
  const sy = Math.floor((image.height - side) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, sx, sy, side, side, 0, 0, maxSize, maxSize);

  const webpBlob = await canvasToBlob(canvas, "image/webp", 0.84);
  if (webpBlob && webpBlob.type === "image/webp") {
    return { blob: webpBlob, ext: "webp", contentType: "image/webp" };
  }

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", 0.85);
  if (!jpegBlob) {
    throw new Error("Falha ao comprimir a imagem selecionada.");
  }

  return { blob: jpegBlob, ext: "jpg", contentType: "image/jpeg" };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Arquivo de imagem inválido."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}
