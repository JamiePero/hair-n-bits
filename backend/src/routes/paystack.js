const express = require('express')

/** Thin HTTP layer: errors go to the JSON error handler in app.js. */
module.exports = function createPaystackRouter(payments) {
  const router = express.Router()

  // ── POST /api/paystack/initialize ─────────────────
  router.post('/initialize', async (req, res, next) => {
    try {
      res.json(await payments.initialize({ authorization: req.headers.authorization, body: req.body }))
    } catch (err) {
      next(err)
    }
  })

  // ── GET /api/paystack/verify/:reference?orderId= ──
  router.get('/verify/:reference', async (req, res, next) => {
    try {
      res.json(await payments.verify({ reference: req.params.reference, orderId: req.query.orderId }))
    } catch (err) {
      next(err)
    }
  })

  return router
}
