import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { verifyWebhookSignature } from '../lib/signature'

// Test vector from the Standard Webhooks reference library.
const VECTOR = {
  secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
  id: 'msg_p5jXN8AQM9LWM0D4loKWxJek',
  timestamp: '1614265330',
  body: '{"test": 2432232314}',
  signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
}
const NOW = 1614265330 + 10

const headers = {
  id: VECTOR.id,
  timestamp: VECTOR.timestamp,
  signature: VECTOR.signature,
}

describe('verifyWebhookSignature', () => {
  it('accepts the reference signature', () => {
    assert.deepEqual(
      verifyWebhookSignature(VECTOR.secret, headers, VECTOR.body, NOW),
      { ok: true },
    )
  })

  it('accepts a Buffer body and the secret without its prefix', () => {
    assert.deepEqual(
      verifyWebhookSignature(
        VECTOR.secret.slice('whsec_'.length),
        headers,
        Buffer.from(VECTOR.body),
        NOW,
      ),
      { ok: true },
    )
  })

  it('accepts when any listed signature matches (secret rotation)', () => {
    const rotated = { ...headers, signature: `v1,AAAA ${VECTOR.signature}` }
    assert.equal(
      verifyWebhookSignature(VECTOR.secret, rotated, VECTOR.body, NOW).ok,
      true,
    )
  })

  it('rejects a changed body', () => {
    assert.deepEqual(
      verifyWebhookSignature(VECTOR.secret, headers, '{"test": 1}', NOW),
      { ok: false, reason: 'bad_signature' },
    )
  })

  it('rejects another secret', () => {
    assert.deepEqual(
      verifyWebhookSignature(
        'whsec_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        headers,
        VECTOR.body,
        NOW,
      ),
      { ok: false, reason: 'bad_signature' },
    )
  })

  it('rejects a timestamp outside five minutes', () => {
    assert.deepEqual(
      verifyWebhookSignature(
        VECTOR.secret,
        headers,
        VECTOR.body,
        1614265330 + 301,
      ),
      { ok: false, reason: 'stale_timestamp' },
    )
    assert.deepEqual(
      verifyWebhookSignature(
        VECTOR.secret,
        { ...headers, timestamp: 'soon' },
        VECTOR.body,
        NOW,
      ),
      { ok: false, reason: 'stale_timestamp' },
    )
  })

  it('rejects missing headers and non-v1 signatures', () => {
    assert.deepEqual(
      verifyWebhookSignature(
        VECTOR.secret,
        { ...headers, id: undefined },
        VECTOR.body,
        NOW,
      ),
      { ok: false, reason: 'missing_headers' },
    )
    assert.deepEqual(
      verifyWebhookSignature(
        VECTOR.secret,
        { ...headers, signature: VECTOR.signature.replace('v1,', 'v2,') },
        VECTOR.body,
        NOW,
      ),
      { ok: false, reason: 'bad_signature' },
    )
  })
})
