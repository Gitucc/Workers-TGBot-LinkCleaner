import { textResponse } from './respond.js'

export function isAuthorized(request, key) {
  if (!key) return false
  return request.headers.get('X-Admin-Key') === key
}

export function unauthorized() {
  return textResponse('Unauthorized\n', 401)
}
