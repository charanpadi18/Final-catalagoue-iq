import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Logo } from './Logo';

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/solutions/brands', label: 'For Brands' },
  { to: '/solutions/agencies', label: 'For Agencies' },
  { to: '/pricing', label: 'Pricing' },
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-warm-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="rounded-lg px-3 py-2 text-sm font-medium text-warm-700 transition-colors hover:bg-warm-100 hover:text-warm-900"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          <Link to="/login" className="btn-ghost">
            Log in
          </Link>
          <Link to="/signup" className="btn-primary">
            Get Started
          </Link>
        </div>
        <button
          className="rounded-lg p-2 text-warm-700 hover:bg-warm-100 md:hidden"
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="border-t border-warm-200 bg-white px-4 pb-4 pt-2 md:hidden">
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-lg px-3 py-2 text-sm font-medium text-warm-700 hover:bg-warm-100"
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            ))}
            <hr className="my-2 border-warm-200" />
            <Link to="/login" className="btn-ghost justify-start" onClick={() => setOpen(false)}>
              Log in
            </Link>
            <Link to="/signup" className="btn-primary" onClick={() => setOpen(false)}>
              Get Started
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-warm-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-3 text-sm text-warm-600">
              Turn product catalogues into smarter business decisions.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-warm-900">Product</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/features" className="text-warm-600 hover:text-aubergine-700">Features</Link></li>
              <li><Link to="/how-it-works" className="text-warm-600 hover:text-aubergine-700">How It Works</Link></li>
              <li><Link to="/pricing" className="text-warm-600 hover:text-aubergine-700">Pricing</Link></li>
              <li><Link to="/demo" className="text-warm-600 hover:text-aubergine-700">Try Demo</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-warm-900">Solutions</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/solutions/brands" className="text-warm-600 hover:text-aubergine-700">For Brands</Link></li>
              <li><Link to="/solutions/agencies" className="text-warm-600 hover:text-aubergine-700">For Agencies</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-warm-900">Legal</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/privacy" className="text-warm-600 hover:text-aubergine-700">Privacy Policy</Link></li>
              <li><Link to="/terms" className="text-warm-600 hover:text-aubergine-700">Terms of Service</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t border-warm-200 pt-6 text-sm text-warm-500">
          &copy; {new Date().getFullYear()} CatalogueIQ. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
