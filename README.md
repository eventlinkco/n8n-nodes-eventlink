# n8n-nodes-eventlink

[n8n](https://n8n.io) community nodes for [Eventlink](https://eventlink.co). MIT licensed, no runtime dependencies.

- **Eventlink Trigger** starts a workflow on registration created, registration status changed, guest checked in, ticket paid, event published and event cancelled. It subscribes when the workflow is activated, removes the subscription when it is deactivated, and checks every delivery against the `whsec_` signing secret returned on subscribe (Standard Webhooks, five minute timestamp tolerance). The check cannot be turned off.
- **Eventlink** finds events, finds a registrant by email, adds a guest and checks a guest in. Add Guest and Check In use the same rules as the dashboard, so plan limits, emails, CRM sync and webhooks apply. Registrations created this way report `source: connector_api` in webhook payloads, so a workflow can skip events it caused itself.

## Credentials

Create a workspace API key in Eventlink and paste it into the **Eventlink API** credential. A `write` key is needed to subscribe, add guests and check guests in; a `read` key can find events and registrants. Webhooks and the connector API are part of the Pro and Business plans.

## Security

- **Signed deliveries only.** The trigger's webhook URL is public, so the trigger answers `401` and starts nothing for a delivery that is unsigned, signed with another secret, or more than five minutes old.
- **HTTPS only.** The credential sends the API key only to an `https://` API URL. Plain `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`, where the mock connector runs.

What this means for the n8n instance:

- Eventlink only delivers to a public HTTPS address, so n8n's webhook URL must be one. Behind a reverse proxy, set `N8N_WEBHOOK_URL` to the public HTTPS URL.
- The signature covers the exact request body. A proxy or gateway that rewrites the body makes every delivery fail with `bad_signature`.
- The n8n host clock must be within five minutes of real time, or deliveries fail with `stale_timestamp`.
- The signing secret is kept in the workflow's static data, which n8n stores with the workflow in its database. It is not encrypted with `N8N_ENCRYPTION_KEY` the way the API key credential is, so anyone who can read that database or its backups can read the secret. Deactivating and reactivating the workflow replaces the subscription and its secret.

## Example workflow

Two small workflows to import (**Workflows → Import from file**, or paste the JSON into the canvas). After importing, open each Eventlink node and pick your **Eventlink API** credential. The files carry none.

- [`examples/trigger-workflow.json`](examples/trigger-workflow.json): **Eventlink Trigger** on `registration.created`, then a Set node that keeps the delivery and adds a `seen` field with the event type. The delivery body is the node's output, so the type is `{{ $json.type }}` and the registration is under `$json.data`.
- [`examples/actions-workflow.json`](examples/actions-workflow.json): a manual run that finds the event "Launch", adds `ada.lovelace@example.com` as a guest, looks the registrant up by email and checks them in. Replace the search text and the email with your own.

![A signed registration.created delivery reaching the Eventlink Trigger](https://raw.githubusercontent.com/eventlinkco/n8n-nodes-eventlink/main/examples/n8n-trigger-execution-signed-delivery.png)

![Find event, add guest, find registrant and check in all succeeding](https://raw.githubusercontent.com/eventlinkco/n8n-nodes-eventlink/main/examples/n8n-actions-execution-all-four-success.png)

The screenshots were taken against the bundled mock connector (see [Try it in a local n8n](#try-it-in-a-local-n8n)), not the live Eventlink API. The names and addresses are made-up `example.com` data.

## Develop

```sh
npm ci
npm run typecheck
npm test            # builds, then runs node:test on dist/test
```

### Try it in a local n8n

```sh
node scripts/mock-connector.mjs        # stand-in connector API on 127.0.0.1:8799, key `test-key`
npm run build
N8N_CUSTOM_EXTENSIONS="$PWD/dist" npx n8n  # separate shell; n8n 2.x
```

In n8n, create an **Eventlink API** credential with API key `test-key` and API URL `http://127.0.0.1:8799`. Add the Eventlink Trigger, listen for a test event, then `curl -X POST http://127.0.0.1:8799/__emit/registration.created` to send a signed delivery.

### Scan

```sh
npm pack --pack-destination /tmp/pack && mkdir /tmp/unpacked && tar -xzf /tmp/pack/*.tgz -C /tmp/unpacked
npx --yes @n8n/scan-community-package@1.9.0 /tmp/unpacked/package
```

A local scan skips the npm provenance and attested-source checks, which only run once the package is published from a public repository.

## Publishing

`.github/workflows/publish.yml` is manual only. Leave `publish` unticked for a dry run: it builds, tests, packs and scans the package and skips the publish job. With `publish` ticked on `main`, the publish job downloads the tarball the build job packed, checks its SHA-256 and publishes it to npm with provenance. Building and scanning run in jobs that have no npm token and no OIDC token. The first publish needs an `NPM_TOKEN` secret on the `npm-publish` environment; after it, switch to npm trusted publishing and delete the token.
