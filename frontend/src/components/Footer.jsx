import { Link } from 'react-router-dom'
import { navigation } from '../navigation'

export default function Footer() {
  return (
    <footer style={{ background: 'var(--surface-1)', borderTop: '1px solid rgba(89,87,87,0.3)' }} className="mt-24">
      <div className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-3 gap-12">
        {/* Brand */}
        <div>
          <h3 className="font-display text-2xl font-bold mb-3" style={{ color: 'var(--ink)' }}>
            Hair <span style={{ color: 'var(--accent)' }}>'N'</span> Bits
          </h3>
          <p className="font-sans text-sm leading-relaxed" style={{ color: 'var(--color-grey)' }}>
            Your beauty, beautifully stocked. Premium wigs, accessories & fashion for the modern woman.
          </p>
          <Link to="/about" className="story-link">About the boutique →</Link>
        </div>

        {/* Quick links */}
        <div>
          <h4 className="font-sans font-semibold text-sm tracking-widest uppercase mb-4" style={{ color: 'var(--bronze)' }}>
            Quick Links
          </h4>
          <ul className="space-y-2">
            {[...navigation, ['/shop?cat=wigs', 'Wigs'], ['/shop?cat=jewelry', 'Jewelry']].map(([to, label]) => (
              <li key={to}>
                <Link
                  to={to}
                  className="font-sans text-sm transition-colors duration-200 hover:text-[var(--color-red-bright)]"
                  style={{ color: 'var(--color-grey)' }}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Contact */}
        <div>
          <h4 className="font-sans font-semibold text-sm tracking-widest uppercase mb-4" style={{ color: 'var(--bronze)' }}>
            Contact
          </h4>
          <ul className="space-y-3 font-sans text-sm" style={{ color: 'var(--color-grey)' }}>
            <li className="flex items-start gap-2">
              <LocationIcon />
              <span>Accra, Ghana</span>
            </li>
            <li className="flex items-start gap-2">
              <MailIcon />
              <a href="mailto:hello@hairnbits.com">hello@hairnbits.com</a>
            </li>
          </ul>
        </div>
      </div>

      <div
        className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2"
        style={{ borderTop: '1px solid rgba(89,87,87,0.2)' }}
      >
        <p className="font-sans text-xs" style={{ color: 'var(--color-grey)' }}>
          © {new Date().getFullYear()} Hair 'N' Bits. All rights reserved.
        </p>
        <p className="font-sans text-xs" style={{ color: 'var(--color-grey)' }}>
          Prices in <span style={{ color: 'var(--bronze)' }}>GHS (₵)</span>
        </p>
      </div>
    </footer>
  )
}

const LocationIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 2, flexShrink: 0 }}>
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
    <circle cx="12" cy="10" r="3"/>
  </svg>
)

const MailIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 2, flexShrink: 0 }}>
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
    <polyline points="22,6 12,13 2,6"/>
  </svg>
)
