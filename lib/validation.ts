import type {
  CasePriority,
  CaseStatus,
  EntityType,
  GeoCategory,
  OperatorRole,
} from '@/types/sentinel';

export const CASE_STATUSES: CaseStatus[] = ['Open', 'Active', 'Under Review', 'Closed'];
export const CASE_PRIORITIES: CasePriority[] = ['Low', 'Medium', 'High', 'Critical'];
export const ENTITY_TYPES: EntityType[] = [
  'Person',
  'Organisation',
  'Case',
  'Location',
  'Event',
  'Evidence',
];
export const GEO_CATEGORIES: GeoCategory[] = [
  'Incident Zone',
  'Logistics Hub',
  'Infrastructure',
  'Field Office',
  'Planning Waypoint',
];
export const OPERATOR_ROLES: OperatorRole[] = [
  'Administrator',
  'Senior Analyst',
  'Analyst',
  'Read-only Operator',
];

export const ALLOWED_EVIDENCE_EXTENSIONS = new Set([
  '.txt',
  '.csv',
  '.json',
  '.log',
  '.md',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.xml',
]);

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MiB

export function hasRolePermission(
  role: OperatorRole,
  action: 'read' | 'write' | 'delete' | 'admin' | 'audit'
): boolean {
  switch (action) {
    case 'read':
      return true;
    case 'write':
      return role === 'Administrator' || role === 'Senior Analyst' || role === 'Analyst';
    case 'delete':
      return role === 'Administrator' || role === 'Senior Analyst';
    case 'audit':
      return role === 'Administrator' || role === 'Senior Analyst';
    case 'admin':
      return role === 'Administrator';
  }
}

export function validateCaseInput(input: {
  case_ref?: string;
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
}): { valid: boolean; errors: string[]; normalizedRef: string } {
  const errors: string[] = [];
  const rawRef = (input.case_ref ?? '').trim().toUpperCase();
  const title = (input.title ?? '').trim();
  const description = (input.description ?? '').trim();
  const status = (input.status ?? '').trim();
  const priority = (input.priority ?? '').trim();

  if (!/^[A-Z0-9]{2,8}-[0-9]{4}-[0-9]{2,6}$/.test(rawRef)) {
    errors.push('Case reference must match PREFIX-YYYY-NNN (e.g., NX-2026-001).');
  }
  if (title.length < 3 || title.length > 180) {
    errors.push('Title must be between 3 and 180 characters.');
  }
  if (description.length < 5 || description.length > 4000) {
    errors.push('Description must be between 5 and 4000 characters.');
  }
  if (!CASE_STATUSES.includes(status as CaseStatus)) {
    errors.push('Status must be Open, Active, Under Review, or Closed.');
  }
  if (!CASE_PRIORITIES.includes(priority as CasePriority)) {
    errors.push('Priority must be Low, Medium, High, or Critical.');
  }

  return { valid: errors.length === 0, errors, normalizedRef: rawRef };
}

export function validatePersonnelInput(input: {
  assigned_id?: string;
  full_name?: string;
  date_of_birth?: string;
  occupation?: string;
  organisation?: string;
  contact_details?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!/^[A-Z0-9-]{4,24}$/.test((input.assigned_id ?? '').trim().toUpperCase())) {
    errors.push('Assigned ID must be 4-24 alphanumeric/hyphen characters (e.g., FP-1042).');
  }
  if ((input.full_name ?? '').trim().length < 2) {
    errors.push('Full name is required.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test((input.date_of_birth ?? '').trim())) {
    errors.push('Date of birth must use YYYY-MM-DD format.');
  }
  if ((input.occupation ?? '').trim().length < 2) {
    errors.push('Occupation is required.');
  }
  if ((input.organisation ?? '').trim().length < 2) {
    errors.push('Organisation is required.');
  }
  if ((input.contact_details ?? '').trim().length < 3) {
    errors.push('Authorised test contact details are required.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateCoordinates(lat: number, lng: number): { valid: boolean; error?: string } {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90.' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180.' };
  }
  return { valid: true };
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (password.length < 10) {
    return { valid: false, error: 'Password must be at least 10 characters.' };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include uppercase, lowercase, and numeric characters.',
    };
  }
  return { valid: true };
}

export function sanitizeFilename(name: string): string {
  const base = name.replace(/^.*[\\/]/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'evidence.bin';
}

export function validateEvidenceUpload(fileName: string, sizeBytes: number): {
  valid: boolean;
  error?: string;
  safeName: string;
} {
  const safeName = sanitizeFilename(fileName);
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? safeName.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_EVIDENCE_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file extension "${ext || 'none'}". Allowed: ${Array.from(
        ALLOWED_EVIDENCE_EXTENSIONS
      ).join(', ')}`,
      safeName,
    };
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_EVIDENCE_BYTES) {
    return {
      valid: false,
      error: `File size must be between 1 byte and ${MAX_EVIDENCE_BYTES / (1024 * 1024)} MiB.`,
      safeName,
    };
  }
  return { valid: true, safeName };
}

export const ALLOWED_PERSONNEL_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
export const MAX_PERSONNEL_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MiB

export function validateSafeImageUrl(url: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.startsWith('/assets/personnel/') || trimmed.startsWith('/api/personnel/')) {
    return { valid: true, normalized: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, normalized: '', error: 'External subject image URLs must use HTTPS.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: '', error: 'Invalid subject image URL format.' };
  }
}

export function detectImageExtensionByMagic(buf: Buffer): '.png' | '.jpg' | '.webp' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return '.png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

export function validatePersonnelPhotoUpload(
  fileName: string,
  bytes: Buffer
): { valid: boolean; ext?: '.png' | '.jpg' | '.webp'; error?: string } {
  const safeName = sanitizeFilename(fileName).toLowerCase();
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? safeName.slice(dotIdx) : '';
  if (!ALLOWED_PERSONNEL_IMAGE_EXTENSIONS.has(ext)) {
    return { valid: false, error: 'Supported image formats: PNG, JPG, JPEG, WEBP.' };
  }
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_PERSONNEL_IMAGE_BYTES) {
    return { valid: false, error: 'Image file must be between 1 byte and 2 MiB.' };
  }
  const detected = detectImageExtensionByMagic(bytes);
  if (!detected) {
    return { valid: false, error: 'Image file signature does not match valid PNG/JPEG/WEBP.' };
  }
  return { valid: true, ext: detected };
}

