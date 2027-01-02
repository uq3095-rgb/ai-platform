# HubSpot CRM integration (read-only)

Omnimind exposes a server-side, read-only HubSpot CRM search adapter for contacts, companies, deals, and tickets.

## Configure

1. In HubSpot, create a Private App dedicated to Omnimind.
2. Grant only the CRM object read scopes required for the records you want to search:
   - `crm.objects.contacts.read`
   - `crm.objects.companies.read`
   - `crm.objects.deals.read`
   - `crm.objects.tickets.read`
3. Copy the private app access token directly into Render as the secret environment variable `HUBSPOT_ACCESS_TOKEN`. Do not paste it into chat, source control, browser code, or logs.
4. Optionally set `HUBSPOT_PORTAL_ID` so search results include direct HubSpot record links.
5. Redeploy Omnimind, sign in, and open the integrations section.

## API

- `GET /api/integrations` reports whether the server-side token is configured. It never returns the token.
- `GET /api/hubspot/search/contacts?q=ada&limit=15`
- `GET /api/hubspot/search/companies?q=acme&limit=15`
- `GET /api/hubspot/search/deals?q=renewal&limit=15`
- `GET /api/hubspot/search/tickets?q=login&limit=15`

Every endpoint requires an Omnimind session. Search results are limited to 50 records per request and to an explicit allowlist of properties. The adapter does not create, update, or delete HubSpot records.

## Permission boundary

The current adapter is read-only by design. Do not grant write scopes for this integration. The ChatGPT HubSpot connection is separate from the HubSpot Private App token used by the deployed Omnimind service; connecting one does not provision the other.
