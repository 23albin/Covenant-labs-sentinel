import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { validatePersonnelPhotoUpload } from '@/lib/validation';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid personnel identifier.' }, { status: 400 });
  }

  const store = getStore();
  const existing = store.personnel.find((p) => p.id === id);
  if (!existing) {
    return NextResponse.json({ error: 'Personnel record not found.' }, { status: 404 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Image file field "file" is required.' }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const validation = validatePersonnelPhotoUpload(file.name, bytes);
  if (!validation.valid || !validation.ext) {
    return NextResponse.json({ error: validation.error ?? 'Invalid image upload.' }, { status: 400 });
  }

  const versionTag = String(Date.now());
  const mimeType = MIME_BY_EXT[validation.ext] ?? 'image/jpeg';
  store.personnelPhotos.set(id, {
    buffer: bytes,
    mimeType,
    ext: validation.ext,
    version: versionTag,
  });

  const imageUrl = `/api/personnel/${id}/photo?v=${versionTag}&ext=${validation.ext.slice(1)}`;
  existing.image_url = imageUrl;

  writeAuditLog({
    operator: auth.operator,
    action: 'PERSONNEL_IMAGE_UPDATED',
    resource_type: 'PERSONNEL',
    resource_id: id,
    details: `Uploaded subject portrait for ${existing.assigned_id} (${bytes.byteLength} bytes)`,
  });

  return NextResponse.json({ image_url: imageUrl });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid personnel identifier.' }, { status: 400 });
  }

  const store = getStore();
  const stored = store.personnelPhotos.get(id);
  if (!stored) {
    return NextResponse.json({ error: 'Photo not found.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.buffer), {
    status: 200,
    headers: {
      'Content-Type': stored.mimeType,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
