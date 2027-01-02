# HubSpot CRM integration (read-only)

Omnimind uses HubSpot's current date-versioned CRM API (2026-09) and a HubSpot Service Key for a single-account, server-to-server integration. The adapter supports read-only search for contacts, companies, deals, and tickets.

## Configure

1. In HubSpot, open the Developer Platform and create a Service Key for this system-to-system integration.
2. Grant only the read scopes for the CRM objects you intend to search:
   - `crm.objects.contacts.read`
   - `crm.objects.companies.read`
   - `crm.objects.deals.read`
   - `crm.objects.tickets.read`
3. Copy the Service Key directly into Render as the secret environment variable `HUBSPOT_SERVICE_KEY`. Do not paste it into chat, source control, browser code, or logs.
4. Optionally set `HUBSPOT_PORTAL_ID` so search results include direct HubSpot record links.
5. Redeploy Omnimind, sign in, and open the integrations section.

For multi-account distribution, HubSpot requires an OAuth-based app rather than a static Service Key. The current Omnimind adapter is intentionally scoped to one HubSpot account.

## API

- `GET /api/integrations` reports whether the server-side Service Key is configured. It never returns the key.
- `GET /api/hubspot/search/contacts?q=ada&limit=15`
- `GET /api/hubspot/search/companies?q=acme&limit=15`
- `GET /api/hubspot/search/deals?q=renewal&limit=15`
- `GET /api/hubspot/search/tickets?q=login&limit=15`

Every endpoint requires an Omnimind session. Search results are limited to 50 records per request and to an explicit allowlist of properties. The adapter does not create, update, or delete HubSpot records.

## Permission boundary

Do not grant write scopes for this integration. The ChatGPT HubSpot connection is separate from the Service Key used by the deployed Omnimind service; connecting one does not provision the other.

## Official references

- [HubSpot authentication overview and Service Keys](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/overview)
- [HubSpot CRM Search API (2026-09)](https://developers.hubspot.com/docs/api-reference/latest/crm/search-the-crm)
- [HubSpot 2026-09 API reference](https://developers.hubspot.com/docs/api-reference/latest/overview)
