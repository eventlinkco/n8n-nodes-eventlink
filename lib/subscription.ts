import type { IDataObject } from 'n8n-workflow'

export type StoredSubscription = {
  subscriptionId?: string
  secret?: string
  url?: string
}

export type CreatedSubscription = { id: string; secret: string }

export function subscriptionBody(
  webhookUrl: string,
  events: string[],
): IDataObject {
  return { url: webhookUrl, events }
}

/** A stored subscription still counts only when it points at this workflow's webhook URL. */
export function isCurrentSubscription(
  stored: StoredSubscription,
  webhookUrl: string,
): boolean {
  return Boolean(stored.subscriptionId && stored.url === webhookUrl)
}

export function readCreatedSubscription(
  response: unknown,
): CreatedSubscription {
  const { id, secret } = (response ?? {}) as Partial<CreatedSubscription>
  if (typeof id !== 'string' || typeof secret !== 'string') {
    throw new Error('Eventlink did not return a subscription id and secret')
  }
  return { id, secret }
}
