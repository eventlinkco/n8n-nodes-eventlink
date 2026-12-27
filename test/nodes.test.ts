import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createHmac } from 'node:crypto'
import { NodeApiError, NodeOperationError } from 'n8n-workflow'
import { Eventlink } from '../nodes/Eventlink/Eventlink.node'
import { EventlinkTrigger } from '../nodes/Eventlink/EventlinkTrigger.node'

type Call = { method: string; url: string; body?: unknown; qs?: unknown }

function fakeHelpers(calls: Call[], respond: (call: Call) => unknown) {
  return {
    getCredentials: async () => ({ apiKey: 'k', baseUrl: 'http://api.test' }),
    helpers: {
      httpRequestWithAuthentication: async (_name: string, options: Call) => {
        calls.push(options)
        return respond(options)
      },
      returnJsonArray: (json: unknown) => [{ json }],
    },
  }
}

describe('EventlinkTrigger webhook methods', () => {
  const methods = new EventlinkTrigger().webhookMethods.default

  function hookContext(
    calls: Call[],
    staticData: Record<string, string>,
    respond: (c: Call) => unknown,
  ) {
    return {
      ...fakeHelpers(calls, respond),
      getWorkflowStaticData: () => staticData,
      getNodeWebhookUrl: () => 'https://n8n.test/webhook/abc',
      getNodeParameter: () => ['registration.created', 'ticket.paid'],
    }
  }

  it('subscribes and keeps the id and secret', async () => {
    const calls: Call[] = []
    const stored: Record<string, string> = {}
    const context = hookContext(calls, stored, () => ({
      id: 'sub_1',
      secret: 'whsec_abc',
    }))
    assert.equal(await methods.checkExists.call(context as never), false)
    assert.equal(await methods.create.call(context as never), true)
    assert.deepEqual(calls, [
      {
        method: 'POST',
        url: 'http://api.test/api/v1/connector/subscriptions',
        body: {
          url: 'https://n8n.test/webhook/abc',
          events: ['registration.created', 'ticket.paid'],
        },
        qs: undefined,
        json: true,
      },
    ])
    assert.deepEqual(stored, {
      subscriptionId: 'sub_1',
      secret: 'whsec_abc',
      url: 'https://n8n.test/webhook/abc',
    })
    assert.equal(await methods.checkExists.call(context as never), true)
  })

  it('unsubscribes and clears the stored secret', async () => {
    const calls: Call[] = []
    const stored: Record<string, string> = {
      subscriptionId: 'sub_1',
      secret: 'whsec_abc',
      url: 'u',
    }
    const context = hookContext(calls, stored, () => ({ deleted: true }))
    assert.equal(await methods.delete.call(context as never), true)
    assert.equal(calls[0]?.method, 'DELETE')
    assert.equal(
      calls[0]?.url,
      'http://api.test/api/v1/connector/subscriptions/sub_1',
    )
    assert.deepEqual(stored, {})
  })

  it('treats an already removed subscription as removed, but reports other failures', async () => {
    const gone = hookContext([], { subscriptionId: 'sub_1' }, () => {
      throw Object.assign(new Error('nf'), { httpCode: '404' })
    })
    assert.equal(await methods.delete.call(gone as never), true)
    const failing = hookContext([], { subscriptionId: 'sub_1' }, () => {
      throw Object.assign(new Error('boom'), { httpCode: '500' })
    })
    assert.equal(await methods.delete.call(failing as never), false)
  })
})

describe('EventlinkTrigger webhook', () => {
  const secret = `whsec_${Buffer.from('secret-bytes').toString('base64')}`
  const body = JSON.stringify({
    type: 'registration.created',
    timestamp: 't',
    data: { id: 'r1' },
  })

  function deliver(overrides: {
    legacyVerifyOff?: boolean
    tamper?: boolean
    unsigned?: boolean
    stored?: Record<string, string>
  }) {
    const now = String(Math.floor(Date.now() / 1000))
    const mac = createHmac('sha256', Buffer.from('secret-bytes'))
      .update(`msg_1.${now}.${body}`)
      .digest('base64')
    const responses: Array<{ status: number; json: unknown }> = []
    const context = {
      helpers: { returnJsonArray: (json: unknown) => [{ json }] },
      getRequestObject: () => ({
        rawBody: Buffer.from(overrides.tamper ? `${body} ` : body),
        body: JSON.parse(body),
      }),
      getHeaderData: () =>
        overrides.unsigned
          ? {}
          : {
              'webhook-id': 'msg_1',
              'webhook-timestamp': now,
              'webhook-signature': `v1,${mac}`,
            },
      getWorkflowStaticData: () => overrides.stored ?? { secret },
      // A workflow saved before Verify Signature was removed still answers false.
      getNodeParameter: () => !overrides.legacyVerifyOff,
      getResponseObject: () => ({
        status: (status: number) => ({
          json: (json: unknown) => responses.push({ status, json }),
        }),
      }),
    }
    return { context, responses }
  }

  it('passes a correctly signed delivery to the workflow', async () => {
    const { context } = deliver({})
    const result = await new EventlinkTrigger().webhook.call(context as never)
    assert.deepEqual(result.workflowData?.[0]?.[0]?.json, JSON.parse(body))
  })

  it('answers 401 and starts nothing for a bad signature', async () => {
    const { context, responses } = deliver({ tamper: true })
    const result = await new EventlinkTrigger().webhook.call(context as never)
    assert.equal(result.noWebhookResponse, true)
    assert.deepEqual(responses, [
      { status: 401, json: { error: 'bad_signature' } },
    ])
  })

  it('answers 401 when no secret is stored', async () => {
    const { context, responses } = deliver({ stored: {} })
    await new EventlinkTrigger().webhook.call(context as never)
    assert.equal(responses[0]?.status, 401)
  })

  it('answers 401 for an unsigned delivery', async () => {
    const { context, responses } = deliver({ unsigned: true })
    const result = await new EventlinkTrigger().webhook.call(context as never)
    assert.equal(result.workflowData, undefined)
    assert.deepEqual(responses, [
      { status: 401, json: { error: 'missing_headers' } },
    ])
  })

  it('still verifies a workflow saved with Verify Signature turned off', async () => {
    const { context, responses } = deliver({
      legacyVerifyOff: true,
      tamper: true,
    })
    const result = await new EventlinkTrigger().webhook.call(context as never)
    assert.equal(result.workflowData, undefined)
    assert.deepEqual(responses, [
      { status: 401, json: { error: 'bad_signature' } },
    ])
  })

  it('offers no option to turn verification off', () => {
    const names = new EventlinkTrigger().description.properties.map(
      property => property.name,
    )
    assert.deepEqual(names, ['events'])
  })
})

describe('Eventlink node', () => {
  function executeContext(
    calls: Call[],
    params: Record<string, unknown>,
    respond: (c: Call) => unknown,
  ) {
    return {
      ...fakeHelpers(calls, respond),
      getInputData: () => [{ json: {} }],
      getNodeParameter: (name: string, _i: number, fallback?: unknown) =>
        params[name] ?? fallback,
      continueOnFail: () => false,
      getNode: () => ({ name: 'Eventlink' }),
    }
  }

  it('pages through every event when Return All is on', async () => {
    const calls: Call[] = []
    const pages = [
      { events: [{ id: 'a' }], nextCursor: 'c1' },
      { events: [{ id: 'b' }], nextCursor: null },
    ]
    const context = executeContext(
      calls,
      { resource: 'event', operation: 'getAll', returnAll: true, query: '' },
      () => pages.shift(),
    )
    const [out] = await new Eventlink().execute.call(context as never)
    assert.deepEqual(
      out?.map(item => item.json.id),
      ['a', 'b'],
    )
    assert.deepEqual(calls[1]?.qs, { limit: 100, cursor: 'c1' })
  })

  it('adds a guest', async () => {
    const calls: Call[] = []
    const context = executeContext(
      calls,
      {
        resource: 'registrant',
        operation: 'addGuest',
        eventId: 'e1',
        email: 'a@b.co',
        additionalFields: { firstName: 'Ada' },
      },
      () => ({ created: true, registrant: { id: 'r1' } }),
    )
    const [out] = await new Eventlink().execute.call(context as never)
    assert.equal(out?.[0]?.json.created, true)
    assert.deepEqual(calls[0]?.body, { email: 'a@b.co', firstName: 'Ada' })
  })

  it('checks in and finds by email', async () => {
    const calls: Call[] = []
    const checkIn = executeContext(
      calls,
      {
        resource: 'registrant',
        operation: 'checkIn',
        eventId: 'e1',
        registrationId: 'r1',
      },
      () => ({ alreadyCheckedIn: false }),
    )
    await new Eventlink().execute.call(checkIn as never)
    assert.equal(
      calls[0]?.url,
      'http://api.test/api/v1/connector/events/e1/registrants/r1/check-in',
    )

    const find = executeContext(
      [],
      {
        resource: 'registrant',
        operation: 'getByEmail',
        eventId: 'e1',
        email: 'a@b.co',
      },
      () => ({ registrants: [{ id: 'r1' }, { id: 'r2' }] }),
    )
    const [out] = await new Eventlink().execute.call(find as never)
    assert.equal(out?.length, 2)
  })

  it('returns the error per item when Continue On Fail is on', async () => {
    const context = {
      ...executeContext(
        [],
        {
          resource: 'registrant',
          operation: 'checkIn',
          eventId: 'e1',
          registrationId: 'r1',
        },
        () => {
          throw new Error('409 not allowed')
        },
      ),
      continueOnFail: () => true,
    }
    const [out] = await new Eventlink().execute.call(context as never)
    assert.deepEqual(out?.[0]?.json, { error: '409 not allowed' })
  })

  it('throws a NodeOperationError that carries the item index and no credentials', async () => {
    const context = executeContext(
      [],
      {
        resource: 'registrant',
        operation: 'checkIn',
        eventId: 'e1',
        registrationId: 'r1',
      },
      () => {
        throw new Error('409 not allowed')
      },
    )
    await assert.rejects(
      new Eventlink().execute.call(context as never),
      (error: unknown) => {
        assert.ok(error instanceof NodeOperationError)
        assert.equal(error.message, '409 not allowed')
        assert.equal(error.context.itemIndex, 0)
        assert.doesNotMatch(JSON.stringify(error), /"k"|Bearer/)
        return true
      },
    )
  })

  it('keeps an API error as a NodeApiError so n8n shows the HTTP status', async () => {
    const context = executeContext(
      [],
      {
        resource: 'registrant',
        operation: 'checkIn',
        eventId: 'e1',
        registrationId: 'r1',
      },
      () => {
        throw new NodeApiError({ name: 'Eventlink' } as never, {
          message: 'Forbidden',
          httpCode: '403',
        })
      },
    )
    await assert.rejects(
      new Eventlink().execute.call(context as never),
      (error: unknown) => {
        assert.ok(error instanceof NodeApiError)
        assert.equal(error.httpCode, '403')
        return true
      },
    )
  })
})
