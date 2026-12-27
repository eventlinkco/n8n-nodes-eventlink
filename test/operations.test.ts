import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { EventlinkApi } from '../credentials/EventlinkApi.credentials'
import { connectorUrl } from '../lib/api'
import {
  addGuestRequest,
  checkInRequest,
  findEventsRequest,
  findRegistrantRequest,
} from '../lib/operations'
import {
  isCurrentSubscription,
  readCreatedSubscription,
  subscriptionBody,
} from '../lib/subscription'

describe('connectorUrl', () => {
  it('defaults to the production API and trims trailing slashes', () => {
    assert.equal(
      connectorUrl(undefined, '/me'),
      'https://api.eventlink.co/api/v1/connector/me',
    )
    assert.equal(
      connectorUrl('http://localhost:9/', '/me'),
      'http://localhost:9/api/v1/connector/me',
    )
  })
})

describe('operations', () => {
  it('lists events and omits empty filters', () => {
    assert.deepEqual(findEventsRequest('', 50), {
      method: 'GET',
      path: '/events',
      qs: { limit: 50 },
    })
    assert.deepEqual(findEventsRequest('gala', 100, 'c1').qs, {
      query: 'gala',
      limit: 100,
      cursor: 'c1',
    })
  })

  it('finds a registrant by email', () => {
    assert.deepEqual(findRegistrantRequest('e/1', 'a@b.co'), {
      method: 'GET',
      path: '/events/e%2F1/registrants',
      qs: { email: 'a@b.co' },
    })
  })

  it('adds a guest with only the fields that are set', () => {
    const request = addGuestRequest('e1', 'a@b.co', {
      firstName: 'Ada',
      lastName: '',
      notifyGuest: false,
    })
    assert.equal(request.method, 'POST')
    assert.deepEqual(request.body, {
      email: 'a@b.co',
      firstName: 'Ada',
      notifyGuest: false,
    })
  })

  it('checks a guest in', () => {
    assert.deepEqual(checkInRequest('e1', 'r1'), {
      method: 'POST',
      path: '/events/e1/registrants/r1/check-in',
    })
  })
})

describe('subscription helpers', () => {
  it('builds the subscribe body', () => {
    assert.deepEqual(subscriptionBody('https://n8n.test/w', ['ticket.paid']), {
      url: 'https://n8n.test/w',
      events: ['ticket.paid'],
    })
  })

  it('treats a subscription for another URL as not current', () => {
    const stored = { subscriptionId: 's1', url: 'https://a.test/w' }
    assert.equal(isCurrentSubscription(stored, 'https://a.test/w'), true)
    assert.equal(isCurrentSubscription(stored, 'https://b.test/w'), false)
    assert.equal(isCurrentSubscription({}, 'https://a.test/w'), false)
  })

  it('requires an id and secret in the response', () => {
    assert.deepEqual(readCreatedSubscription({ id: 's1', secret: 'whsec_x' }), {
      id: 's1',
      secret: 'whsec_x',
    })
    assert.throws(() => readCreatedSubscription({ id: 's1' }))
    assert.throws(() => readCreatedSubscription(undefined))
  })
})

describe('EventlinkApi credential', () => {
  it('tests the key against the identity route', () => {
    assert.equal(new EventlinkApi().test.request.url, '/api/v1/connector/me')
  })
})
