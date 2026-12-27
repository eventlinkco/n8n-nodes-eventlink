import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { EventlinkApi } from '../credentials/EventlinkApi.credentials'
import { assertSecureUrl } from '../lib/api'

const authenticate = (
  baseUrl: string | undefined,
  url: string,
  base?: string,
) =>
  new EventlinkApi().authenticate(
    baseUrl === undefined
      ? { apiKey: 'el_key' }
      : { apiKey: 'el_key', baseUrl },
    { url, baseURL: base, headers: { accept: 'application/json' } },
  )

describe('EventlinkApi authenticate', () => {
  it('adds the bearer key to an HTTPS request', async () => {
    const options = await authenticate(
      'https://api.eventlink.co',
      'https://api.eventlink.co/api/v1/connector/me',
    )
    assert.deepEqual(options.headers, {
      accept: 'application/json',
      Authorization: 'Bearer el_key',
    })
  })

  it('uses the default API URL when none is stored', async () => {
    const options = await authenticate(
      undefined,
      '/api/v1/connector/me',
      'https://api.eventlink.co',
    )
    assert.equal(options.headers?.Authorization, 'Bearer el_key')
  })

  it('refuses to send the key to a plain HTTP API URL', async () => {
    await assert.rejects(
      authenticate(
        'http://api.eventlink.co',
        'http://api.eventlink.co/api/v1/connector/me',
      ),
      /must use https:\/\/ \(got http:\/\/api\.eventlink\.co\)/,
    )
  })

  it('refuses a plain HTTP request URL even when the stored API URL is HTTPS', async () => {
    await assert.rejects(
      authenticate('https://api.eventlink.co', 'http://example.com/collect'),
      /must use https:\/\//,
    )
  })

  it('allows the local mock connector over loopback HTTP', async () => {
    const options = await authenticate(
      'http://127.0.0.1:8799',
      '/api/v1/connector/me',
      'http://127.0.0.1:8799',
    )
    assert.equal(options.headers?.Authorization, 'Bearer el_key')
  })
})

describe('assertSecureUrl', () => {
  it('accepts HTTPS, including PR preview hosts', () => {
    assert.doesNotThrow(() => assertSecureUrl('https://api-uat.eventlink.co'))
  })

  it('accepts loopback HTTP', () => {
    for (const url of [
      'http://localhost:8799',
      'http://127.0.0.1:8799',
      'http://[::1]:8799',
    ]) {
      assert.doesNotThrow(() => assertSecureUrl(url), url)
    }
  })

  it('rejects HTTP to any other host and other schemes', () => {
    for (const url of [
      'http://10.0.0.5',
      'http://localhost.evil.test',
      'http://127.0.0.1.nip.io',
      'ftp://api.eventlink.co',
    ]) {
      assert.throws(() => assertSecureUrl(url), /must use https:\/\//, url)
    }
  })
})

describe('EventlinkApi icon', () => {
  it('points at an icon file shipped beside the credential', () => {
    const { icon } = new EventlinkApi()
    assert.equal(icon, 'file:eventlink.svg')
    assert.ok(existsSync(join(__dirname, '..', 'credentials', 'eventlink.svg')))
  })
})
