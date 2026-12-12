import { SpinnerIcon } from '../icons';

interface GeneratePlanButtonProps {
  onGenerate: () => void;
  isGenerating: boolean;
}

/**
 * Single entry point for generation. Disabled while a request is in flight so a
 * double click cannot start two generations.
 */
export const GeneratePlanButton = ({ onGenerate, isGenerating }: GeneratePlanButtonProps) => (
  <button
    type="button"
    onClick={onGenerate}
    disabled={isGenerating}
    aria-busy={isGenerating}
    className="af-btn-primary w-full shrink-0 sm:w-auto"
  >
    {isGenerating ? (
      <>
        <SpinnerIcon />
        Creating plan…
      </>
    ) : (
      'Generate plan'
    )}
  </button>
);
