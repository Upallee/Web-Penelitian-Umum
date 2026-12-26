import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

export async function compressImageDataUrl(
  dataUrl: string,
  maxWidth = 1280,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.round(img.width * ratio);
      const h = Math.round(img.height * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Gagal memproses gambar.'));
    img.src = dataUrl;
  });
}

export async function captureNativePhoto(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const photo = await Camera.getPhoto({
    quality: 75,
    width: 1280,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Prompt,
  });
  return photo.dataUrl || null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const compressed = await compressImageDataUrl(String(reader.result));
        resolve(compressed);
      } catch (e) {
        reject(e);
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export async function createThumbnailDataUrl(dataUrl: string): Promise<string> {
  return compressImageDataUrl(dataUrl, 280, 0.5);
}

export async function applyPhotoWatermark(dataUrl: string, label: string): Promise<string> {
  if (!label.trim()) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const fontSize = Math.max(14, Math.round(img.width * 0.024));
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const padX = Math.round(fontSize * 0.8);
      const padY = Math.round(fontSize * 0.55);
      const textWidth = ctx.measureText(label).width;
      const boxW = Math.min(img.width - 16, textWidth + padX * 2);
      const boxH = fontSize + padY * 2;
      const x = 12;
      const y = img.height - boxH - 12;

      ctx.fillStyle = 'rgba(15, 42, 36, 0.72)';
      ctx.fillRect(x, y, boxW, boxH);
      ctx.fillStyle = '#F2EEE3';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + padX, y + boxH / 2, boxW - padX * 2);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function saveNativePhotoFile(dataUrl: string, filename: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) return dataUrl;
  try {
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const saved = await Filesystem.writeFile({
      path: `agronote_photos/${safeName}.jpg`,
      data: base64Data,
      directory: Directory.Data,
      recursive: true,
    });
    return Capacitor.convertFileSrc(saved.uri);
  } catch {
    return dataUrl;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(header || '')?.[1] || 'image/jpeg';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
