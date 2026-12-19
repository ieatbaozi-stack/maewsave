"use client";

import { Calendar, ChevronDown } from "lucide-react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

export interface SelectFieldProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> {
  leadingIcon?: ReactNode;
  tone?: "default" | "warning";
  surface?: "elevated" | "surface";
  className?: string;
  wrapperClassName?: string;
}

export function SelectField({
  leadingIcon,
  tone = "default",
  surface = "elevated",
  className,
  wrapperClassName,
  children,
  ...props
}: SelectFieldProps) {
  const toneClasses =
    tone === "warning"
      ? "border-status-warning-border bg-status-warning-surface"
      : surface === "surface"
        ? "border-border-subtle bg-surface"
        : "border-border-subtle bg-elevated";

  const paddingLeftClass = leadingIcon ? "pl-11" : "pl-4";

  return (
    <div
      className={
        wrapperClassName
          ? `relative min-w-0 w-full ${wrapperClassName}`
          : "relative min-w-0 w-full"
      }
    >
      {leadingIcon && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 ${
            tone === "warning" ? "text-status-warning" : "text-text-secondary"
          }`}
        >
          {leadingIcon}
        </span>
      )}
      <select
        {...props}
        className={`h-12 min-h-12 w-full min-w-0 appearance-none rounded-xl border py-2.5 ${paddingLeftClass} pr-11 text-base font-medium leading-normal text-text-primary transition-colors disabled:opacity-60 ${toneClasses}${
          className ? ` ${className}` : ""
        }`}
      >
        {children}
      </select>
      <ChevronDown
        className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 ${
          tone === "warning" ? "text-status-warning" : "text-text-secondary"
        }`}
        aria-hidden="true"
      />
    </div>
  );
}

export interface DateFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> {
  surface?: "elevated" | "surface";
  className?: string;
  wrapperClassName?: string;
}

export function DateField({
  surface = "elevated",
  className,
  wrapperClassName,
  ...props
}: DateFieldProps) {
  const surfaceClass = surface === "surface" ? "bg-surface" : "bg-elevated";

  return (
    <div
      className={
        wrapperClassName
          ? `relative min-w-0 w-full ${wrapperClassName}`
          : "relative min-w-0 w-full"
      }
    >
      <Calendar
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary"
        aria-hidden="true"
      />
      <input
        {...props}
        type="date"
        className={`h-12 min-h-12 w-full min-w-0 max-w-full appearance-none rounded-xl border border-border-subtle ${surfaceClass} py-2.5 pl-11 pr-4 text-base tabular-nums font-medium leading-normal text-text-primary transition-colors disabled:opacity-60${
          className ? ` ${className}` : ""
        }`}
      />
    </div>
  );
}
