import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (signInError) {
      setError(
        signInError.message.toLowerCase().includes('invalid')
          ? 'Incorrect email or password. Please try again.'
          : signInError.message
      );
    }
    // On success, the auth listener in AuthProvider picks up the session and
    // the router guard redirects into the app.
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-warm-50 px-4">
      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 text-center">
          <Link to="/" className="text-lg font-semibold tracking-tight text-warm-900">
            CatalogueIQ
          </Link>
          <h1 className="mt-4 text-2xl font-semibold text-warm-950">Welcome back</h1>
          <p className="mt-2 text-sm text-warm-600">Log in to continue your workflow.</p>
        </div>

        <div className="card p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input
                id="email"
                type="email"
                required
                className="input"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="label">Password</label>
                <Link
                  to="/reset-password"
                  className="mb-1.5 text-xs font-medium text-aubergine-700 hover:text-aubergine-800"
                >
                  Forgot password?
                </Link>
              </div>
              <input
                id="password"
                type="password"
                required
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Log In
            </button>
            <p className="text-center text-sm text-warm-600">
              New here?{' '}
              <Link to="/signup" className="font-medium text-aubergine-700 hover:text-aubergine-800">
                Create an account
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
