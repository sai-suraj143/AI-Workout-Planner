import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../services/authService';
import { profileErrorMessage, useProfile } from '../services/profileService';
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from '../services/onboardingDraftService';
import { buildProfilePayload, formFromProfile, validateStep } from '../validation/onboarding';
import { DEFAULT_ONBOARDING_FORM, STEP_ORDER } from '../types/onboarding';
import type { OnboardingFormData, StepId, StepProps } from '../types/onboarding';
import { FormError } from '../components/AuthField';
import { SpinnerIcon } from '../components/icons';
import OnboardingLayout from '../components/onboarding/OnboardingLayout';
import OnboardingProgress from '../components/onboarding/OnboardingProgress';
import StepGoal from '../components/onboarding/StepGoal';
import StepExperience from '../components/onboarding/StepExperience';
import StepEnvironment from '../components/onboarding/StepEnvironment';
import StepAvailability from '../components/onboarding/StepAvailability';
import StepPreferences from '../components/onboarding/StepPreferences';
import StepSport from '../components/onboarding/StepSport';
import StepInjuryScreening from '../components/onboarding/StepInjuryScreening';
import StepAdditionalNotes from '../components/onboarding/StepAdditionalNotes';

const STEP_LABELS: Record<StepId, string> = {
  goal: 'Goal',
  experience: 'Experience',
  environment: 'Training environment',
  availability: 'Availability',
  preferences: 'Preferences',
  sport: 'Sport',
  injury: 'Injury screening',
  notes: 'Additional notes',
};

const STEP_COMPONENTS: Record<StepId, ComponentType<StepProps>> = {
  goal: StepGoal,
  experience: StepExperience,
  environment: StepEnvironment,
  availability: StepAvailability,
  preferences: StepPreferences,
  sport: StepSport,
  injury: StepInjuryScreening,
  notes: StepAdditionalNotes,
};

const STEPS = STEP_ORDER.map((id) => ({
  id,
  label: STEP_LABELS[id],
  Component: STEP_COMPONENTS[id],
}));

const Onboarding = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const {
    profile,
    isPending,
    error: profileError,
    refetch,
    update,
    isUpdating,
  } = useProfile();

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [form, setForm] = useState<OnboardingFormData | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  if (!seeded && !isPending && !profileError) {
    setSeeded(true);
    if (profile) {
      setForm(formFromProfile(profile));
    } else {
      const draft = userId ? loadOnboardingDraft(userId) : null;
      setForm(draft ?? DEFAULT_ONBOARDING_FORM);
    }
  }

  useEffect(() => {
    if (profile && userId) clearOnboardingDraft(userId);
  }, [profile, userId]);

  useEffect(() => {
    if (!form || profile || !userId) return;
    saveOnboardingDraft(userId, form);
  }, [form, profile, userId]);

  const lastFocusedStepRef = useRef(currentStepIndex);
  useEffect(() => {
    if (lastFocusedStepRef.current === currentStepIndex) return;
    lastFocusedStepRef.current = currentStepIndex;
    panelRef.current?.focus();
  }, [currentStepIndex]);

  const currentStep = STEPS[currentStepIndex];
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === STEPS.length - 1;
  const stepMessage = form ? validateStep(currentStep.id, form) : null;
  const isSubmitting = isUpdating;

  const handlePatch = (patch: Partial<OnboardingFormData>) => {
    setSubmitError(null);
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const goToStep = (index: number) => {
    setSubmitError(null);
    setCurrentStepIndex(index);
  };

  const handleBack = () => {
    if (!isFirstStep) goToStep(currentStepIndex - 1);
  };

  const handleContinue = () => {
    if (!form || stepMessage !== null) return;
    if (!isLastStep) goToStep(currentStepIndex + 1);
  };

  const handleSubmit = async () => {
    if (!form || isSubmitting) return;
    setSubmitError(null);

    const built = buildProfilePayload(form);
    if (!built.ok) {
      const invalidIndex = STEP_ORDER.indexOf(built.step);
      if (invalidIndex >= 0) setCurrentStepIndex(invalidIndex);
      setSubmitError(built.message);
      return;
    }

    try {
      await update(built.payload);
      if (userId) clearOnboardingDraft(userId);
      navigate('/dashboard');
    } catch (err) {
      setSubmitError(
        profileErrorMessage(err, "We couldn't save your profile. Please try again."),
      );
    }
  };

  if (profileError && !form) {
    return (
      <OnboardingLayout
        eyebrow="Profile"
        title="Could not load your profile"
        subtitle="Something went wrong while fetching your saved answers."
        footer={
          <button type="button" onClick={() => void refetch()} className="af-btn-primary">
            Try again
          </button>
        }
      >
        <FormError
          message={profileErrorMessage(
            profileError,
            "We couldn't load your profile. Please try again in a moment.",
          )}
        />
      </OnboardingLayout>
    );
  }

  if (isPending || !form) {
    return (
      <OnboardingLayout
        eyebrow="Profile"
        title="Training profile"
        subtitle="Loading your saved training settings"
      >
        <p className="af-hint inline-flex items-center gap-2" role="status">
          <SpinnerIcon className="h-4 w-4 text-ink-muted" />
          Loading profile…
        </p>
      </OnboardingLayout>
    );
  }

  const StepComponent = currentStep.Component;

  return (
    <OnboardingLayout
      eyebrow="Training profile"
      title="Set up your training profile"
      subtitle="Answer a few questions about your goals, schedule, and equipment"
      footer={
        <div className="space-y-3">
          <FormError message={submitError} />

          <div
            className={`flex flex-col-reverse gap-3 sm:flex-row ${
              isFirstStep ? 'sm:justify-end' : 'sm:items-center sm:justify-between'
            }`}
          >
            {!isFirstStep ? (
              <button
                type="button"
                onClick={handleBack}
                disabled={isSubmitting}
                className="af-btn-secondary"
              >
                Back
              </button>
            ) : null}

            {isLastStep ? (
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={isSubmitting}
                className="af-btn-primary"
              >
                {isSubmitting ? (
                  <>
                    <SpinnerIcon />
                    Saving profile…
                  </>
                ) : (
                  'Save profile'
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleContinue}
                disabled={isSubmitting || stepMessage !== null}
                className="af-btn-primary"
              >
                Continue
              </button>
            )}
          </div>

          <p className="af-hint" aria-live="polite">
            {stepMessage ??
              (isLastStep
                ? 'Everything looks good — you can still go back and edit any step.'
                : 'You can change any answer later.')}
          </p>
        </div>
      }
    >
      <div className="space-y-6">
        <OnboardingProgress
          currentStep={currentStepIndex + 1}
          totalSteps={STEPS.length}
          stepLabel={currentStep.label}
        />

        <div
          ref={panelRef}
          tabIndex={-1}
          key={currentStep.id}
          id={`onboarding-step-${currentStep.id}`}
          className="outline-none"
        >
          <StepComponent value={form} onChange={handlePatch} />
        </div>
      </div>
    </OnboardingLayout>
  );
};

export default Onboarding;
