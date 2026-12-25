import { useRef, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { ReviewList } from './ReviewsPage'

const CATEGORIES = [
  {
    id: 'wigs',
    label: 'Wigs',
    img: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_fqpzc6',
  },
  {
    id: 'hair-mesh',
    label: 'Hair Mesh',
    img: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_1_f5nads',
  },
  {
    id: 'beads',
    label: 'Beads',
    img: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_2_kstg5b',
  },
  {
    id: 'dresses',
    label: 'Dresses',
    split: true,
    imgLeft:  'https://res.cloudinary.com/dovaxxktb/image/upload/d8456f2d95f4a974ffb4c48f8c8f14ff_u2sz8j',
    imgRight: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_3_gqntht',
  },
  {
    id: 'shoes',
    label: 'Shoes',
    split: true,
    imgLeft:  'https://res.cloudinary.com/dovaxxktb/image/upload/preview_4_dmrjj6',
    imgRight: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_5_ntzsmg',
  },
  {
    id: 'jewelry',
    label: 'Jewelry',
    img: 'https://res.cloudinary.com/dovaxxktb/image/upload/preview_6_dveyee',
  },
]

function Arrow({ down = false }) {
  return (
    <svg aria-hidden="true" width="22" height="18" viewBox="0 0 22 18" fill="none"
      stroke="currentColor" strokeWidth="1.4" className={down ? 'rotate-90' : ''}>
      <path d="M1 9h19m-7-7 7 7-7 7" />
    </svg>
  )
}

function CollectionSlider() {
  const track = useRef(null)
  const reduced = useReducedMotion()
  const [focused, setFocused] = useState(false)
  const [touching, setTouching] = useState(false)
  const [hover, setHover] = useState(false)
  const [index, setIndex] = useState(0)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(track.current)
    return () => observer.disconnect()
  }, [])

  function move(direction) {
    const el = track.current
    const step = el.children[1].offsetLeft - el.children[0].offsetLeft
    const count = Math.round((el.scrollWidth - el.clientWidth) / step) + 1
    const next = (Math.round(el.scrollLeft / step) + direction + count) % count
    el.scrollTo({ left: next * step, behavior: reduced ? 'instant' : 'smooth' })
  }

  useEffect(() => {
    if (focused || touching || reduced || hover || !inView) return
    const timer = setInterval(() => move(1), 4500)
    return () => clearInterval(timer)
  }, [focused, touching, hover, inView, reduced])

  return <div role="region" aria-label="Collections" aria-roledescription="carousel">
    <div className="edit-grid" ref={track}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onTouchStart={() => setTouching(true)} onTouchEnd={() => setTouching(false)}
      onTouchCancel={() => setTouching(false)}
      onScroll={({currentTarget: el}) => setIndex(Math.round(el.scrollLeft / (el.children[1].offsetLeft - el.children[0].offsetLeft)))}>
      {CATEGORIES.map(cat => (
        <Link key={cat.id} className="edit-tile" to={`/shop?cat=${cat.id}`}>
          <div className="edit-photo">
            {(cat.split ? [cat.imgLeft, cat.imgRight] : [cat.img]).map(src =>
              <div key={src}><img src={src} alt="" loading="lazy" /></div>
            )}
          </div>
          <span>{cat.label}<Arrow /></span>
        </Link>
      ))}
    </div>
    <div className="collection-controls">
      <button aria-label="Previous collection" onClick={() => move(-1)}><Arrow /></button>
      <div className="collection-meter" aria-hidden="true" style={{'--slide':index}} />
      <button aria-label="Next collection" onClick={() => move(1)}><Arrow /></button>
    </div>
  </div>
}

const ROTATING_WORDS = ['Wigs', 'Beads', 'Dresses', 'Shoes', 'Jewelry', 'Hair Mesh']

export default function HomePage() {
  const reduced = useReducedMotion()
  const [wordIndex, setWordIndex] = useState(0)

  useEffect(() => {
    if (reduced) return
    const id = setInterval(() => {
      setWordIndex(i => (i + 1) % ROTATING_WORDS.length)
    }, 2000)
    return () => clearInterval(id)
  }, [reduced])

  return (
    <main className="boutique">
      <section className="campaign" aria-label="Hair 'N' Bits">
        <img className="campaign-photo" src="/salon.webp" alt="" fetchpriority="high" />
        <motion.div className="campaign-copy"
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65 }}>
          <p className="campaign-kicker">Premium beauty &amp; fashion</p>
          <h1>Hair <em>'N'</em> Bits</h1>
          <p className="campaign-tagline">Your beauty, beautifully stocked.</p>
          <div className="campaign-word" aria-hidden="true">
            <AnimatePresence initial={false}>
              <motion.span key={wordIndex} initial={{ y: '105%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }} exit={{ y: '-105%', opacity: 0 }}
                transition={{ type: 'spring', stiffness: 230, damping: 26 }}>
                {ROTATING_WORDS[wordIndex]}
              </motion.span>
            </AnimatePresence>
          </div>
          <div className="campaign-actions">
            <Link to="/shop" className="campaign-shop">Shop now <Arrow /></Link>
            <Link to="/#collections">Explore collections <Arrow down /></Link>
          </div>
        </motion.div>
      </section>

      <section id="collections" className="collection-edit">
        <div className="edit-heading">
          <h2>Our <em>Collections</em></h2>
          <Link to="/shop">Shop all <Arrow /></Link>
        </div>
        <CollectionSlider />
      </section>

      <ReviewList preview />

      <section className="story-invite">
        <p className="campaign-kicker">Customer reviews</p>
        <h2>How did you <em>wear it?</em></h2>
        <p>Tell us about the fit, the finish, or the little detail that made it yours.</p>
        <Link to="/reviews" className="btn-outline">Read &amp; write reviews <Arrow /></Link>
      </section>
    </main>
  )
}
