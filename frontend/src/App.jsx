import { useLayoutEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Toaster } from 'react-hot-toast'

import Navbar      from './components/Navbar'
import Footer      from './components/Footer'
import CartDrawer  from './components/CartDrawer'

import AboutPage from './pages/AboutPage'
import ReviewsPage from './pages/ReviewsPage'
import HomePage        from './pages/HomePage'
import ShopPage        from './pages/ShopPage'
import ProductDetailPage from './pages/ProductDetailPage'
import CheckoutPage    from './pages/CheckoutPage'
import OrderSuccessPage from './pages/OrderSuccessPage'
import AdminPage       from './pages/AdminPage'
import AuthPage        from './pages/AuthPage'
import NotFoundPage    from './pages/NotFoundPage'

const pageVariants = {
  initial: { opacity: 0 },
  enter:   { opacity: 1, transition: { duration: 0.35, ease: [0.25, 0.1, 0.25, 1] } },
  exit:    { opacity: 0, transition: { duration: 0.2 } },
}

function AnimatedPage({ children }) {
  // Run after the incoming route mounts, including after an animated exit.
  const { key, hash, state } = useLocation()
  useLayoutEffect(() => {
    const target = document.getElementById(hash.slice(1) || (state?.filter ? 'shop-results' : ''))
    if (target) target.scrollIntoView({ behavior: 'instant', block: 'start' })
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [key, hash, state])

  return (
    <motion.div variants={pageVariants} initial="initial" animate="enter" exit="exit">
      {children}
    </motion.div>
  )
}

const HIDE_FOOTER = ['/checkout', '/admin', '/auth']

export default function App() {
  const location = useLocation()
  const hideFooter = HIDE_FOOTER.some(p => location.pathname.startsWith(p))

  return (
    <>
      <Navbar />
      <CartDrawer />

      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<AnimatedPage><HomePage /></AnimatedPage>} />
          <Route path="/about" element={<AnimatedPage><AboutPage /></AnimatedPage>} />
          <Route path="/reviews" element={<AnimatedPage><ReviewsPage /></AnimatedPage>} />
          <Route path="/shop" element={<AnimatedPage><ShopPage /></AnimatedPage>} />
          <Route path="/product/:id" element={<AnimatedPage><ProductDetailPage /></AnimatedPage>} />
          <Route path="/checkout" element={<AnimatedPage><CheckoutPage /></AnimatedPage>} />
          <Route path="/order-success/:orderId" element={<AnimatedPage><OrderSuccessPage /></AnimatedPage>} />
          <Route path="/auth" element={<AnimatedPage><AuthPage /></AnimatedPage>} />
          <Route path="/admin" element={<AnimatedPage><AdminPage /></AnimatedPage>} />
          <Route path="*" element={<AnimatedPage><NotFoundPage /></AnimatedPage>} />
        </Routes>
      </AnimatePresence>

      {!hideFooter && <Footer />}

      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: {
            background: 'var(--surface-2)',
            color: 'var(--ink)',
            border: '1px solid rgba(89,87,87,0.4)',
            fontFamily: '"DM Sans", sans-serif',
            fontSize: '14px',
          },
        }}
      />
    </>
  )
}
