import { Injectable } from '@angular/core';

export interface ProofImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

const defaultOptions: Required<ProofImageOptions> = {
  maxWidth: 1600,
  maxHeight: 1600,
  quality: 0.75,
};

@Injectable({ providedIn: 'root' })
export class ProofImageService {
  async compressImage(
    file: File,
    options: ProofImageOptions = {},
  ): Promise<File> {
    if (!file.type.startsWith('image/')) {
      throw new Error('The payment proof must be an image.');
    }
    if (typeof document === 'undefined') {
      throw new Error('Image compression is only available in the browser.');
    }

    const settings = { ...defaultOptions, ...options };
    if (
      !Number.isFinite(settings.maxWidth) ||
      settings.maxWidth <= 0 ||
      !Number.isFinite(settings.maxHeight) ||
      settings.maxHeight <= 0 ||
      !Number.isFinite(settings.quality) ||
      settings.quality <= 0 ||
      settings.quality > 1
    ) {
      throw new RangeError('Image dimensions and quality must be positive.');
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await loadImage(objectUrl);
      if (!image.naturalWidth || !image.naturalHeight) {
        throw new Error('The proof image has invalid dimensions.');
      }
      const scale = Math.min(
        1,
        settings.maxWidth / image.naturalWidth,
        settings.maxHeight / image.naturalHeight,
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Could not create an image compression canvas.');
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const compressedBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Could not compress the payment proof image.'));
            }
          },
          'image/jpeg',
          settings.quality,
        );
      });

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'payment-proof';
      return new File([compressedBlob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read the proof image.'));
    image.src = source;
  });
}
