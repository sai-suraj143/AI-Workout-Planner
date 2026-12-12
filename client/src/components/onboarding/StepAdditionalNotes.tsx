import { useId } from 'react';
import type { StepProps } from '../../types/onboarding';

const MAX_NOTES_LENGTH = 2000;

const StepAdditionalNotes = ({ value, onChange }: StepProps) => {
  const notesId = useId();
  const remaining = MAX_NOTES_LENGTH - value.additionalNotes.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-medium tracking-tight text-ink">
          Anything else to plan around?
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Optional — injuries, schedule constraints, or training history
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor={notesId} className="af-label">
          Additional notes
        </label>
        <textarea
          id={notesId}
          value={value.additionalNotes}
          onChange={(event) =>
            onChange({ additionalNotes: event.target.value.slice(0, MAX_NOTES_LENGTH) })
          }
          rows={6}
          maxLength={MAX_NOTES_LENGTH}
          aria-describedby={`${notesId}-hint`}
          className="af-input resize-y"
          placeholder="Recovering from a knee injury and prefer low-impact sessions"
        />
        <p id={`${notesId}-hint`} className="af-hint font-mono af-num">
          Optional · {remaining} character{remaining === 1 ? '' : 's'} remaining
        </p>
      </div>

      <div className="af-well space-y-2.5">
        <p className="text-sm font-medium text-ink">Helpful context to include</p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-secondary">
          <li>Medical conditions, past injuries, or movement restrictions</li>
          <li>Travel, shift work, or busy days to schedule around</li>
          <li>Activities that have worked well for you in the past</li>
        </ul>
      </div>
    </div>
  );
};

export default StepAdditionalNotes;
