/**
 * Faz corte quadrado centralizado e redimensionamento para no máximo 256x256px
 * no cliente, gerando um Blob JPEG sólido (compatível com todos os iOS/Android)
 * bem abaixo do limite de 512 KB.
 */
export async function compressAvatarToBlob(
  file: File,
  maxSize = 256
): Promise<{ blob: Blob; ext: "jpg"; contentType: "image/jpeg" }> {
  const canvas = document.createElement("canvas");
  canvas.width = maxSize;
  canvas.height = maxSize;

  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    throw new Error("Não foi possível processar a imagem no navegador.");
  }

  // Fundo sólido impede qualquer imagem transparente/vazia em dispositivos móveis
  ctx.fillStyle = "#18181b";
  ctx.fillRect(0, 0, maxSize, maxSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  let drew = false;

  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = Math.floor((bitmap.width - side) / 2);
      const sy = Math.floor((bitmap.height - side) / 2);
      if (side > 0) {
        ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, maxSize, maxSize);
        drew = true;
      }
    } catch {
      // Cai no fallback com HTMLImageElement
    } finally {
      bitmap?.close();
    }
  }

  if (!drew) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await loadImageFromUrl(objectUrl);
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      const side = Math.min(width, height);
      if (side <= 0) {
        throw new Error("Não foi possível ler as dimensões da imagem.");
      }
      const sx = Math.floor((width - side) / 2);
      const sy = Math.floor((height - side) / 2);
      ctx.drawImage(image, sx, sy, side, side, 0, 0, maxSize, maxSize);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", 0.86);
  if (!jpegBlob || jpegBlob.size < 500) {
    throw new Error("Não foi possível processar essa foto. Tente outra imagem.");
  }

  return { blob: jpegBlob, ext: "jpg", contentType: "image/jpeg" };
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;

  if (typeof img.decode === "function") {
    try {
      await img.decode();
      return img;
    } catch {
      // Tenta onload tradicional abaixo caso decode() falhe em algum WebView
    }
  }

  return new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Arquivo de imagem inválido."));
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
