const { randomBytes } = require('node:crypto')

const PAYSTACK_BASE = 'https://api.paystack.co'
const CHECKOUT_ORIGIN = 'https://checkout.paystack.com'
const PROVIDER_TIMEOUT_MS = 15000

const MAX_ITEMS = 50
const MAX_QUANTITY = 1000

const ID_PATTERN = /^(?!__.*__$)[A-Za-z0-9_-]{1,128}$/
// The HNB- prefix also rules out "." and ".." path segments in the provider URL.
const REFERENCE_PATTERN = /^HNB-[A-Za-z0-9_-]{1,196}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/
const CONTROL_CHARS_EXCEPT_WHITESPACE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

const CONFIRMED_STATUSES = new Set(['paid', 'shipped', 'delivered'])
// Paystack reports "abandoned" until the customer completes a payment, so it can still succeed.
const PENDING_TXN_STATUSES = new Set(['abandoned', 'ongoing', 'pending', 'processing', 'queued'])
const FAILED_TXN_STATUSES = new Set(['failed', 'reversed'])

/** An error whose status, code and retryable flag are safe to send to the client. */
class PaymentError extends Error {
  constructor(status, code, retryable = false) {
    super(code)
    this.name = 'PaymentError'
    this.status = status
    this.code = code
    this.retryable = retryable
  }
}

const invalidRequest = () => new PaymentError(400, 'INVALID_REQUEST')
const invalidAuth = () => new PaymentError(401, 'INVALID_AUTH')
const cartChanged = () => new PaymentError(409, 'CART_CHANGED')
const paymentMismatch = () => new PaymentError(409, 'PAYMENT_MISMATCH')
const providerError = () => new PaymentError(502, 'PROVIDER_ERROR', true)
const providerUnavailable = () => new PaymentError(503, 'PROVIDER_UNAVAILABLE', true)
const serviceUnavailable = () => new PaymentError(503, 'SERVICE_UNAVAILABLE', true)

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)

// ── Money ─────────────────────────────────────────
/** GHS price to integer pesewas, or null unless positive with at most two decimals. */
function toPesewas(price) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null
  const pesewas = Math.round(price * 100)
  if (!Number.isSafeInteger(pesewas) || pesewas / 100 !== price) return null
  return pesewas
}

/**
 * Sum of unit pesewas x quantity, or null if any line or the total is not valid.
 * Very large totals can be safe integers yet change when stored as GHS, so those are invalid too.
 */
function sumPesewas(items) {
  let total = 0
  for (const { price, quantity } of items) {
    const unit = toPesewas(price)
    if (unit === null || !Number.isSafeInteger(quantity) || quantity < 1) return null
    total += unit * quantity
    if (!Number.isSafeInteger(total)) return null
  }
  return toPesewas(total / 100) === total ? total : null
}

/** True only for a plain HTTPS Paystack checkout URL. */
function isCheckoutUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false
  const url = new URL(value)
  // A blob: URL reports the origin of its inner URL, so the protocol needs its own check.
  return url.protocol === 'https:' && url.origin === CHECKOUT_ORIGIN && !url.username && !url.password
}

// ── Input validation ──────────────────────────────
function boundedString(value, max, forbidden = CONTROL_CHARS) {
  if (typeof value !== 'string') throw invalidRequest()
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max || forbidden.test(trimmed)) throw invalidRequest()
  return trimmed
}

function parseCheckout(body) {
  if (!isObject(body)) throw invalidRequest()

  const customer = {
    customerName: boundedString(body.customerName, 120),
    email: boundedString(body.email, 254),
    phone: boundedString(body.phone, 32),
    address: boundedString(body.address, 500, CONTROL_CHARS_EXCEPT_WHITESPACE),
  }
  if (!EMAIL_PATTERN.test(customer.email)) throw invalidRequest()

  const { items, amount } = body
  if (!Number.isSafeInteger(amount) || amount < 1) throw invalidRequest()
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) throw invalidRequest()

  const seen = new Set()
  const lines = items.map(item => {
    if (!isObject(item)) throw invalidRequest()
    const { productId, quantity } = item
    if (typeof productId !== 'string' || !ID_PATTERN.test(productId) || seen.has(productId)) throw invalidRequest()
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw invalidRequest()
    seen.add(productId)
    return { productId, quantity }
  })

  return { customer, lines, amount }
}

// ── Service ───────────────────────────────────────
/**
 * @param {object} deps
 * @param {() => object} deps.getDb            Firestore instance
 * @param {(token: string) => Promise<{uid: string}>} deps.verifyIdToken
 * @param {() => unknown} deps.serverTimestamp
 * @param {{get: Function, post: Function}} deps.http  axios-compatible client
 * @param {object} [deps.env]
 * @param {(message: string, detail: string) => void} [deps.log]
 */
function createPaymentService({ getDb, verifyIdToken, serverTimestamp, http, env = process.env, log = console.error }) {
  function providerOptions() {
    const secret = env.PAYSTACK_SECRET_KEY
    if (!secret) {
      log('Payment configuration error:', 'PAYSTACK_SECRET_KEY is not set')
      throw serviceUnavailable()
    }
    return {
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      timeout: PROVIDER_TIMEOUT_MS,
    }
  }

  // Provider errors carry the secret key in their request config: log only status or code.
  function fromProviderFailure(err) {
    const status = err?.response?.status
    log('Paystack request failed:', String(status || err?.code || 'unknown'))
    return status ? providerError() : providerUnavailable()
  }

  async function runTransaction(work) {
    try {
      return await getDb().runTransaction(work)
    } catch (err) {
      if (err instanceof PaymentError) throw err
      log('Firestore transaction failed:', String(err?.code || 'unknown'))
      throw serviceUnavailable()
    }
  }

  /** A missing header means guest; anything else must be a valid Firebase bearer token. */
  async function resolveUserId(authorization) {
    if (authorization === undefined) return null
    const token = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1]
    if (!token) throw invalidAuth()

    let decoded
    try {
      decoded = await verifyIdToken(token)
    } catch (err) {
      const code = String(err?.code || 'unknown')
      log('ID token verification failed:', code)
      // Our own Firebase setup failing says nothing about the token.
      if (code.startsWith('app/') || code === 'auth/internal-error') throw serviceUnavailable()
      throw invalidAuth()
    }
    if (typeof decoded?.uid !== 'string' || !decoded.uid) throw invalidAuth()
    return decoded.uid
  }

  async function createPendingOrder({ customer, lines, amount, userId }) {
    return runTransaction(async tx => {
      const db = getDb()
      const products = db.collection('products')
      const snaps = await tx.getAll(...lines.map(({ productId }) => products.doc(productId)))

      const items = lines.map(({ productId, quantity }, i) => {
        const product = snaps[i].exists ? snaps[i].data() : null
        if (!product || typeof product.name !== 'string' || !product.name.trim()) throw cartChanged()
        if (!Number.isFinite(product.stock) || product.stock < quantity) throw cartChanged()
        return { productId, name: product.name, price: product.price, quantity }
      })

      const total = sumPesewas(items)
      if (total === null || total !== amount) throw cartChanged()

      const orderRef = db.collection('orders').doc()
      const reference = `HNB-${orderRef.id}-${randomBytes(12).toString('hex')}`
      tx.create(orderRef, {
        ...customer,
        items,
        total: total / 100,
        status: 'pending',
        paystackRef: reference,
        userId,
        createdAt: serverTimestamp(),
      })
      return { orderId: orderRef.id, reference, total }
    })
  }

  async function initialize({ authorization, body }) {
    const { customer, lines, amount } = parseCheckout(body)
    const userId = await resolveUserId(authorization)
    const options = providerOptions()

    // The order and its reference are committed before Paystack hears about them.
    const { orderId, reference, total } = await createPendingOrder({ customer, lines, amount, userId })

    let response
    try {
      response = await http.post(
        `${PAYSTACK_BASE}/transaction/initialize`,
        {
          email: customer.email,
          amount: total,
          reference,
          currency: 'GHS',
          callback_url: `${env.FRONTEND_URL || 'http://localhost:5173'}/order-success/${orderId}`,
          metadata: { orderId },
        },
        options
      )
    } catch (err) {
      throw fromProviderFailure(err)
    }

    const data = response?.data?.data
    const url = data?.authorization_url
    if (
      response?.data?.status !== true ||
      data?.reference !== reference ||
      !isCheckoutUrl(url)
    ) {
      log('Paystack request failed:', 'unexpected initialize response')
      throw providerError()
    }

    return { authorization_url: url, reference, orderId }
  }

  async function fetchTransaction(reference) {
    const options = providerOptions()
    let response
    try {
      response = await http.get(
        `${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
        options
      )
    } catch (err) {
      if (err?.response?.status === 404) throw new PaymentError(409, 'PAYMENT_NOT_FOUND')
      throw fromProviderFailure(err)
    }
    const txn = response?.data?.data
    if (response?.data?.status !== true || !isObject(txn)) {
      log('Paystack request failed:', 'unexpected verify response')
      throw providerError()
    }
    return txn
  }

  function assertSuccessful(status) {
    if (status === 'success') return
    if (PENDING_TXN_STATUSES.has(status)) throw new PaymentError(409, 'PAYMENT_PENDING', true)
    if (FAILED_TXN_STATUSES.has(status)) throw new PaymentError(409, 'PAYMENT_FAILED')
    log('Paystack request failed:', 'unknown transaction status')
    throw providerError()
  }

  async function verify({ reference, orderId }) {
    if (typeof reference !== 'string' || !REFERENCE_PATTERN.test(reference)) throw invalidRequest()
    if (typeof orderId !== 'string' || !ID_PATTERN.test(orderId)) throw invalidRequest()

    const txn = await fetchTransaction(reference)
    if (txn.reference !== reference || txn.metadata?.orderId !== orderId) throw paymentMismatch()
    assertSuccessful(txn.status)
    if (txn.currency !== 'GHS' || !Number.isSafeInteger(txn.amount)) throw paymentMismatch()

    return runTransaction(async tx => {
      const orderRef = getDb().collection('orders').doc(orderId)
      const snap = await tx.get(orderRef)
      const order = snap.exists ? snap.data() : null

      if (!order || order.paystackRef !== reference) throw paymentMismatch()
      if (!Array.isArray(order.items) || order.items.length === 0 || !order.items.every(isObject)) throw paymentMismatch()
      if (typeof order.total !== 'number' || Math.round(order.total * 100) !== txn.amount) throw paymentMismatch()
      if (sumPesewas(order.items) !== txn.amount) throw paymentMismatch()

      if (order.status === 'pending') {
        tx.update(orderRef, { status: 'paid' })
      } else if (!CONFIRMED_STATUSES.has(order.status)) {
        throw paymentMismatch()
      }

      // Receipt only: customer details stay on the private order.
      return {
        verified: true,
        orderId,
        reference,
        order: {
          items: order.items.map(({ productId, name, price, quantity }) => ({ productId, name, price, quantity })),
          total: order.total,
        },
      }
    })
  }

  return { initialize, verify }
}

module.exports = { createPaymentService, PaymentError, toPesewas }
