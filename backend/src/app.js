const express = require('express')
const cors    = require('cors')
const createPaystackRouter = require('./routes/paystack')
const { createPaymentService, PaymentError } = require('./payments')

/** Builds the app from external services so tests can supply fakes. */
module.exports = function createApp(services) {
  const app = express()
  const log = services.log || console.error

  // ── Middleware ────────────────────────────────────
  app.set('etag', false)
  app.use(cors({
    origin: (services.env || process.env).FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
  }))
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json())

  // ── Routes ────────────────────────────────────────
  app.get('/health', (req, res) => res.json({ status: 'ok', service: "Hair 'N' Bits API" }))
  app.use('/api/paystack', (req, res, next) => {
    const env = services.env || process.env
    if (env.CHECKOUT_PAUSED === 'true' && req.path === '/initialize') {
      return res.status(503).json({ error: 'Checkout is temporarily unavailable.' })
    }
    next()
  }, createPaystackRouter(createPaymentService(services)))

  // ── 404 ───────────────────────────────────────────
  app.use((req, res, next) => next(new PaymentError(404, 'NOT_FOUND')))

  // ── Error handler ─────────────────────────────────
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)

    let failure = err
    if (!(err instanceof PaymentError)) {
      // Body parser and URL decoding errors carry a 4xx status.
      const badRequest = err?.status >= 400 && err?.status < 500
      if (!badRequest) log('Unhandled error:', String(err?.name || 'unknown'))
      failure = badRequest
        ? new PaymentError(400, 'INVALID_REQUEST')
        : new PaymentError(503, 'SERVICE_UNAVAILABLE', true)
    }
    res.status(failure.status).json({ verified: false, code: failure.code, retryable: failure.retryable })
  })

  return app
}
