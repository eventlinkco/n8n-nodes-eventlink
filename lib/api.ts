export const DEFAULT_BASE_URL = 'https://api.eventlink.co'

/** Subscription events the connector API accepts, with the labels shown in n8n. */
export const EVENT_TYPE_OPTIONS = [
  {
    name: 'Event Cancelled',
    value: 'event.cancelled',
    description: 'An event was cancelled',
  },
  {
    name: 'Event Published',
    value: 'event.published',
    description: 'An event was published for the first time',
  },
  {
    name: 'Guest Checked In',
    value: 'registration.checked_in',
    description: 'A guest was checked in',
  },
  {
    name: 'Registration Created',
    value: 'registration.created',
    description: 'Someone registered for an event',
  },
  {
    name: 'Registration Status Changed',
    value: 'registration.status_changed',
    description:
      'A registration was approved, rejected, waitlisted or cancelled',
  },
  {
    name: 'Ticket Paid',
    value: 'ticket.paid',
    description: 'A ticket payment completed',
  },
] as const

export type EventTypeValue = (typeof EVENT_TYPE_OPTIONS)[number]['value']

export function normalizeBaseUrl(baseUrl: string | undefined): string {
  return (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '')
}

export function connectorUrl(
  baseUrl: string | undefined,
  path: string,
): string {
  return `${normalizeBaseUrl(baseUrl)}/api/v1/connector${path}`
}
