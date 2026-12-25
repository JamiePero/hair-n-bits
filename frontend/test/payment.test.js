import { test } from 'node:test'
import assert from 'node:assert/strict'
import { restoreCart, payload, initialize, updateCart, verify, consumeCheckout } from '../src/payment.js'

const cart = [{ id: 'a', name: 'Cap', quantity: 2, price: 19.99 }, { id: 'b', name: 'Beads', quantity: 1, price: 0.1 }]
const orderId = 'sample'
const reference = 'HNB-sample-123'
const receipt = {
  verified: true, orderId, reference,
  order: { total: 40.08, items: cart.map(({ id, ...line }) => ({ productId: id, ...line })) }
}

test('rounds each unit before summing. Sends no client prices', () => {
  const body = payload({}, cart)
  assert.equal(body.amount, 4008)
  assert.deepEqual(body.items[0], { productId: 'a', quantity: 2 })
  for (const price of [0, -1, NaN, 0.101, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => payload({}, [{ ...cart[0], price }]))
  }
})

test('review shows stock, price and removal changes without modifying the cart', () => {
  const next = updateCart(cart, [{ name: "Cap", price: 20, stock: 1 }, null])
  assert.equal(next.changes.length, 2)
  assert.equal(payload({}, next.items).amount, 2000)
  assert.equal(payload({}, cart).amount, 4008)
})

test('no receipt for missing, mismatched or failed verification', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(receipt))
  assert.equal((await verify(orderId, null)).order, undefined)
  assert.equal(request.mock.callCount(), 0)
  for (const body of [{ verified: false }, { reference: 'other' }, { orderId: 'wrong' }, { order: null }]) {
    request.mock.mockImplementation(async () => Response.json({ ...receipt, ...body }))
    assert.equal((await verify(orderId, reference)).order, undefined)
  }
  request.mock.mockImplementation(async () => Response.json(receipt, { status: 503 }))
  assert.deepEqual(await verify(orderId, reference), { retry: true })
  request.mock.mockImplementation(async () => { throw new Error('timeout') })
  await assert.rejects(verify(orderId, reference))
})

test('redirect and cart clearing require matching confirmation, once only', async t => {
  const data = new Map()
  const storage = { setItem: data.set.bind(data), getItem: data.get.bind(data), removeItem: data.delete.bind(data) }
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  storage.setItem('hnb_cart', JSON.stringify(cart))
  let authorization_url = 'https://checkout.paystack.com.example.org/'
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...receipt, authorization_url }))
  await assert.rejects(initialize({}, cart))
  authorization_url = 'blob:https://checkout.paystack.com/demo'
  await assert.rejects(initialize({}, cart))
  authorization_url = 'https://checkout.paystack.com/demo'
  await initialize({}, cart)
  assert.equal(consumeCheckout(orderId, reference, [], receipt.order), false)
  assert.equal(consumeCheckout(orderId, reference, cart, receipt.order), false)
  await initialize({}, cart)
  assert.equal(consumeCheckout(orderId, 'another', cart, receipt.order), false)
  assert.equal(consumeCheckout(orderId, reference, cart, receipt.order), true)
  assert.equal(consumeCheckout(orderId, reference, cart, receipt.order), false)
})

test('invalid prices can be reviewed and never erase unrelated saved items', async () => {
  for (const price of [0, undefined, '20', 1.234]) {
    const bad = { ...cart[0], price }
    assert.deepEqual(restoreCart([null, bad, ...cart]), cart)
    assert.equal(await initialize({}, [bad]), null)
    const change = updateCart(cart, [{ ...bad, stock: 4 }, { ...cart[1], stock: 1 }])
    assert.equal(change.changes.length, 1)
    assert.equal(payload({}, change.items).amount, 10)
  }
})
