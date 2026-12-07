import { FIELD_LIMITS } from '../types/lifetrack';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getStartOfWeekIso(referenceDate = new Date()): string {
  const date = new Date(referenceDate);
  const day = date.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  date.setDate(date.getDate() + diff);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getStartOfMonthIso(referenceDate = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function formatMoney(amount: number, currency = 'GH₵'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? '-' : ''}${currency}${formatted}`;
}

export function sanitizeBoundedText(input: string, maxLen: number): string {
  return input.trim().slice(0, maxLen);
}

export function assertValidIsoDate(dateStr: string, fieldName: string): string {
  const trimmed = dateStr.trim();
  if (!ISO_DATE_REGEX.test(trimmed)) {
    throw new Error(`${fieldName} must be in YYYY-MM-DD format.`);
  }
  return trimmed;
}

export function assertPositiveNumber(val: number, fieldName: string, max = 100_000_000): number {
  if (!Number.isFinite(val) || val <= 0 || val > max) {
    throw new Error(`${fieldName} must be greater than 0.`);
  }
  return Math.round(val * 100) / 100;
}

export function assertNonNegativeNumber(val: number, fieldName: string, max = 100_000_000): number {
  if (!Number.isFinite(val) || val < 0 || val > max) {
    throw new Error(`${fieldName} must be 0 or greater.`);
  }
  return Math.round(val * 100) / 100;
}

export function isValidMealPhotoDataUrl(url: string): boolean {
  return (
    url.length >= 30 &&
    url.length <= FIELD_LIMITS.PHOTO_DATAURL_MAX &&
    SAFE_DATA_URL_REGEX.test(url)
  );
}

export async function compressMealPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPEG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file is too large (max 15 MB before compression).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas is unavailable for image compression.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > FIELD_LIMITS.PHOTO_DATAURL_MAX - 10000 && quality > 0.3) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (!isValidMealPhotoDataUrl(dataUrl)) {
          reject(new Error('Compressed photo exceeds size limit. Please choose a smaller image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number | boolean | undefined)[][]): void {
  const escapeCell = (val: string | number | boolean | undefined): string => {
    if (val === undefined || val === null) return '';
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
