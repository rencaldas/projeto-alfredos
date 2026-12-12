import { createHmac } from 'node:crypto';

/** HMAC do id de um alerta: o histórico é público e não pode revelar repositórios nem pacotes. */
export function hashAlertId(id, secret) {
  return createHmac('sha256', secret).update(id).digest('hex');
}
