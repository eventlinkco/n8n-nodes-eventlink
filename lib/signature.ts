import { createHmac, timingSafeEqual } from 'node:crypto'

const SECRET_PREFIX = 'whsec_'
/** Standard Webhooks recommends rejecting deliveries older than five minutes. */
export const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60

export type SignatureHeaders = {
  id: string | undefined
  timestamp: string | undefined
  signature: string | undefined
}

export type SignatureResult =
  | { ok: true }
  | {
      ok: false
      reason: 'missing_headers' | 'stale_timestamp' | 'bad_signature'
    }

function sign(secret: string, signed: string): Buffer {
  const encoded = secret.startsWith(SECRET_PREFIX)
    ? secret.slice(SECRET_PREFIX.length)
    : secret
  return createHmac('sha256', Buffer.from(encoded, 'base64'))
    .update(signed)
    .digest()
}

/**
 * Check a Standard Webhooks delivery against the `whsec_` secret returned when
 * the subscription was created. `body` must be the exact bytes received.
 * `webhook-signature` can list several `v1,<base64>` values (during a secret
 * rotation); one match is enough.
 */
export function verifyWebhookSignature(
  secret: string,
  headers: SignatureHeaders,
  body: string | Buffer,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): SignatureResult {
  const { id, timestamp, signature } = headers
  if (!id || !timestamp || !signature) {
    return { ok: false, reason: 'missing_headers' }
  }
  const sentAt = Number(timestamp)
  if (
    !Number.isFinite(sentAt) ||
    Math.abs(nowSeconds - sentAt) > TIMESTAMP_TOLERANCE_SECONDS
  ) {
    return { ok: false, reason: 'stale_timestamp' }
  }
  const expected = sign(secret, `${id}.${timestamp}.${body.toString('utf8')}`)
  for (const candidate of signature.split(' ')) {
    const [version, value] = candidate.split(',')
    if (version !== 'v1' || !value) continue
    const received = Buffer.from(value, 'base64')
    if (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    ) {
      return { ok: true }
    }
  }
  return { ok: false, reason: 'bad_signature' }
}
