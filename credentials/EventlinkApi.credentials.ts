import type {
  ICredentialDataDecryptedObject,
  ICredentialTestRequest,
  ICredentialType,
  Icon,
  IHttpRequestOptions,
  INodeProperties,
} from 'n8n-workflow'
import { assertSecureUrl, DEFAULT_BASE_URL, normalizeBaseUrl } from '../lib/api'

export class EventlinkApi implements ICredentialType {
  name = 'eventlinkApi'
  displayName = 'Eventlink API'
  icon: Icon = 'file:eventlink.svg'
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
      description:
        'Only change this to test against another Eventlink API. Must use https://, except for a local address such as http://127.0.0.1.',
    },
  ]

  /** Every request that carries the key passes here, so this is where HTTPS is enforced. */
  async authenticate(
    credentials: ICredentialDataDecryptedObject,
    requestOptions: IHttpRequestOptions,
  ): Promise<IHttpRequestOptions> {
    assertSecureUrl(normalizeBaseUrl(credentials.baseUrl as string | undefined))
    assertSecureUrl(new URL(requestOptions.url, requestOptions.baseURL))
    return {
      ...requestOptions,
      headers: {
        ...requestOptions.headers,
        Authorization: `Bearer ${credentials.apiKey as string}`,
      },
    }
  }

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}',
      url: '/api/v1/connector/me',
    },
  }
}
