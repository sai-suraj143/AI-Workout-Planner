import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useRegister } from '../services/authService';
import { usePrivacyPolicy } from '../services/privacyService';
import AuthShell from '../components/AuthShell';
import { FormError, PasswordField, TextField } from '../components/AuthField';
import { LockIcon, MailIcon, SpinnerIcon, UserIcon } from '../components/icons';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const FALLBACK_PRIVACY_VERSION = '2026-12-27';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  ageConfirmed?: string;
  privacyNoticeAccepted?: string;
}

const Register = () => {
  const registerMutation = useRegister();
  const { data: policy } = usePrivacyPolicy();
  const privacyNoticeVersion = policy?.privacyNoticeVersion ?? FALLBACK_PRIVACY_VERSION;
  const register = registerMutation.mutateAsync;
  const isLoading = registerMutation.status === 'pending';
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    ageConfirmed: false,
    privacyNoticeAccepted: false,
    modelTrainingConsent: false,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    setFormError(null);
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  // Mirrors server/src/validators/authValidators.ts -> registerSchema
  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const email = formData.email.trim();

    if (!formData.name.trim()) {
      errors.name = 'Name is required';
    }
    if (!email) {
      errors.email = 'Email address is required';
    } else if (!EMAIL_PATTERN.test(email)) {
      errors.email = 'Enter a valid email address';
    }
    if (!formData.password) {
      errors.password = 'Password is required';
    } else if (formData.password.length < MIN_PASSWORD_LENGTH) {
      errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    }
    if (!formData.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password';
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }
    if (!formData.ageConfirmed) {
      errors.ageConfirmed = 'You must confirm you are 18 or older';
    }
    if (!formData.privacyNoticeAccepted) {
      errors.privacyNoticeAccepted = 'You must accept the privacy notice';
    }
    return errors;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (
      errors.name ||
      errors.email ||
      errors.password ||
      errors.confirmPassword ||
      errors.ageConfirmed ||
      errors.privacyNoticeAccepted
    ) {
      return;
    }

    try {
      await register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion,
        modelTrainingConsent: formData.modelTrainingConsent,
      });
    } catch (err: any) {
      if (err.response?.data?.message) {
        setFormError(err.response.data.message);
      } else {
        setFormError('An unexpected error occurred. Please try again.');
      }
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Build a weekly training plan around your schedule, equipment, and goals"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="af-link">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <TextField
          id="name"
          name="name"
          label="Full name"
          icon={<UserIcon />}
          autoComplete="name"
          placeholder="Jordan Patel"
          value={formData.name}
          onChange={handleChange}
          error={fieldErrors.name}
        />

        <TextField
          id="email"
          name="email"
          type="email"
          label="Email address"
          icon={<MailIcon />}
          autoComplete="email"
          placeholder="you@example.com"
          value={formData.email}
          onChange={handleChange}
          error={fieldErrors.email}
        />

        <PasswordField
          id="password"
          name="password"
          label="Password"
          icon={<LockIcon />}
          autoComplete="new-password"
          placeholder="Create a password"
          value={formData.password}
          onChange={handleChange}
          error={fieldErrors.password}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
          toggleLabel="New password"
        />

        <PasswordField
          id="confirmPassword"
          name="confirmPassword"
          label="Confirm password"
          icon={<LockIcon />}
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={formData.confirmPassword}
          onChange={handleChange}
          error={fieldErrors.confirmPassword}
          toggleLabel="Confirm password"
        />

        <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3.5 text-xs text-ink-secondary">
          <div>
            <label className="flex cursor-pointer items-start gap-2.5 text-ink">
              <input
                id="ageConfirmed"
                name="ageConfirmed"
                type="checkbox"
                checked={formData.ageConfirmed}
                onChange={handleChange}
                className="mt-0.5 h-4 w-4 rounded border-hairline-strong text-accent focus:ring-accent/40"
              />
              <span>I confirm that I am 18 years of age or older.</span>
            </label>
            {fieldErrors.ageConfirmed && (
              <p className="af-field-error" role="alert">
                {fieldErrors.ageConfirmed}
              </p>
            )}
          </div>

          <div>
            <label className="flex cursor-pointer items-start gap-2.5 text-ink">
              <input
                id="privacyNoticeAccepted"
                name="privacyNoticeAccepted"
                type="checkbox"
                checked={formData.privacyNoticeAccepted}
                onChange={handleChange}
                className="mt-0.5 h-4 w-4 rounded border-hairline-strong text-accent focus:ring-accent/40"
              />
              <span>
                I have read and accept the Privacy Notice (version{' '}
                <span className="font-mono">{privacyNoticeVersion}</span>).
              </span>
            </label>
            {fieldErrors.privacyNoticeAccepted && (
              <p className="af-field-error" role="alert">
                {fieldErrors.privacyNoticeAccepted}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 border-t border-hairline pt-2.5 text-ink-secondary">
            <input
              id="modelTrainingConsent"
              name="modelTrainingConsent"
              type="checkbox"
              checked={formData.modelTrainingConsent}
              onChange={handleChange}
              className="mt-0.5 h-4 w-4 rounded border-hairline-strong text-accent focus:ring-accent/40"
            />
            <span>
              Optional: Allow de-identified workout data to be used to improve future models.
              Off by default; you can withdraw this anytime in Privacy &amp; data.
            </span>
          </label>
        </div>

        <FormError message={formError} />

        <button type="submit" disabled={isLoading} className="af-btn-primary w-full">
          {isLoading ? (
            <>
              <SpinnerIcon />
              Creating account…
            </>
          ) : (
            'Create account'
          )}
        </button>
      </form>
    </AuthShell>
  );
};

export default Register;
