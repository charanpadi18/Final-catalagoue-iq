import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';

export const PRODUCT_NAME = 'CatalogueIQ';

export function Logo({ variant = 'dark' }: { variant?: 'dark' | 'light' }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-aubergine-700">
        <BarChart3 className="h-4.5 w-4.5 text-white" strokeWidth={2.2} />
      </span>
      <span
        className={`text-lg font-semibold tracking-tight ${
          variant === 'light' ? 'text-white' : 'text-warm-900'
        }`}
      >
        {PRODUCT_NAME}
      </span>
    </Link>
  );
}
