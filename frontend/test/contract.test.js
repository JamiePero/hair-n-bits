import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import createApp from '../../backend/src/app.js'
import { initialize, verify, updateCart, consumeCheckout } from '../src/payment.js'

test('browser checkout to Express and back, including updated prices and repeated confirmation', async t => {
  let order, txn, status = 'pending'
  const products = [{ name: 'Cap', price: 19.99, stock: 5 }, { name: 'Beads', price: 1.15, stock: 3 }]
  let nextOrder = 0
  const db = {
    collection: () => ({ doc: (id = 'order' + (++nextOrder)) => ({ id }) }),
    runTransaction: callback => callback({
      getAll: () => products.map(p => ({ exists: true, data: () => p })),
      create: (_, value) => { order = value },
      get: () => ({ exists: true, data: () => order }),
      update: (_, patch) => Object.assign(order, patch)
    })
  }
  const server = createApp({
    env: { PAYSTACK_SECRET_KEY: 'fake' }, getDb: () => db, serverTimestamp: () => 0,
    verifyIdToken: async token => ({ uid: token === 'sample' ? 'account' : null }),
    http: {
      post: async (_, data) => {
        txn = data
        return { data: { status: true, data: { reference: data.reference, authorization_url: 'https://checkout.paystack.com/test' } } }
      },
      get: async () => ({ data: { status: true, data: { ...txn, status } } })
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const send = globalThis.fetch
  t.mock.method(globalThis, 'fetch', (url, init) =>
    send('http://127.0.0.1:' + server.address().port + url.slice(url.indexOf('/api/')), init))
  const data = new Map()
  const storage = { setItem: data.set.bind(data), getItem: data.get.bind(data), removeItem: data.delete.bind(data) }
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: storage, configurable: true })
  const form = { customerName: 'Test', email: 'test@example.org', phone: '0200000000', address: 'Test address' }
  const cart = products.map((p, i) => ({ ...p, id: 'p' + i, quantity: 2, price: 1 }))
  assert.equal(await initialize(form, cart), null)
  assert.equal(order, undefined)
  const { items } = updateCart(cart, products)
  storage.setItem('hnb_cart', JSON.stringify(items))
  await initialize(form, items)
  assert.equal(order.userId, null)
  assert.deepEqual(await verify('order1', txn.reference), { retry: true })
  status = 'success'
  assert.ok((await verify('order1', txn.reference)).order)
  assert.equal(await initialize(form, items, { getIdToken: async () => 'sample' }), 'https://checkout.paystack.com/test')
  assert.equal(order.userId, 'account')
  assert.equal(txn.amount, 4228)
  const ref = txn.reference
  assert.equal((await verify('other', ref)).order, undefined)
  assert.equal(order.status, 'pending')
  const result = await verify('order2', ref)
  assert.equal(result.order.total, 42.28)
  assert.equal(order.status, 'paid')
  assert.ok(consumeCheckout('order2', ref, items, result.order))
  order.status = 'shipped'
  assert.deepEqual(await verify('order2', ref), result)
  assert.equal(order.status, 'shipped')
  assert.equal(consumeCheckout('order2', ref, items, result.order), false)
})
