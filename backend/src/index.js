require('dotenv').config()
const createApp = require('./app')
const services  = require('./services')

const PORT = process.env.PORT || 3000

createApp(services).listen(PORT, () => console.log(`✅  Hair 'N' Bits API running on port ${PORT}`))
