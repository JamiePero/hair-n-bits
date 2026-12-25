const api = (import.meta.env?.VITE_RAILWAY_BACKEND_URL || 'http://localhost:3000').replace(/\/$/, '') + '/api/paystack'
const marker = 'hnb_checkout'
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)

function units(price) {
  const cents = Math.round(price * 100)
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents / 100 !== price) throw Error('Invalid price')
  return cents
}

function validPrice(price) {
  try { units(price); return true } catch { return false }
}

export function restoreCart(items) {
  if (!Array.isArray(items)) return []
  return items.filter(i => typeof i?.id === 'string' && i.id && typeof i.name === 'string' &&
    validPrice(i.price) && Number.isSafeInteger(i.quantity) && i.quantity > 0)
}

export function payload(form, cart) {
  let amount = 0
  const items = cart.map(({ id, price, quantity }) => {
    if (!id || !Number.isSafeInteger(quantity) || quantity <= 0) throw Error('Invalid cart')
    amount += units(price) * quantity
    return { productId: id, quantity }
  })
  if (!amount || !Number.isSafeInteger(amount) || Math.round(amount / 100 * 100) !== amount) throw Error('Invalid total')
  return { ...form, items, amount }
}

export function cartKey(cart) {
  return JSON.stringify(cart.map(({ id, price, quantity }) => [id, price, quantity]))
}

export function updateCart(cart, products) {
  const changes = []
  const items = []
  cart.forEach((item, i) => {
    const product = products[i]
    if (!product || !validPrice(product.price) || !product.name?.trim?.() || !Number.isSafeInteger(product.stock) || product.stock < 1) {
      changes.push(item.name + ' is unavailable and will be removed.')
      return
    }
    const quantity = Math.min(item.quantity, product.stock)
    if (item.price !== product.price || quantity !== item.quantity) {
      changes.push(item.name + ' → ' + quantity + ' × ₵' + product.price.toFixed(2))
    }
    items.push({ ...item, price: product.price, quantity, stock: product.stock })
  })
  return { items, changes, key: cartKey(cart) }
}

export async function initialize(form, cart, user) {
  if (cart.some(item => !validPrice(item.price))) return null
  const headers = { 'Content-Type': 'application/json' }
  if (user) headers.Authorization = 'Bearer ' + await user.getIdToken()
  const res = await fetch(api + '/initialize', {
    method: 'POST', headers, body: JSON.stringify(payload(form, cart)), signal: AbortSignal.timeout(25000)
  })
  const data = await res.json()
  if (res.status === 409 && data.code === 'CART_CHANGED') return null
  const { orderId, reference, authorization_url } = data
  if (!res.ok || !validId(orderId) || !validId(reference)) throw Error('Checkout unavailable')
  const url = new URL(authorization_url)
  if (url.protocol !== 'https:' || url.origin !== 'https://checkout.paystack.com' || url.username || url.password) throw Error('Invalid destination')
  try { sessionStorage.setItem(marker, JSON.stringify([orderId, reference, cartKey(cart)])) } catch {}
  return url.href
}

export function consumeCheckout(id, ref, items, receipt) {
  try {
    const key = cartKey(items)
    const [savedId, savedRef, savedCart] = JSON.parse(sessionStorage.getItem(marker))
    if (savedId !== id || savedRef !== ref) return false
    sessionStorage.removeItem(marker)
    return key === savedCart && cartKey(receipt.items.map(line => ({ ...line, id: line.productId }))) === key &&
      cartKey(JSON.parse(localStorage.getItem('hnb_cart'))) === key
  } catch { return false }
}

export async function verify(orderId, reference, signal) {
  if (!validId(orderId) || !validId(reference)) return { retry: false }
  const res = await fetch(api + '/verify/' + reference + '?orderId=' + orderId, { signal, cache: 'no-store' })
  const data = await res.json()
  if (res.status !== 200) return { retry: data.retryable === true || res.status >= 500 }
  const { order } = data
  if (data.verified !== true || data.orderId !== orderId || data.reference !== reference ||
      !Array.isArray(order?.items) || !order.items.length ||
      !order.items.every(i => typeof i?.name === 'string' && i.name.trim() && typeof i.productId === 'string')) {
    return { retry: false }
  }
  const lines = order.items.map(i => ({ ...i, id: i.productId }))
  if (payload({}, lines).amount !== units(order.total)) return { retry: false }
  return { order }
}
