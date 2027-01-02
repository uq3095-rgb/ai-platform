const API_BASE = "https://api.hubapi.com";
const OBJECTS = Object.freeze({
  contacts: { typeId: "0-1", properties: ["email", "firstname", "lastname", "company", "lifecyclestage"] },
  companies: { typeId: "0-2", properties: ["name", "domain", "city", "industry"] },
  deals: { typeId: "0-3", properties: ["dealname", "dealstage", "amount", "deal_currency_code", "closedate"] },
  tickets: { typeId: "0-5", properties: ["subject", "hs_pipeline_stage", "hs_ticket_priority", "content"] }
});

export function hubSpotStatus() {
  return {
    configured: Boolean(process.env.HUBSPOT_SERVICE_KEY),
    readOnly: true,
    portalConfigured: Boolean(process.env.HUBSPOT_PORTAL_ID),
    supportedObjects: Object.keys(OBJECTS)
  };
}

export async function searchHubSpotRecords({ objectType, query = "", limit = 15 } = {}) {
  const token = process.env.HUBSPOT_SERVICE_KEY;
  if (!token) throw Object.assign(new Error("HubSpot is not configured on the server"), { status: 503 });
  const type = String(objectType || "").toLowerCase();
  const schema = OBJECTS[type];
  if (!schema) throw Object.assign(new Error("Unsupported HubSpot object type"), { status: 400 });
  const q = String(query || "").trim();
  if (q.length > 200) throw Object.assign(new Error("Search query is too long"), { status: 400 });
  const count = Number(limit);
  if (!Number.isInteger(count) || count < 1 || count > 50) {
    throw Object.assign(new Error("Limit must be an integer between 1 and 50"), { status: 400 });
  }

  const body = { limit: count, properties: schema.properties };
  if (q) body.query = q;
  let response;
  try {
    response = await fetch(`${API_BASE}/crm/objects/2026-09/${type}/search`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Object.assign(new Error("HubSpot could not be reached"), { status: 502 });
  }

  if (!response.ok) {
    const status = response.status === 401 || response.status === 403 ? 503 : 502;
    throw Object.assign(new Error(status === 503
      ? "HubSpot credentials are invalid or lack the required read scopes"
      : "HubSpot CRM request failed"), { status });
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw Object.assign(new Error("HubSpot returned an invalid response"), { status: 502 });
  }

  const portalId = String(process.env.HUBSPOT_PORTAL_ID || "").trim();
  const results = Array.isArray(payload.results) ? payload.results.map(record => ({
    id: String(record.id),
    properties: Object.fromEntries(schema.properties
      .filter(key => record.properties?.[key] !== undefined && record.properties?.[key] !== null)
      .map(key => [key, String(record.properties[key])])),
    url: portalId
      ? `https://app.hubspot.com/contacts/${encodeURIComponent(portalId)}/record/${schema.typeId}/${encodeURIComponent(record.id)}?utm_source=omnimind&utm_medium=crm_integration`
      : null
  })) : [];

  return { objectType: type, total: Number(payload.total || results.length), results };
}
