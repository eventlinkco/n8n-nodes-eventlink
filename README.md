# n8n-nodes-eventlink

[n8n](https://n8n.io) community nodes for [Eventlink](https://eventlink.co). MIT licensed, no runtime dependencies.

- **Eventlink Trigger** starts a workflow on registration created, registration status changed, guest checked in, ticket paid, event published and event cancelled. It subscribes when the workflow is activated, removes the subscription when it is deactivated, and checks every delivery against the `whsec_` signing secret returned on subscribe (Standard Webhooks, five minute timestamp tolerance).
- **Eventlink** finds events, finds a registrant by email, adds a guest and checks a guest in. Add Guest and Check In use the same rules as the dashboard, so plan limits, emails, CRM sync and webhooks apply. Registrations created this way report `source: connector_api` in webhook payloads, so a workflow can skip events it caused itself.

## Credentials

Create a workspace API key in Eventlink and paste it into the **Eventlink API** credential. A `write` key is needed to subscribe, add guests and check guests in; a `read` key can find events and registrants. Webhooks and the connector API are part of the Pro and Business plans.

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
npx @n8n/scan-community-package /tmp/unpacked/package
```

A local scan skips the npm provenance and attested-source checks, which only run once the package is published from a public repository.

## Publishing

`.github/workflows/publish.yml` is manual only. It installs, typechecks, tests, packs and scans the package, and publishes to npm with provenance only when `publish` is ticked (it needs an `NPM_TOKEN` repository secret). Leave `publish` unticked for a dry run.
