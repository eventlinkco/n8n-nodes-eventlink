import type {
  IDataObject,
  IExecuteFunctions,
  ILoadOptionsFunctions,
  INodeExecutionData,
  INodePropertyOptions,
  INodeType,
  INodeTypeDescription,
  JsonObject,
} from 'n8n-workflow'
import {
  NodeApiError,
  NodeConnectionTypes,
  NodeOperationError,
} from 'n8n-workflow'
import { connectorRequest } from '../../lib/client'
import {
  addGuestRequest,
  checkInRequest,
  findEventsRequest,
  findRegistrantRequest,
  type GuestFields,
} from '../../lib/operations'

const PAGE_SIZE = 100

const eventProperty = (resource: string, operations: string[]) => ({
  displayName: 'Event',
  name: 'eventId',
  type: 'options' as const,
  typeOptions: { loadOptionsMethod: 'getEvents' },
  default: '',
  required: true,
  displayOptions: { show: { resource: [resource], operation: operations } },
  description:
    'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
})

export class Eventlink implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Eventlink',
    name: 'eventlink',
    icon: 'file:eventlink.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Find events and registrants, add guests and check them in',
    defaults: { name: 'Eventlink' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'eventlinkApi', required: true }],
    usableAsTool: true,
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Event', value: 'event' },
          { name: 'Registrant', value: 'registrant' },
        ],
        default: 'event',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['event'] } },
        options: [
          {
            name: 'Get Many',
            value: 'getAll',
            description: 'Find events in the workspace',
            action: 'Get many events',
          },
        ],
        default: 'getAll',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['registrant'] } },
        options: [
          {
            name: 'Add Guest',
            value: 'addGuest',
            description:
              'Register a guest. Plan limits and emails apply as in the dashboard. An email already registered is returned unchanged.',
            action: 'Add a guest to an event',
          },
          {
            name: 'Check In',
            value: 'checkIn',
            description: 'Check a guest in',
            action: 'Check a guest in',
          },
          {
            name: 'Find by Email',
            value: 'getByEmail',
            description: 'Find the registration for an email address',
            action: 'Find a registrant by email',
          },
        ],
        default: 'getByEmail',
      },
      {
        displayName: 'Search',
        name: 'query',
        type: 'string',
        default: '',
        displayOptions: {
          show: { resource: ['event'], operation: ['getAll'] },
        },
        description: 'Match on event name or slug. Leave empty for all events.',
      },
      {
        displayName: 'Return All',
        name: 'returnAll',
        type: 'boolean',
        default: false,
        displayOptions: {
          show: { resource: ['event'], operation: ['getAll'] },
        },
        description:
          'Whether to return all results or only up to a given limit',
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        default: 50,
        typeOptions: { minValue: 1, maxValue: PAGE_SIZE },
        displayOptions: {
          show: {
            resource: ['event'],
            operation: ['getAll'],
            returnAll: [false],
          },
        },
        description: 'Max number of results to return',
      },
      eventProperty('registrant', ['getByEmail', 'addGuest', 'checkIn']),
      {
        displayName: 'Email',
        name: 'email',
        type: 'string',
        placeholder: 'name@email.com',
        default: '',
        required: true,
        displayOptions: {
          show: {
            resource: ['registrant'],
            operation: ['getByEmail', 'addGuest'],
          },
        },
      },
      {
        displayName: 'Registration ID',
        name: 'registrationId',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { resource: ['registrant'], operation: ['checkIn'] },
        },
        description:
          'The registration to check in, for example the ID from Find by Email or from a registration trigger',
      },
      {
        displayName: 'Additional Fields',
        name: 'additionalFields',
        type: 'collection',
        placeholder: 'Add Field',
        default: {},
        displayOptions: {
          show: { resource: ['registrant'], operation: ['addGuest'] },
        },
        options: [
          {
            displayName: 'Company',
            name: 'company',
            type: 'string',
            default: '',
          },
          {
            displayName: 'First Name',
            name: 'firstName',
            type: 'string',
            default: '',
          },
          {
            displayName: 'Job Title',
            name: 'jobTitle',
            type: 'string',
            default: '',
          },
          {
            displayName: 'Last Name',
            name: 'lastName',
            type: 'string',
            default: '',
          },
          {
            displayName: 'Send Confirmation Email',
            name: 'notifyGuest',
            type: 'boolean',
            default: true,
            description:
              'Whether the guest receives their confirmation and ticket emails',
          },
        ],
      },
    ],
  }

  methods = {
    loadOptions: {
      async getEvents(
        this: ILoadOptionsFunctions,
      ): Promise<INodePropertyOptions[]> {
        const request = findEventsRequest('', PAGE_SIZE)
        const response = (await connectorRequest(
          this,
          request.method,
          request.path,
          { qs: request.qs },
        )) as { events: Array<{ id: string; name: string }> }
        return response.events.map(event => ({
          name: event.name,
          value: event.id,
        }))
      },
    },
  }

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData()
    const results: INodeExecutionData[] = []
    const resource = this.getNodeParameter('resource', 0) as string
    const operation = this.getNodeParameter('operation', 0) as string

    for (let index = 0; index < items.length; index++) {
      try {
        const out = await runOperation(this, resource, operation, index)
        for (const json of out) {
          results.push({ json, pairedItem: { item: index } })
        }
      } catch (error) {
        if (this.continueOnFail()) {
          results.push({
            json: { error: (error as Error).message },
            pairedItem: { item: index },
          })
          continue
        }
        throw error instanceof NodeApiError
          ? new NodeApiError(this.getNode(), error as unknown as JsonObject, {
              itemIndex: index,
            })
          : new NodeOperationError(this.getNode(), error as Error, {
              itemIndex: index,
            })
      }
    }
    return [results]
  }
}

async function runOperation(
  context: IExecuteFunctions,
  resource: string,
  operation: string,
  index: number,
): Promise<IDataObject[]> {
  if (resource === 'event') {
    const query = context.getNodeParameter('query', index, '') as string
    const returnAll = context.getNodeParameter('returnAll', index) as boolean
    const limit = returnAll
      ? PAGE_SIZE
      : (context.getNodeParameter('limit', index) as number)
    const events: IDataObject[] = []
    let cursor: string | undefined
    do {
      const request = findEventsRequest(query, limit, cursor)
      const page = (await connectorRequest(
        context,
        request.method,
        request.path,
        { qs: request.qs },
      )) as { events: IDataObject[]; nextCursor: string | null }
      events.push(...page.events)
      cursor = returnAll ? (page.nextCursor ?? undefined) : undefined
    } while (cursor)
    return events
  }

  const eventId = context.getNodeParameter('eventId', index) as string
  if (operation === 'getByEmail') {
    const email = context.getNodeParameter('email', index) as string
    const request = findRegistrantRequest(eventId, email)
    const response = (await connectorRequest(
      context,
      request.method,
      request.path,
      { qs: request.qs },
    )) as { registrants: IDataObject[] }
    return response.registrants
  }
  if (operation === 'addGuest') {
    const email = context.getNodeParameter('email', index) as string
    const fields = context.getNodeParameter(
      'additionalFields',
      index,
      {},
    ) as GuestFields
    const request = addGuestRequest(eventId, email, fields)
    return [
      (await connectorRequest(context, request.method, request.path, {
        body: request.body,
      })) as IDataObject,
    ]
  }
  const registrationId = context.getNodeParameter(
    'registrationId',
    index,
  ) as string
  const request = checkInRequest(eventId, registrationId)
  return [
    (await connectorRequest(
      context,
      request.method,
      request.path,
    )) as IDataObject,
  ]
}
