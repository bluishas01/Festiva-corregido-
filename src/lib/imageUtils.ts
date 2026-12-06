export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxChars?: number;
}

export const ALLOWED_LISTING_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedListingImageMime = (typeof ALLOWED_LISTING_IMAGE_MIMES)[number];

export const MAX_STORAGE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateListingImageFile(file: File): {
  contentType: AllowedListingImageMime;
  ext: 'jpg' | 'png' | 'webp';
} {
  if (!file || file.size <= 0) {
    throw new Error('El archivo seleccionado está vacío.');
  }

  if (file.size > MAX_STORAGE_IMAGE_BYTES) {
    throw new Error('La imagen supera el límite máximo permitido de 5 MB.');
  }

  const normalizedType = (file.type || '').toLowerCase();
  if (normalizedType === 'image/jpeg' || normalizedType === 'image/jpg') {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (normalizedType === 'image/png') {
    return { contentType: 'image/png', ext: 'png' };
  }
  if (normalizedType === 'image/webp') {
    return { contentType: 'image/webp', ext: 'webp' };
  }

  if (!normalizedType) {
    const lowerName = (file.name || '').toLowerCase();
    if (/\.(jpe?g)$/.test(lowerName)) {
      return { contentType: 'image/jpeg', ext: 'jpg' };
    }
    if (/\.png$/.test(lowerName)) {
      return { contentType: 'image/png', ext: 'png' };
    }
    if (/\.webp$/.test(lowerName)) {
      return { contentType: 'image/webp', ext: 'webp' };
    }
  }

  throw new Error('Formato no permitido. Solo se aceptan imágenes JPEG, PNG o WebP.');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer la imagen seleccionada.'));
      }
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('El archivo no es una imagen compatible (usa JPG, PNG o WebP).'));
    img.src = src;
  });
}

export async function compressImageToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const maxWidth = options.maxWidth ?? 960;
  const maxHeight = options.maxHeight ?? 960;
  const maxChars = options.maxChars ?? 150000;

  validateListingImageFile(file);

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  let width = img.naturalWidth || img.width || 800;
  let height = img.naturalHeight || img.height || 600;
  const ratio = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * ratio));
  height = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no permite procesar imágenes en este momento.');
  }

  const qualities = [0.82, 0.72, 0.62, 0.5];
  let scale = 1;

  for (let attempt = 0; attempt < 3; attempt++) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= maxChars) {
        return dataUrl;
      }
    }
    scale *= 0.75;
  }

  const fallback = canvas.toDataURL('image/jpeg', 0.45);
  if (fallback.length <= maxChars) {
    return fallback;
  }
  throw new Error('La imagen es demasiado grande. Prueba con una fotografía más ligera.');
}

export async function compressImageToBlob(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; maxBytes?: number } = {}
): Promise<Blob> {
  const maxWidth = options.maxWidth ?? 1200;
  const maxHeight = options.maxHeight ?? 1200;
  const maxBytes = options.maxBytes ?? 450 * 1024;

  const dataUrl = await compressImageToDataUrl(file, {
    maxWidth,
    maxHeight,
    maxChars: Math.round(maxBytes * 1.37),
  });

  const base64Part = dataUrl.split(',')[1] || '';
  const binary = atob(base64Part);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/jpeg' });
}

export async function prepareListingImageForStorage(file: File): Promise<{
  blob: Blob;
  contentType: AllowedListingImageMime;
  ext: 'jpg' | 'png' | 'webp';
}> {
  const { contentType, ext } = validateListingImageFile(file);

  // Preserve original JPEG/PNG/WebP directly if already lightweight (<= 1.5 MB)
  if (file.size <= 1.5 * 1024 * 1024) {
    return { blob: file, contentType, ext };
  }

  // Otherwise optimize into <= 1.2 MB JPEG while staying strictly within 5 MB limit
  const blob = await compressImageToBlob(file, {
    maxWidth: 1400,
    maxHeight: 1400,
    maxBytes: 1200 * 1024,
  });

  if (blob.size <= 0 || blob.size > MAX_STORAGE_IMAGE_BYTES) {
    throw new Error('La imagen procesada excede el límite de 5 MB permitido.');
  }

  return {
    blob,
    contentType: 'image/jpeg',
    ext: 'jpg',
  };
}
