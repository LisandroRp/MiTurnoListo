import { ButtonHTMLAttributes, ReactNode, Ref } from "react";

import { cx } from "@/components/ui/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "solidSuccess";
type ButtonSize = "sm" | "md" | "lg" | "icon";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  isLoading?: boolean;
};

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-brand text-on-brand shadow-sm hover:bg-brand-hover",
  secondary: "border border-subtle bg-surface text-primary hover:bg-surface-strong",
  ghost: "text-muted hover:bg-brand-soft hover:text-primary",
  danger: "bg-danger text-on-danger hover:bg-danger-hover",
  solidSuccess: "bg-success text-on-success shadow-sm hover:brightness-90 motion-safe:transition-[filter] motion-safe:duration-150",
  success: "bg-success text-white hover:bg-success-soft hover:text-success border border-success"
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
  icon: "h-10 w-10 px-0 text-base"
};

export function Button({
  variant = "primary",
  size = "md",
  icon,
  isLoading = false,
  disabled,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      {...props}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading}
      className={cx(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg font-semibold transition-colors",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        "disabled:cursor-not-allowed disabled:opacity-55",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
    >
      {isLoading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
      ) : icon ? (
        <span className="grid place-items-center text-base" aria-hidden="true">{icon}</span>
      ) : null}
      {children}
    </button>
  );
}
