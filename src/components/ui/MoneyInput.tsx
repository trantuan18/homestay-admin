import { useState, type InputHTMLAttributes } from "react";

type MoneyInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange"
> & {
  value: number | string | null | undefined;
  onChange: (value: number) => void;
  currency?: string;
  allowEmpty?: boolean;
};

const currencyFormatter = new Intl.NumberFormat("vi-VN");
const groupedAmount = /^\d{1,3}([. \u00a0\u202f])\d{3}(?:\1\d{3})*$/;

export function MoneyInput({
  value,
  onChange,
  currency = "₫",
  allowEmpty = false,
  placeholder = "0",
  className = "",
  style,
  onFocus,
  onBlur,
  ...rest
}: MoneyInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const numericValue = Math.max(0, Math.floor(Number(value) || 0));
  const editableValue = numericValue === 0 ? "" : String(numericValue);
  const formattedValue = allowEmpty && numericValue === 0 ? "" : currencyFormatter.format(numericValue);
  const draftMatchesAmount = draft !== null && Number(draft) === numericValue;
  const displayValue = draft === null
    ? formattedValue
    : draftMatchesAmount ? draft : editableValue;

  return (
    <div className="money-input-wrap" style={style}>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        className={`money-input-field ${className}`.trim()}
        value={displayValue}
        placeholder={placeholder}
        onFocus={(event) => {
          if (!event.currentTarget.readOnly) {
            setDraft(editableValue);
          }
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setDraft(null);
          onBlur?.(event);
        }}
        onChange={(event) => {
          const text = event.currentTarget.value;
          const digits = groupedAmount.test(text) ? text.replace(/\D/g, "") : text;
          if (!/^\d*$/.test(digits)) return;

          const amount = Number(digits);
          if (!Number.isSafeInteger(amount)) return;
          setDraft(digits);
          onChange(amount);
        }}
      />
      {currency && <span aria-hidden="true" className="money-input-suffix">{currency}</span>}
    </div>
  );
}
