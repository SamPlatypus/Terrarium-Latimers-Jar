/**
 * Latimer's Jar — handing an exported jar to the person: through the share
 * sheet where the browser can share files (phones, mostly), otherwise as an
 * ordinary download. Both work offline and from file://.
 */

export type Delivery = 'shared' | 'downloaded' | 'cancelled';

const JSON_TYPE = 'application/json';

function canShareFile(file: File): boolean {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start the download after click() returns, so the URL is kept a while.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Share the file where the browser can, else download it. Call from the click that asked for it. */
export async function deliverFile(text: string, fileName: string): Promise<Delivery> {
  const blob = new Blob([text], { type: JSON_TYPE });
  const file = new File([blob], fileName, { type: JSON_TYPE });
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Not allowed here after all (no permission, no share target): download instead.
    }
  }
  download(blob, fileName);
  return 'downloaded';
}
