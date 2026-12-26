import { ExpenseDraft } from '../components/Modals';
import { apiFetch, MUTATION_HEADERS, parseJsonResponse } from './apiClient';

export async function askFinancialAssistant(
  question: string,
  monthKey: string
): Promise<string> {
  const response = await apiFetch('/api/ai/assistant', {
    method: 'POST',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ question, monthKey }),
  });
  const data = await parseJsonResponse<{ answer: string }>(response);
  return data.answer;
}

export async function scanReceiptImage(payload: {
  imageBase64: string;
  mimeType: string;
  categories: { id: string; name: string }[];
}): Promise<{ draft: ExpenseDraft; note: string }> {
  const response = await apiFetch('/api/ai/scan-receipt', {
    method: 'POST',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ draft: ExpenseDraft; note: string }>(response);
}

export async function parseVoiceExpense(payload: {
  transcript: string;
  categories: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
}): Promise<{ draft: ExpenseDraft; note: string }> {
  const response = await apiFetch('/api/ai/parse-voice-expense', {
    method: 'POST',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ draft: ExpenseDraft; note: string }>(response);
}

export async function prepareReceiptImageForUpload(file: File): Promise<{
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP receipt image.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  // Resize large phone photos on canvas to keep upload fast & under server limits
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid receipt image file.'));
    el.src = dataUrl;
  });

  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = dataUrl.split(',')[1] || '';
    return {
      imageBase64: base64,
      mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
    };
  }

  // Paint white backdrop so transparent PNGs do not turn solid black when converted to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.84);
  const base64 = compressedDataUrl.split(',')[1] || '';
  return {
    imageBase64: base64,
    mimeType: 'image/jpeg',
  };
}
