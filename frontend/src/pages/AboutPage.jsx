import { Link } from 'react-router-dom'

export default function AboutPage() {
  return <main className="boutique-page boutique-grid items-center">
    <article>
      <p className="campaign-kicker">About Hair 'N' Bits</p>
      <h1>From the hair to the <em>finishing touches.</em></h1>
      <p>Hair 'N' Bits is a beauty and fashion boutique in Accra, Ghana. We bring hair essentials, clothing and accessories together so you can build a look in one place.</p>
      <p>Start with a wig and a mesh cap, or let a favourite dress lead the way. Pair it with heels, a strand of beads or a little gold at the ear.</p>
      <div className="flex flex-wrap items-center gap-6 mt-8">
        <Link className="btn-primary" to="/#collections">Explore collections</Link>
        <Link className="underline underline-offset-4" to="/reviews">Customer reviews</Link>
      </div>
    </article>
    <img className="w-full" style={{borderRadius:'var(--radius-hero)'}} src="/about.webp" width="1122" height="1402" alt="Straight hair extensions and gold hoops on burgundy silk" />
  </main>
}
