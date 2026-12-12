import { createHmac } from 'node:crypto';

export function hashAlertId(id, secret) {
  return createHmac('sha256', secret).update(id).digest('hex');
}
