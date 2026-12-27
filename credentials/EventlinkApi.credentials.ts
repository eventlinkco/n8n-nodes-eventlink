import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow'
import { DEFAULT_BASE_URL } from '../lib/api'

export class EventlinkApi implements ICredentialType {
  name = 'eventlinkApi'
  displayName = 'Eventlink API'
  documentationUrl = 'https://eventlink.co'

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description:
        'A workspace API key. Use a key with write access to subscribe, add guests and check guests in.',
    },
    {
      displayName: 'API URL',
      name: 'baseUrl',
      type: 'string',
      default: DEFAULT_BASE_URL,
      description: 'Only change this to test against another Eventlink API',
    },
  ]

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: { Authorization: '=Bearer {{$credentials.apiKey}}' },
    },
  }

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}',
      url: '/api/v1/connector/me',
    },
  }
}
