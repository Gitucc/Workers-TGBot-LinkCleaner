const TEXT_HEADERS = { 'content-type': 'text/plain; charset=utf-8' }
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

export function textResponse(body, status = 200) {
  return new Response(body, { status, headers: TEXT_HEADERS })
}

export function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: JSON_HEADERS,
  })
}
