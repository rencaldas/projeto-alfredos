import { createHmac } from 'node:crypto';

export function hashAlertId(id, secret) {
  return createHmac('sha256', secret).update(id).digest('hex');
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
