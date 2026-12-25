import { useEffect, useState } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { verify, consumeCheckout } from '../payment'
import { useCart } from '../context/CartContext'

export default function OrderSuccessPage() {
  const { orderId } = useParams()
  const [params] = useSearchParams()
  const reference = params.get('reference') || params.get('trxref')
  return <Receipt key={JSON.stringify([orderId, reference])} orderId={orderId} reference={reference} />
}

function Receipt({ orderId, reference }) {
  const { dispatch, items } = useCart()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const order = result?.order

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    verify(orderId, reference, controller.signal)
      .catch(() => ({ retry: true }))
      .then(value => { if (active) setResult(value) })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [orderId, reference, attempt])

  useEffect(() => {
    if (order && consumeCheckout(orderId, reference, items, order)) dispatch({ type: 'CLEAR' })
  }, [order, items, dispatch, orderId, reference])

  if (result && !order) {
    return (
      <main className="min-h-screen grid place-items-center px-5 py-24">
        <section role="status" className="surface-card max-w-lg p-8 text-center space-y-5">
          <h1 className="font-display text-3xl text-[var(--accent)]">Payment unconfirmed</h1>
          <p>{reference ? 'We could not confirm this payment.' : 'This link is missing the payment reference.'} Your cart is unchanged.</p>
          <p className="text-sm">If you were charged, contact the shop with your order ID before paying again.</p>
          <p className="font-mono text-sm break-all">Order ID: {orderId}</p>
          {result.retry && <button className="btn-gold w-full" onClick={() => {
            setResult(null)
            setAttempt(n => n + 1)
          }}>Check payment again</button>}
          <Link className="block underline" to="/shop">Continue shopping</Link>
        </section>
      </main>
    )
  }

  if (!result) {
    return (
      <main className="pt-32 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="skeleton w-16 h-16 rounded-full mx-auto mb-4" />
          <div className="skeleton h-6 w-48 mx-auto" />
        </div>
      </main>
    )
  }

  return (
    <main className="pt-24 min-h-screen flex items-center justify-center px-6 py-16">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.25, 0.1, 0.25, 1] }}
        className="surface-card p-10 max-w-lg w-full text-center"
      >
        {/* Check icon */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
          className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6"
          style={{ background: 'var(--wash)', border: '2px solid var(--color-red-primary)' }}
        >
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent)' }}>
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </motion.div>

        <h1 className="font-display text-3xl font-bold mb-3" style={{ color: 'var(--ink)' }}>
          Order Confirmed!
        </h1>
        <p className="font-sans text-sm mb-2" style={{ color: 'var(--color-grey)' }}>
          Thank you for shopping with Hair 'N' Bits.
        </p>
        <p className="font-sans text-xs mb-6" style={{ color: 'var(--color-grey)' }}>
          Order ID: <span className="font-mono" style={{ color: 'var(--bronze)' }}>{orderId}</span>
        </p>

        {order && (
          <div
            className="text-left space-y-3 my-6 p-4"
            style={{ background: 'var(--surface-3)', border: '1px solid rgba(89,87,87,0.3)' }}
          >
            <p className="font-sans text-xs tracking-widest uppercase" style={{ color: 'var(--bronze)' }}>
              Items Ordered
            </p>
            {(order.items || []).map((item, i) => (
              <div key={i} className="flex justify-between items-center">
                <span className="font-sans text-sm" style={{ color: 'var(--ink)' }}>
                  {item.name} × {item.quantity}
                </span>
                <span className="price-tag text-sm">
                  ₵{(item.price * item.quantity).toLocaleString('en-GH')}
                </span>
              </div>
            ))}
            <div style={{ height: '1px', background: 'rgba(89,87,87,0.3)' }} />
            <div className="flex justify-between items-center">
              <span className="font-sans text-sm font-semibold" style={{ color: 'var(--ink)' }}>Total</span>
              <span className="price-tag text-lg font-bold">₵{order.total?.toLocaleString('en-GH')}</span>
            </div>
          </div>
        )}

        <Link to="/shop" className="btn-gold w-full block text-center mt-6">
          Continue Shopping
        </Link>
      </motion.div>
    </main>
  )
}
