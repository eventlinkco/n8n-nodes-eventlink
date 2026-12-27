import type {
  IDataObject,
  IExecuteFunctions,
  IHookFunctions,
  IHttpRequestMethods,
  ILoadOptionsFunctions,
} from 'n8n-workflow'
import { connectorUrl } from './api'

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions

/** One call to the Eventlink connector API, signed with the stored API key. */
export async function connectorRequest(
  context: Context,
  method: IHttpRequestMethods,
  path: string,
  options: { body?: IDataObject; qs?: IDataObject } = {},
): Promise<unknown> {
  const credentials = await context.getCredentials('eventlinkApi')
  return context.helpers.httpRequestWithAuthentication.call(
    context,
    'eventlinkApi',
    {
      method,
      url: connectorUrl(credentials.baseUrl as string | undefined, path),
      body: options.body,
      qs: options.qs,
      json: true,
    },
  )
}
