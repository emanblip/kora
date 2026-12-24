/**
 * Saves a file from the web app or from inside the Android wrapper.
 *
 * The Android WebView cannot download blob: URLs by itself, so the wrapper
 * exposes a chunked bridge that writes files to the phone's Downloads folder.
 */

type AndroidFileBridge = {
  beginFile?: (name: string, mime: string) => boolean;
  appendFileChunk?: (base64: string) => boolean;
  finishFile?: () => boolean;
};

function androidBridge(): AndroidFileBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { KoraAndroid?: AndroidFileBridge }).KoraAndroid;
  if (
    bridge
    && typeof bridge.beginFile === 'function'
    && typeof bridge.appendFileChunk === 'function'
    && typeof bridge.finishFile === 'function'
  ) {
    return bridge;
  }
  return null;
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(blob);
  });
}

/** Saves a blob and says which path was used. */
export async function saveBlobFile(blob: Blob, fileName: string): Promise<'android' | 'browser'> {
  const bridge = androidBridge();
  if (bridge) {
    const dataUrl = await readDataUrl(blob);
    const comma = dataUrl.indexOf(',');
    const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
    if (!base64) throw new Error('That file is empty.');
    if (!bridge.beginFile?.(fileName, blob.type || 'application/octet-stream')) {
      throw new Error('The phone could not start saving that file.');
    }
    const chunkSize = 256 * 1024; // Multiple of 4 so each base64 chunk decodes alone.
    for (let offset = 0; offset < base64.length; offset += chunkSize) {
      if (!bridge.appendFileChunk?.(base64.slice(offset, offset + chunkSize))) {
        throw new Error('The phone could not save that file.');
      }
    }
    if (!bridge.finishFile?.()) throw new Error('The phone could not save that file.');
    return 'android';
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give Safari and other WebKit browsers time to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'browser';
}
