import type { IDataObject, IHttpRequestMethods } from 'n8n-workflow'

export type OperationRequest = {
  method: IHttpRequestMethods
  path: string
  qs?: IDataObject
  body?: IDataObject
}

export type GuestFields = {
  firstName?: string
  lastName?: string
  company?: string
  jobTitle?: string
  notifyGuest?: boolean
}

/** Drop unset optional fields so the API applies its own defaults. */
function compact(fields: IDataObject): IDataObject {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  )
}

export function findEventsRequest(
  query: string,
  limit: number,
  cursor?: string,
): OperationRequest {
  return {
    method: 'GET',
    path: '/events',
    qs: compact({ query, limit, cursor }),
  }
}

export function findRegistrantRequest(
  eventId: string,
  email: string,
): OperationRequest {
  return {
    method: 'GET',
    path: `/events/${encodeURIComponent(eventId)}/registrants`,
    qs: { email },
  }
}

export function addGuestRequest(
  eventId: string,
  email: string,
  fields: GuestFields,
): OperationRequest {
  return {
    method: 'POST',
    path: `/events/${encodeURIComponent(eventId)}/registrants`,
    body: compact({ email, ...fields }),
  }
}

export function checkInRequest(
  eventId: string,
  registrationId: string,
): OperationRequest {
  return {
    method: 'POST',
    path: `/events/${encodeURIComponent(eventId)}/registrants/${encodeURIComponent(registrationId)}/check-in`,
  }
}
