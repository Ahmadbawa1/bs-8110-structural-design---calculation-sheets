/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Free-typing numeric input with debounced auto-update (600 ms pause)
 * and immediate commit on blur (outside click / Tab) or Enter.
 * Never overwrites or locks the user's text while they are actively typing.
 */

import React, { useEffect, useRef, useState } from 'react';

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onValueChange?: (val: number) => void;
  debounceMs?: number;
  allowNegative?: boolean;
}

function isCompleteNumericDraft(raw: string): boolean {
  const s = raw.trim();
  if (s === '' || s === '.' || s === '-' || s === '-.' || s.endsWith('.')) {
    return false;
  }
  return Number.isFinite(Number(s));
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  onValueChange,
  debounceMs = 600,
  allowNegative = false,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const [draft, setDraft] = useState<string>(() => String(safeValue));
  const [blurSyncTick, setBlurSyncTick] = useState(0);

  const isFocusedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestValueRef = useRef(safeValue);
  const latestOnChangeRef = useRef(onChange);
  const latestOnValueChangeRef = useRef(onValueChange);

  latestValueRef.current = safeValue;
  latestOnChangeRef.current = onChange;
  latestOnValueChangeRef.current = onValueChange;

  const clearPendingTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Sync displayed draft from external value changes ONLY when the box is not focused
  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(String(safeValue));
    }
  }, [safeValue, blurSyncTick]);

  // Clean up debounce timer on unmount
  useEffect(() => clearPendingTimer, []);

  const commitNumber = (num: number) => {
    if (!Number.isFinite(num)) return;
    if (num === latestValueRef.current) return;

    if (latestOnValueChangeRef.current) {
      latestOnValueChangeRef.current(num);
    }
    if (latestOnChangeRef.current) {
      const syntheticEvent = {
        target: { value: String(num) },
        currentTarget: { value: String(num) },
      } as React.ChangeEvent<HTMLInputElement>;
      latestOnChangeRef.current(syntheticEvent);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
    if (!pattern.test(raw)) {
      return;
    }

    setDraft(raw);
    clearPendingTimer();

    if (isCompleteNumericDraft(raw)) {
      const parsed = Number(raw.trim());
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        commitNumber(parsed);
      }, debounceMs);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    clearPendingTimer();

    const trimmed = draft.trim();
    if (trimmed === '' || trimmed === '.' || trimmed === '-' || trimmed === '-.') {
      // Restore previous valid value if box was left completely empty/incomplete
      setDraft(String(latestValueRef.current));
    } else {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        commitNumber(parsed);
        setDraft(String(parsed));
      } else {
        setDraft(String(latestValueRef.current));
      }
    }

    // Trigger post-blur sync so any parent-side clamping reflects cleanly after leaving the box
    setBlurSyncTick((t) => t + 1);
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      clearPendingTimer();
      const trimmed = draft.trim();
      if (trimmed !== '' && trimmed !== '.' && trimmed !== '-' && trimmed !== '-.') {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          commitNumber(parsed);
          setDraft(String(parsed));
        }
      } else {
        setDraft(String(latestValueRef.current));
      }
    } else if (e.key === 'Escape') {
      clearPendingTimer();
      setDraft(String(latestValueRef.current));
    }
    onKeyDown?.(e);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={draft}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );
};
