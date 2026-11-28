export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(errPayload.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function apiDownloadBlob(path: string, filename: string): Promise<void> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(errPayload.error || `Download failed (${res.status})`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Server returned an HTML page instead of the requested binary file.');
  }
  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error('Downloaded file is empty (0 bytes).');
  }
  const blob = new Blob([arrayBuffer], {
    type: contentType || 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

export async function apiDownloadExecutable(path: string, filename: string): Promise<number> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(errPayload.error || `Download failed (${res.status})`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Received HTML instead of a Windows PE32+ executable.');
  }
  const arrayBuffer = await res.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.byteLength < 512 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
    throw new Error('Executable verification failed: missing MZ DOS header.');
  }
  const peOffset =
    bytes[0x3c] |
    (bytes[0x3d] << 8) |
    (bytes[0x3e] << 16) |
    (bytes[0x3f] << 24);
  if (
    peOffset <= 0 ||
    peOffset + 4 > bytes.byteLength ||
    bytes[peOffset] !== 0x50 ||
    bytes[peOffset + 1] !== 0x45 ||
    bytes[peOffset + 2] !== 0x00 ||
    bytes[peOffset + 3] !== 0x00
  ) {
    throw new Error('Executable verification failed: missing PE signature.');
  }

  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 60_000);

  return bytes.byteLength;
}
