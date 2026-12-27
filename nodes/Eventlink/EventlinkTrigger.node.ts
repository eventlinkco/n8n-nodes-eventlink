import type {
  IDataObject,
  IHookFunctions,
  INodeType,
  INodeTypeDescription,
  IWebhookFunctions,
  IWebhookResponseData,
} from 'n8n-workflow'
import { NodeConnectionTypes } from 'n8n-workflow'
import { EVENT_TYPE_OPTIONS } from '../../lib/api'
import { connectorRequest } from '../../lib/client'
import { verifyWebhookSignature } from '../../lib/signature'
import {
  isCurrentSubscription,
  readCreatedSubscription,
  subscriptionBody,
  type StoredSubscription,
} from '../../lib/subscription'

async function deleteSubscription(
  context: IHookFunctions,
  id: string,
): Promise<void> {
  await connectorRequest(
    context,
    'DELETE',
    `/subscriptions/${encodeURIComponent(id)}`,
  )
}

export class EventlinkTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Eventlink Trigger',
    name: 'eventlinkTrigger',
    icon: 'file:eventlink.svg',
    group: ['trigger'],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: 'Starts a workflow when something happens in Eventlink',
    defaults: { name: 'Eventlink Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'eventlinkApi', required: true }],
    webhooks: [
      {
        name: 'default',
        httpMethod: 'POST',
        responseMode: 'onReceived',
        path: 'webhook',
      },
    ],
    properties: [
      {
        displayName: 'Events',
        name: 'events',
        type: 'multiOptions',
        options: [...EVENT_TYPE_OPTIONS],
        default: ['registration.created'],
        required: true,
        description: 'The events that start the workflow',
      },
      {
        displayName: 'Verify Signature',
        name: 'verifySignature',
        type: 'boolean',
        default: true,
        description:
          'Whether to reject deliveries that are not signed with this subscription’s secret or are older than five minutes',
      },
    ],
  }

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const stored = this.getWorkflowStaticData('node') as StoredSubscription
        return isCurrentSubscription(
          stored,
          this.getNodeWebhookUrl('default') as string,
        )
      },

      async create(this: IHookFunctions): Promise<boolean> {
        const stored = this.getWorkflowStaticData('node') as StoredSubscription
        const webhookUrl = this.getNodeWebhookUrl('default') as string
        const events = this.getNodeParameter('events') as string[]

        if (stored.subscriptionId) {
          await deleteSubscription(this, stored.subscriptionId).catch(
            () => undefined,
          )
        }
        const created = readCreatedSubscription(
          await connectorRequest(this, 'POST', '/subscriptions', {
            body: subscriptionBody(webhookUrl, events),
          }),
        )
        stored.subscriptionId = created.id
        stored.secret = created.secret
        stored.url = webhookUrl
        return true
      },

      async delete(this: IHookFunctions): Promise<boolean> {
        const stored = this.getWorkflowStaticData('node') as StoredSubscription
        if (stored.subscriptionId) {
          try {
            await deleteSubscription(this, stored.subscriptionId)
          } catch (error) {
            const status = (error as { httpCode?: string }).httpCode
            if (status !== '404') return false
          }
        }
        delete stored.subscriptionId
        delete stored.secret
        delete stored.url
        return true
      },
    },
  }

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const request = this.getRequestObject()
    const stored = this.getWorkflowStaticData('node') as StoredSubscription

    if (this.getNodeParameter('verifySignature', true) as boolean) {
      const headers = this.getHeaderData()
      const header = (name: string) => {
        const value = headers[name]
        return Array.isArray(value) ? value[0] : value
      }
      const result = stored.secret
        ? verifyWebhookSignature(
            stored.secret,
            {
              id: header('webhook-id'),
              timestamp: header('webhook-timestamp'),
              signature: header('webhook-signature'),
            },
            request.rawBody,
          )
        : ({ ok: false, reason: 'bad_signature' } as const)
      if (!result.ok) {
        this.getResponseObject().status(401).json({ error: result.reason })
        return { noWebhookResponse: true }
      }
    }

    return {
      workflowData: [this.helpers.returnJsonArray(request.body as IDataObject)],
    }
  }
}
