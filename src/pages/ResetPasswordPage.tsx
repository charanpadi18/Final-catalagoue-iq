import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const redirectTo = `${window.location.origin}/update-password`;
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });
    setLoading(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-warm-50 px-4">
      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 text-center">
          <Link to="/" className="text-lg font-semibold tracking-tight text-warm-900">
            CatalogueIQ
          </Link>
          <h1 className="mt-4 text-2xl font-semibold text-warm-950">Reset your password</h1>
        </div>
        <div className="card p-8">
          {sent ? (
            <div className="text-center">
              <CircleCheck className="mx-auto h-10 w-10 text-sage-600" />
              <h2 className="mt-4 text-lg font-semibold text-warm-900">Check your inbox</h2>
              <p className="mt-2 text-sm text-warm-600">
                If an account exists for <strong>{email}</strong>, we sent a password reset
                link. Follow it to choose a new password.
              </p>
              <Link to="/login" className="btn-secondary mt-6 w-full">
                Back to Login
              </Link>
            </div>
          ) : (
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
              <button type="submit" className="btn-primary w-full" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Send Reset Link
              </button>
              <p className="text-center text-sm text-warm-600">
                <Link to="/login" className="font-medium text-aubergine-700 hover:text-aubergine-800">
                  Back to login
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
