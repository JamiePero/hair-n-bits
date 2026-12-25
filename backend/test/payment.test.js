const test = require('node:test')
const assert = require('node:assert/strict')
const { createPaymentService, toPesewas } = require('../src/payments')

// ── Fakes ─────────────────────────────────────────
const SECRET = 'sk_test_do_not_leak'
const PRODUCTS = {
  wig: { name: 'Curly Bob Wig', price: 19.99, stock: 5 },
  cap: { name: 'Mesh Wig Cap', price: 30.5, stock: 40 },
  beads: { name: 'Waist Beads', price: 60, stock: 3 },
}

/** In-memory Firestore: transaction writes apply only if the callback resolves. */
function fakeDb(state, events) {
  let nextId = 1
  const collection = name => ({
    doc: (id = `order${nextId++}`) => ({ id, name }),
  })
  const read = ({ id, name }) => {
    const data = state[name][id]
    return { id, exists: data !== undefined, data: () => structuredClone(data) }
  }
  return {
    collection,
    async runTransaction(work) {
      if (state.dbError) throw state.dbError
      const writes = []
      const result = await work({
        get: async ref => read(ref),
        getAll: async (...refs) => refs.map(read),
        create: (ref, data) => writes.push(() => {
          assert.equal(state[ref.name][ref.id], undefined)
          state[ref.name][ref.id] = data
          events.push('order-created')
        }),
        update: (ref, data) => writes.push(() => {
          Object.assign(state[ref.name][ref.id], data)
          events.push('order-updated')
        }),
      })
      writes.forEach(write => write())
      return result
    },
  }
}

function setup(overrides = {}) {
  const state = { products: structuredClone(PRODUCTS), orders: {}, dbError: null }
  const events = []
  const logs = []
  const posts = []
  const gets = []
  const db = fakeDb(state, events)
  const provider = {
    initialize: payload => ({
      status: true,
      data: { authorization_url: 'https://checkout.paystack.com/abc123', reference: payload.reference },
    }),
    verify: () => { throw new Error('provider.verify not set') },
  }
  const services = {
    getDb: () => db,
    verifyIdToken: async token => {
      events.push('token-verified')
      if (token !== 'good-token') throw Object.assign(new Error('bad'), { code: 'auth/argument-error' })
      return { uid: 'user-1' }
    },
    serverTimestamp: () => 'SERVER_TIME',
    http: {
      post: async (url, payload, options) => {
        events.push('provider-initialize')
        posts.push({ url, payload, options })
        return { data: provider.initialize(payload) }
      },
      get: async (url, options) => {
        events.push('provider-verify')
        gets.push({ url, options })
        return { data: provider.verify(url) }
      },
    },
    env: { PAYSTACK_SECRET_KEY: SECRET, FRONTEND_URL: 'https://shop.example' },
    log: (...args) => logs.push(args.join(' ')),
    ...overrides,
  }
  return { state, events, logs, posts, gets, provider, services, payments: createPaymentService(services) }
}

const checkout = (changes = {}) => ({
  customerName: 'Test Shopper',
  email: 'shopper@example.com',
  phone: '+233 20 000 0000',
  address: '1 Test Street\nAccra',
  items: [{ productId: 'wig', quantity: 3 }, { productId: 'cap', quantity: 1 }],
  amount: 9047, // 3 x 19.99 + 30.50
  ...changes,
})

const failsWith = (status, code, retryable = false) => err => {
  assert.deepEqual(
    { status: err.status, code: err.code, retryable: err.retryable },
    { status, code, retryable }
  )
  return true
}

/** Initializes an order and lets the fake provider report it as paid, with changes. */
async function paidOrder(ctx, txnChanges = {}, body = checkout()) {
  const { orderId, reference } = await ctx.payments.initialize({ body })
  ctx.provider.verify = () => ({
    status: true,
    data: { status: 'success', reference, amount: body.amount, currency: 'GHS', metadata: { orderId }, ...txnChanges },
  })
  ctx.events.length = 0
  return { orderId, reference }
}

// ── Money ─────────────────────────────────────────
test('prices convert to exact pesewas or are rejected', () => {
  assert.equal(toPesewas(19.99), 1999)
  assert.equal(toPesewas(1.15), 115)
  assert.equal(toPesewas(450), 45000)
  for (const bad of [0, -1, 1.005, 19.999, NaN, Infinity, 1e20, '20', null, undefined]) {
    assert.equal(toPesewas(bad), null, String(bad))
  }
})

// ── Initialize ────────────────────────────────────
test('guest initialize stores a server-priced pending order before calling Paystack', async () => {
  const ctx = setup()
  const body = checkout({
    items: [{ productId: 'wig', quantity: 3, price: 0.01, name: 'Hacked' }, { productId: 'cap', quantity: 1 }],
    userId: 'someone-else',
    status: 'paid',
  })
  const result = await ctx.payments.initialize({ body })

  assert.deepEqual(Object.keys(result).sort(), ['authorization_url', 'orderId', 'reference'])
  assert.deepEqual(ctx.events, ['order-created', 'provider-initialize'])
  assert.deepEqual(ctx.state.orders[result.orderId], {
    customerName: 'Test Shopper',
    email: 'shopper@example.com',
    phone: '+233 20 000 0000',
    address: '1 Test Street\nAccra',
    items: [
      { productId: 'wig', name: 'Curly Bob Wig', price: 19.99, quantity: 3 },
      { productId: 'cap', name: 'Mesh Wig Cap', price: 30.5, quantity: 1 },
    ],
    total: 90.47,
    status: 'pending',
    paystackRef: result.reference,
    userId: null,
    createdAt: 'SERVER_TIME',
  })
  assert.equal(ctx.posts[0].url, 'https://api.paystack.co/transaction/initialize')
  assert.deepEqual(ctx.posts[0].payload, {
    email: 'shopper@example.com',
    amount: 9047,
    reference: result.reference,
    currency: 'GHS',
    callback_url: `https://shop.example/order-success/${result.orderId}`,
    metadata: { orderId: result.orderId },
  })
  assert.equal(ctx.posts[0].options.headers.Authorization, `Bearer ${SECRET}`)
  assert.ok(ctx.posts[0].options.timeout > 0)
})

test('account initialize records the verified user id', async () => {
  const ctx = setup()
  const { orderId } = await ctx.payments.initialize({ authorization: 'Bearer good-token', body: checkout() })
  assert.equal(ctx.state.orders[orderId].userId, 'user-1')
  assert.deepEqual(ctx.events, ['token-verified', 'order-created', 'provider-initialize'])
})

test('any present but invalid credential is 401 before writes or provider calls', async () => {
  for (const authorization of ['', 'Bearer', 'Bearer ', 'Basic abc', 'good-token', 'Bearer a b', 'Bearer rejected']) {
    const ctx = setup()
    await assert.rejects(ctx.payments.initialize({ authorization, body: checkout() }), failsWith(401, 'INVALID_AUTH'))
    assert.deepEqual(ctx.state.orders, {}, authorization)
    assert.equal(ctx.posts.length, 0, authorization)
  }
  const noUid = setup({ verifyIdToken: async () => ({}) })
  await assert.rejects(
    noUid.payments.initialize({ authorization: 'Bearer x', body: checkout() }),
    failsWith(401, 'INVALID_AUTH')
  )
})

test('a Firebase setup failure is a retryable 503, never a guest order', async () => {
  const ctx = setup({
    verifyIdToken: async () => { throw Object.assign(new Error('x'), { code: 'app/not-configured' }) },
  })
  await assert.rejects(
    ctx.payments.initialize({ authorization: 'Bearer good-token', body: checkout() }),
    failsWith(503, 'SERVICE_UNAVAILABLE', true)
  )
  assert.deepEqual(ctx.state.orders, {})
})

test('invalid initialize input is 400 with no side effects', async () => {
  const line = { productId: 'wig', quantity: 1 }
  const cases = {
    'no body': undefined,
    'array body': [],
    'missing name': checkout({ customerName: undefined }),
    'blank name': checkout({ customerName: '   ' }),
    'long name': checkout({ customerName: 'a'.repeat(121) }),
    'control character': checkout({ customerName: 'a\u0000b' }),
    'bad email': checkout({ email: 'nope' }),
    'object email': checkout({ email: { a: 1 } }),
    'long phone': checkout({ phone: '1'.repeat(33) }),
    'long address': checkout({ address: 'a'.repeat(501) }),
    'no items': checkout({ items: [] }),
    'items not array': checkout({ items: { 0: line } }),
    'too many items': checkout({ items: Array.from({ length: 51 }, (_, i) => ({ productId: `p${i}`, quantity: 1 })) }),
    'null item': checkout({ items: [null] }),
    'path in id': checkout({ items: [{ productId: 'a/b', quantity: 1 }] }),
    'reserved id': checkout({ items: [{ productId: '__x__', quantity: 1 }] }),
    'duplicate id': checkout({ items: [line, line] }),
    'zero quantity': checkout({ items: [{ productId: 'wig', quantity: 0 }] }),
    'fractional quantity': checkout({ items: [{ productId: 'wig', quantity: 1.5 }] }),
    'string quantity': checkout({ items: [{ productId: 'wig', quantity: '1' }] }),
    'huge quantity': checkout({ items: [{ productId: 'wig', quantity: 1001 }] }),
    'fractional amount': checkout({ amount: 9047.5 }),
    'string amount': checkout({ amount: '9047' }),
    'zero amount': checkout({ amount: 0 }),
    'unsafe amount': checkout({ amount: Number.MAX_SAFE_INTEGER + 1 }),
  }
  for (const [name, body] of Object.entries(cases)) {
    const ctx = setup()
    await assert.rejects(ctx.payments.initialize({ body }), failsWith(400, 'INVALID_REQUEST'), name)
    assert.deepEqual(ctx.events, [], name)
  }
})

test('missing, unavailable or badly priced products are CART_CHANGED with no order', async () => {
  const cases = {
    missing: products => { delete products.wig },
    'insufficient stock': products => { products.wig.stock = 2 },
    'no stock field': products => { delete products.wig.stock },
    'price changed': products => { products.wig.price = 21 },
    'three decimals': products => { products.wig.price = 19.999 },
    'string price': products => { products.wig.price = '19.99' },
    'no name': products => { delete products.wig.name },
    'blank name': products => { products.wig.name = ' \t ' },
  }
  for (const [name, change] of Object.entries(cases)) {
    const ctx = setup()
    change(ctx.state.products)
    await assert.rejects(ctx.payments.initialize({ body: checkout() }), failsWith(409, 'CART_CHANGED'), name)
    assert.deepEqual(ctx.events, [], name)
  }
})

test('a safe integer total that cannot round-trip through GHS creates no order', async () => {
  const amount = 9007199254740990
  const price = 9007199254740.99
  assert.ok(Number.isSafeInteger(amount))
  assert.equal(toPesewas(price) * 10, amount) // the line itself is valid and matches the request
  assert.notEqual(Math.round((amount / 100) * 100), amount)

  const ctx = setup()
  ctx.state.products.wig = { name: 'Huge', price, stock: 10 }
  await assert.rejects(
    ctx.payments.initialize({ body: checkout({ items: [{ productId: 'wig', quantity: 10 }], amount }) }),
    failsWith(409, 'CART_CHANGED')
  )
  assert.deepEqual(ctx.state.orders, {})
  assert.deepEqual(ctx.events, [])
})

test('only a plain HTTPS Paystack checkout URL is returned', async () => {
  const urls = [
    'blob:https://checkout.paystack.com/abc123',
    'https://user@checkout.paystack.com/abc123',
    'https://user:pass@checkout.paystack.com/abc123',
    'https://:pass@checkout.paystack.com/abc123',
    'https://checkout.paystack.com@evil.example/abc123',
    'https://checkout.paystack.com.evil.example/abc123',
    'https://checkout.paystack.com:8443/abc123',
    'http://checkout.paystack.com/abc123',
    'javascript:alert(1)',
    'not a url',
    undefined,
  ]
  for (const authorization_url of urls) {
    const ctx = setup()
    ctx.provider.initialize = ({ reference }) => ({ status: true, data: { authorization_url, reference } })
    await assert.rejects(
      ctx.payments.initialize({ body: checkout() }),
      failsWith(502, 'PROVIDER_ERROR', true),
      String(authorization_url)
    )
  }
})

test('a changed total is rejected, then a corrected retry succeeds', async () => {
  const ctx = setup()
  ctx.state.products.wig.price = 21
  await assert.rejects(ctx.payments.initialize({ body: checkout() }), failsWith(409, 'CART_CHANGED'))
  const { orderId } = await ctx.payments.initialize({ body: checkout({ amount: 9350 }) })
  assert.equal(ctx.state.orders[orderId].total, 93.5)
  assert.equal(ctx.posts.length, 1)
})

test('provider and database failures on initialize are retryable and leak nothing', async () => {
  const httpFailure = Object.assign(new Error(`failed with ${SECRET}`), {
    response: { status: 401, data: { message: 'Invalid key' } },
    config: { headers: { Authorization: SECRET } },
  })
  const timeout = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })
  const cases = [
    [() => { throw httpFailure }, 502, 'PROVIDER_ERROR'],
    [() => { throw timeout }, 503, 'PROVIDER_UNAVAILABLE'],
    [() => ({ status: false }), 502, 'PROVIDER_ERROR'],
    [() => null, 502, 'PROVIDER_ERROR'],
    [() => ({ status: true, data: { reference: 'other', authorization_url: 'https://checkout.paystack.com/a' } }), 502, 'PROVIDER_ERROR'],
    [p => ({ status: true, data: { reference: p.reference, authorization_url: 'https://evil.example/a' } }), 502, 'PROVIDER_ERROR'],
    [p => ({ status: true, data: { reference: p.reference, authorization_url: 'http://checkout.paystack.com/a' } }), 502, 'PROVIDER_ERROR'],
  ]
  for (const [initialize, status, code] of cases) {
    const ctx = setup()
    ctx.provider.initialize = initialize
    await assert.rejects(ctx.payments.initialize({ body: checkout() }), failsWith(status, code, true))
    assert.ok(!ctx.logs.join('\n').includes(SECRET))
    assert.deepEqual(Object.values(ctx.state.orders).map(o => o.status), ['pending'])
  }

  const dbDown = setup()
  dbDown.state.dbError = new Error('unavailable')
  await assert.rejects(dbDown.payments.initialize({ body: checkout() }), failsWith(503, 'SERVICE_UNAVAILABLE', true))
  assert.equal(dbDown.posts.length, 0)

  const noSecret = setup({ env: {} })
  await assert.rejects(noSecret.payments.initialize({ body: checkout() }), failsWith(503, 'SERVICE_UNAVAILABLE', true))
  assert.deepEqual(noSecret.state.orders, {})
})

// ── Verify ────────────────────────────────────────
test('verify marks a pending order paid and returns a receipt without personal data', async () => {
  const ctx = setup()
  const { orderId, reference } = await paidOrder(ctx)
  const result = await ctx.payments.verify({ reference, orderId })

  assert.deepEqual(result, {
    verified: true,
    orderId,
    reference,
    order: {
      items: [
        { productId: 'wig', name: 'Curly Bob Wig', price: 19.99, quantity: 3 },
        { productId: 'cap', name: 'Mesh Wig Cap', price: 30.5, quantity: 1 },
      ],
      total: 90.47,
    },
  })
  assert.equal(ctx.state.orders[orderId].status, 'paid')
  assert.equal(ctx.state.orders[orderId].address, '1 Test Street\nAccra')
  assert.equal(ctx.gets[0].url, `https://api.paystack.co/transaction/verify/${reference}`)
  assert.ok(ctx.gets[0].options.timeout > 0)
})

test('replays confirm without writing or regressing fulfilment', async () => {
  for (const status of ['paid', 'shipped', 'delivered']) {
    const ctx = setup()
    const ids = await paidOrder(ctx)
    ctx.state.orders[ids.orderId].status = status
    assert.equal((await ctx.payments.verify(ids)).verified, true)
    assert.equal(ctx.state.orders[ids.orderId].status, status)
    assert.deepEqual(ctx.events, ['provider-verify'])
  }
})

test('provider data that does not match the order fails closed', async () => {
  const cases = {
    reference: { reference: 'HNB-other-1' },
    'order id': { metadata: { orderId: 'other' } },
    'no metadata': { metadata: '' },
    currency: { currency: 'NGN' },
    'lower amount': { amount: 9046 },
    'higher amount': { amount: 9048 },
    'string amount': { amount: '9047' },
  }
  for (const [name, changes] of Object.entries(cases)) {
    const ctx = setup()
    const ids = await paidOrder(ctx, changes)
    await assert.rejects(ctx.payments.verify(ids), failsWith(409, 'PAYMENT_MISMATCH'), name)
    assert.equal(ctx.state.orders[ids.orderId].status, 'pending', name)
  }
})

test('stored order data that does not match the payment fails closed', async () => {
  const cases = {
    'other reference': order => { order.paystackRef = 'HNB-other-1' },
    'empty reference': order => { order.paystackRef = '' },
    'other total': order => { order.total = 1 },
    'missing total': order => { delete order.total },
    'edited line': order => { order.items[0].quantity = 9 },
    'no items': order => { order.items = [] },
    'null item': order => { order.items = [null] },
    'unknown status': order => { order.status = 'cancelled' },
  }
  for (const [name, change] of Object.entries(cases)) {
    const ctx = setup()
    const ids = await paidOrder(ctx)
    change(ctx.state.orders[ids.orderId])
    await assert.rejects(ctx.payments.verify(ids), failsWith(409, 'PAYMENT_MISMATCH'), name)
    assert.ok(!ctx.events.includes('order-updated'), name)
  }

  const gone = setup()
  const ids = await paidOrder(gone)
  delete gone.state.orders[ids.orderId]
  await assert.rejects(gone.payments.verify(ids), failsWith(409, 'PAYMENT_MISMATCH'))
})

test('one order cannot be confirmed with another order\'s payment', async () => {
  const ctx = setup()
  const victim = await ctx.payments.initialize({ body: checkout() })
  const paid = await paidOrder(ctx)
  await assert.rejects(
    ctx.payments.verify({ reference: paid.reference, orderId: victim.orderId }),
    failsWith(409, 'PAYMENT_MISMATCH')
  )
  assert.equal(ctx.state.orders[victim.orderId].status, 'pending')
})

test('unfinished, failed and unknown payments never confirm', async () => {
  const cases = [
    ...['abandoned', 'ongoing', 'pending', 'processing', 'queued'].map(s => [s, 409, 'PAYMENT_PENDING', true]),
    ['failed', 409, 'PAYMENT_FAILED', false],
    ['reversed', 409, 'PAYMENT_FAILED', false],
    ['mystery', 502, 'PROVIDER_ERROR', true],
    [undefined, 502, 'PROVIDER_ERROR', true],
  ]
  for (const [status, ...expected] of cases) {
    const ctx = setup()
    const ids = await paidOrder(ctx, { status })
    await assert.rejects(ctx.payments.verify(ids), failsWith(...expected))
    assert.equal(ctx.state.orders[ids.orderId].status, 'pending')
  }
})

test('invalid verify input is 400 before the provider is called', async () => {
  const ctx = setup()
  const cases = [
    { reference: 'HNB-a-1' },
    { reference: 'HNB-a-1', orderId: '' },
    { reference: 'HNB-a-1', orderId: ['a', 'b'] },
    { reference: 'HNB-a-1', orderId: 'a/b' },
    { reference: '..', orderId: 'a' },
    { reference: 'HNB-../x', orderId: 'a' },
    { reference: `HNB-${'a'.repeat(197)}`, orderId: 'a' },
  ]
  for (const input of cases) {
    await assert.rejects(ctx.payments.verify(input), failsWith(400, 'INVALID_REQUEST'))
  }
  assert.equal(ctx.gets.length, 0)
})

test('upstream failures on verify are retryable, an unknown reference is not', async () => {
  const httpError = status => Object.assign(new Error(SECRET), { response: { status } })
  const cases = [
    [() => { throw httpError(500) }, 502, 'PROVIDER_ERROR', true],
    [() => { throw Object.assign(new Error(SECRET), { code: 'ETIMEDOUT' }) }, 503, 'PROVIDER_UNAVAILABLE', true],
    [() => ({ status: false }), 502, 'PROVIDER_ERROR', true],
    [() => { throw httpError(404) }, 409, 'PAYMENT_NOT_FOUND', false],
  ]
  for (const [verify, ...expected] of cases) {
    const ctx = setup()
    const ids = await paidOrder(ctx)
    ctx.provider.verify = verify
    await assert.rejects(ctx.payments.verify(ids), failsWith(...expected))
    assert.ok(!ctx.logs.join('\n').includes(SECRET))
  }

  const dbDown = setup()
  const ids = await paidOrder(dbDown)
  dbDown.state.dbError = new Error('unavailable')
  await assert.rejects(dbDown.payments.verify(ids), failsWith(503, 'SERVICE_UNAVAILABLE', true))
})

// ── HTTP contract (real Express, fake services) ───
async function serve(t, ctx) {
  const server = require('../src/app')(ctx.services).listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  const base = `http://127.0.0.1:${server.address().port}`
  return async (path, options) => {
    const res = await fetch(base + path, options)
    assert.equal(res.headers.get('cache-control'), 'no-store', path)
    return { status: res.status, body: await res.json() }
  }
}

const post = (body, headers = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

test('HTTP: guest and account checkouts initialize then verify', async t => {
  for (const headers of [{}, { Authorization: 'Bearer good-token' }]) {
    const ctx = setup()
    const request = await serve(t, ctx)
    const init = await request('/api/paystack/initialize', post(checkout(), headers))
    assert.equal(init.status, 200)
    const { orderId, reference } = init.body
    assert.equal(ctx.state.orders[orderId].userId, headers.Authorization ? 'user-1' : null)

    ctx.provider.verify = () => ({
      status: true,
      data: { status: 'success', reference, amount: 9047, currency: 'GHS', metadata: { orderId } },
    })
    const verified = await request(`/api/paystack/verify/${reference}?orderId=${orderId}`)
    assert.equal(verified.status, 200)
    assert.equal(verified.body.verified, true)
    assert.equal(verified.body.order.total, 90.47)
    assert.deepEqual(Object.keys(verified.body).sort(), ['order', 'orderId', 'reference', 'verified'])
    assert.ok(!/shopper|Accra|\+233/i.test(JSON.stringify(verified.body)))
  }
})

test('HTTP: every error is JSON {verified, code, retryable} with no-store', async t => {
  const ctx = setup()
  const request = await serve(t, ctx)
  const init = '/api/paystack/initialize'
  const cases = [
    [init, post('{bad json'), 400, 'INVALID_REQUEST', false],
    [init, post({}), 400, 'INVALID_REQUEST', false],
    [init, post(checkout({ address: 'a'.repeat(200000) })), 400, 'INVALID_REQUEST', false],
    [init, post(checkout(), { Authorization: 'Bearer rejected' }), 401, 'INVALID_AUTH', false],
    [init, post(checkout({ amount: 1 })), 409, 'CART_CHANGED', false],
    ['/api/paystack/verify/HNB-a-1', undefined, 400, 'INVALID_REQUEST', false],
    ['/api/paystack/verify/HNB-a-1?orderId=a&orderId=b', undefined, 400, 'INVALID_REQUEST', false],
    ['/api/paystack/verify/%E0%A4%A?orderId=a', undefined, 400, 'INVALID_REQUEST', false],
    ['/api/paystack/verify/HNB-a-1?orderId=a', undefined, 503, 'PROVIDER_UNAVAILABLE', true],
    ['/api/unknown', undefined, 404, 'NOT_FOUND', false],
  ]
  for (const [path, options, status, code, retryable] of cases) {
    const res = await request(path, options)
    assert.equal(res.status, status, path)
    assert.deepEqual(res.body, { verified: false, code, retryable }, path)
  }
  assert.deepEqual(ctx.state.orders, {})
})
