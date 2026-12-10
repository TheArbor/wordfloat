import {
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

/* ------------------------------------------------------------------ */
/* 基础组件：所有页面共用同一套视觉令牌与交互行为                        */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "md" | "sm";
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`ui-btn ui-btn--${variant} ui-btn--${size} ${className}`.trim()}
      {...rest}
    />
  );
}

export function TextInput({
  className = "",
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      className={`ui-input ${invalid ? "is-invalid" : ""} ${className}`.trim()}
      {...rest}
    />
  );
}

export function Select({
  className = "",
  invalid,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      className={`ui-select ${invalid ? "is-invalid" : ""} ${className}`.trim()}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Field(props: {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { label, hint, error, className = "", children } = props;
  return (
    <label className={`ui-field ${className}`.trim()}>
      <span className="ui-field__label">{label}</span>
      {children}
      {error ? (
        <span className="ui-field__error">{error}</span>
      ) : hint ? (
        <span className="ui-field__hint">{hint}</span>
      ) : null}
    </label>
  );
}

export function Checkbox(props: {
  label?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const { label, checked, onChange, disabled, className = "", ariaLabel } = props;
  return (
    <label className={`ui-check ${disabled ? "is-disabled" : ""} ${className}`.trim()}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="ui-check__box" aria-hidden="true" />
      {label ? <span className="ui-check__label">{label}</span> : null}
    </label>
  );
}

type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return <span className={`ui-badge ui-badge--${tone}`}>{children}</span>;
}

export function Modal(props: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { title, subtitle, onClose, children, footer, size = "md", className = "" } = props;

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="ui-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`ui-modal ui-modal--${size} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="ui-modal__head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button className="ui-icon-btn" onClick={onClose} aria-label="关闭">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path
                d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>
        <div className="ui-modal__body">{children}</div>
        {footer ? <footer className="ui-modal__foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function EmptyState(props: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ui-empty">
      <div className="ui-empty__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <path
            d="M4 7h16M4 12h10M4 17h7"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <strong>{props.title}</strong>
      {props.description ? <p>{props.description}</p> : null}
      {props.action ? <div className="ui-empty__action">{props.action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = "加载中…" }: { label?: string }) {
  return (
    <div className="ui-loading" role="status">
      <span className="ui-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Notice(props: {
  tone?: "success" | "danger" | "info";
  children: ReactNode;
  onClose?: () => void;
}) {
  const { tone = "info", children, onClose } = props;
  return (
    <div className={`ui-notice ui-notice--${tone}`} role="status">
      <span className="ui-notice__text">{children}</span>
      {onClose ? (
        <button className="ui-notice__close" onClick={onClose} aria-label="关闭提示">
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function SearchInput(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="ui-search">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
        <circle cx="7" cy="7" r="4.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
        <path d="M10.4 10.4L13.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        className="ui-input"
        value={props.value}
        placeholder={props.placeholder}
        aria-label={props.ariaLabel ?? props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.value ? (
        <button
          className="ui-search__clear"
          onClick={() => props.onChange("")}
          aria-label="清空搜索"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function DateInput(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={`ui-date ${props.value ? "" : "is-empty"}`.trim()}>
      <input
        type="date"
        className="ui-input"
        value={props.value}
        aria-label={props.ariaLabel ?? props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.value ? null : (
        <span className="ui-date__placeholder" aria-hidden="true">
          {props.placeholder ?? "选择日期"}
        </span>
      )}
    </div>
  );
}

export function Pagination(props: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { page, totalPages, onChange } = props;
  return (
    <div className="ui-pagination">
      <Button
        variant="ghost"
        size="sm"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        上一页
      </Button>
      <span className="ui-pagination__status">
        {page} / {totalPages}
      </span>
      <Button
        variant="ghost"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
      >
        下一页
      </Button>
    </div>
  );
}