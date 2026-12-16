import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function SignUpPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    const { error: signUpError } = await supabase.auth.signUp({ email, password });
    setLoading(false);
    if (signUpError) {
      if (signUpError.message.toLowerCase().includes('already')) {
        setError('An account with this email already exists. Try logging in instead.');
      } else {
        setError(signUpError.message);
      }
      return;
    }
    setSuccess(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-warm-50 px-4">
      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 text-center">
          <Link to="/" className="text-lg font-semibold tracking-tight text-warm-900">
            CatalogueIQ
          </Link>
          <h1 className="mt-4 text-2xl font-semibold text-warm-950">Create your account</h1>
          <p className="mt-2 text-sm text-warm-600">
            Start turning your catalogue into smarter decisions.
          </p>
        </div>

        <div className="card p-8">
          {success ? (
            <div className="text-center">
              <CircleCheck className="mx-auto h-10 w-10 text-sage-600" />
              <h2 className="mt-4 text-lg font-semibold text-warm-900">Check your inbox</h2>
              <p className="mt-2 text-sm text-warm-600">
                We sent a confirmation message to <strong>{email}</strong>. Follow the link
                inside to activate your account, then log in.
              </p>
              <Link to="/login" className="btn-primary mt-6 w-full">
                Go to Login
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
              <div>
                <label htmlFor="password" className="label">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  className="input"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label htmlFor="confirm" className="label">Confirm password</label>
                <input
                  id="confirm"
                  type="password"
                  required
                  className="input"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <button type="submit" className="btn-primary w-full" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Create Account
              </button>
              <p className="text-center text-sm text-warm-600">
                Already have an account?{' '}
                <Link to="/login" className="font-medium text-aubergine-700 hover:text-aubergine-800">
                  Log in
                </Link>
              </p>
            </form>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-warm-500">
          By signing up you agree to our{' '}
          <Link to="/terms" className="underline hover:text-warm-700">Terms of Service</Link> and{' '}
          <Link to="/privacy" className="underline hover:text-warm-700">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  );
}
