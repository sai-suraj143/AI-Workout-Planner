import { CheckIcon } from '../icons';

export type SelectionVariant = 'card' | 'chip';

interface SelectionCardProps<T extends string | number> {
  name: string;
  type?: 'radio' | 'checkbox';
  value: T;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: T) => void;
  variant?: SelectionVariant;
}

const INDICATOR_BASE = 'flex shrink-0 items-center justify-center border transition-colors duration-150';

const radioIndicator = (checked: boolean) => (
  <span
    aria-hidden="true"
    className={`${INDICATOR_BASE} h-4 w-4 rounded-full ${
      checked ? 'border-accent bg-accent' : 'border-hairline-strong bg-surface'
    }`}
  >
    <span className={`h-1.5 w-1.5 rounded-full ${checked ? 'bg-surface' : 'bg-transparent'}`} />
  </span>
);

const checkboxIndicator = (checked: boolean) => (
  <span
    aria-hidden="true"
    className={`${INDICATOR_BASE} h-4 w-4 rounded ${
      checked ? 'border-accent bg-accent text-surface' : 'border-hairline-strong bg-surface'
    }`}
  >
    <CheckIcon className={`h-3 w-3 ${checked ? 'opacity-100' : 'opacity-0'}`} />
  </span>
);

function SelectionCard<T extends string | number>({
  name,
  type = 'radio',
  value,
  label,
  description,
  checked,
  onChange,
  variant = 'card',
}: SelectionCardProps<T>) {
  const indicator = type === 'radio' ? radioIndicator(checked) : checkboxIndicator(checked);

  if (variant === 'chip') {
    return (
      <label
        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 focus-within:ring-2 focus-within:ring-accent/30 focus-within:outline-none ${
          checked
            ? 'border-accent bg-accent-tint text-accent-ink'
            : 'border-hairline-strong bg-surface text-ink-secondary hover:bg-raised/60 hover:text-ink'
        }`}
      >
        <input
          type={type}
          name={name}
          value={String(value)}
          checked={checked}
          onChange={() => onChange(value)}
          className="sr-only"
        />
        {indicator}
        <span className="min-w-0 break-words">{label}</span>
      </label>
    );
  }

  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3.5 transition-colors duration-150 focus-within:ring-2 focus-within:ring-accent/30 focus-within:outline-none ${
        checked
          ? 'border-accent bg-accent-tint/50'
          : 'border-hairline-strong bg-surface hover:bg-raised/40'
      }`}
    >
      <input
        type={type}
        name={name}
        value={String(value)}
        checked={checked}
        onChange={() => onChange(value)}
        className="sr-only"
      />
      <span className="mt-0.5">{indicator}</span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-sm leading-relaxed text-ink-secondary">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export default SelectionCard;
