"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Info, Loader2, Minus, X, XCircle } from "lucide-react";

export const cx = clsx;

// ---------------------------------------------------------------- Button
type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
const variantCls: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-600 active:bg-brand-700 shadow-sm",
  secondary: "bg-surface text-ink border border-line hover:bg-canvas",
  ghost: "text-ink-2 hover:bg-line-2",
  danger: "bg-bad text-white hover:bg-red-800",
  subtle: "bg-brand-50 text-brand-700 hover:bg-brand-100 un:text-ink",
};
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm" | "md";
  loading?: boolean;
  icon?: ReactNode;
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] motion-safe:active:scale-[0.97] disabled:active:scale-100",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variantCls[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon,
  children,
  className,
}: {
  href: string;
  variant?: Variant;
  size?: "sm" | "md";
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] motion-safe:active:scale-[0.97]",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variantCls[variant],
        className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------- Card
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("ui-card min-w-0 rounded-2xl border border-line bg-surface", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, actions, icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <span className="mt-0.5 text-brand un:text-ink-3">{icon}</span>}
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("p-5", className)}>{children}</div>;
}

// ---------------------------------------------------------------- Badge
export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "purple";
const toneCls: Record<Tone, string> = {
  neutral: "bg-line-2 text-ink-2 border-line",
  success: "bg-ok-50 text-ok border-green-200",
  warning: "bg-warn-50 text-warn border-amber-200",
  danger: "bg-bad-50 text-bad border-red-200",
  info: "bg-info-50 text-info border-blue-200",
  purple: "bg-brand-50 text-brand-700 border-brand-100 un:border-line un:text-ink-2",
};
const toneIcon: Partial<Record<Tone, ReactNode>> = {
  success: <CheckCircle2 className="size-3.5" aria-hidden />,
  warning: <AlertTriangle className="size-3.5" aria-hidden />,
  danger: <XCircle className="size-3.5" aria-hidden />,
};
/** Badge sempre com texto; ícone reforça o significado sem depender só da cor. */
export function Badge({ tone = "neutral", children, icon, withIcon = true, className }: { tone?: Tone; children: ReactNode; icon?: ReactNode; withIcon?: boolean; className?: string }) {
  const toneIconEl = !icon && withIcon ? toneIcon[tone] : null;
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium un:rounded-md", toneCls[tone], className)}>
      {icon ?? toneIconEl}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- Form fields
export function Field({ label, hint, error, children, htmlFor, required }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-ink-2">
        {label}
        {required && <span className="text-bad"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-ink-3">{hint}</p>}
      {error && (
        <p className="flex items-center gap-1 text-xs text-bad" role="alert">
          <XCircle className="size-3.5" aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

const inputBase =
  "w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-line-2";
const inputInvalid = "!border-bad focus:!border-bad focus:!ring-bad/15 focus-visible:!outline-bad";

type FormEl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Texto em português, direto, para o motivo de o campo não ter passado. */
function validationText(el: FormEl): string {
  const v = el.validity;
  // nome do campo: o rótulo visível ou, sem ele, o aria-label (sem "*" e "(opcional)")
  const label = (el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? "")
    .replace(/\s*\*\s*$/, "")
    .replace(/\s*\(opcional\)\s*$/i, "")
    .trim();
  const type = (el as HTMLInputElement).type;
  if (v.valueMissing) {
    if (el instanceof HTMLSelectElement) return label ? `Escolha uma opção em “${label}”.` : "Escolha uma opção.";
    if (type === "email") return "Informe o e-mail.";
    if (type === "password") return "Informe a senha.";
    return label ? `Preencha “${label}”.` : "Preencha este campo.";
  }
  if (v.typeMismatch && type === "email") return "Digite um e-mail válido, como nome@loja.com.br.";
  if (v.typeMismatch && type === "url") return "Digite um endereço válido, começando com https://.";
  if (v.tooShort) return `Use pelo menos ${(el as HTMLInputElement).minLength} caracteres.`;
  if (v.tooLong) return `Use no máximo ${(el as HTMLInputElement).maxLength} caracteres.`;
  if (v.rangeUnderflow) return `O valor mínimo é ${(el as HTMLInputElement).min}.`;
  if (v.rangeOverflow) return `O valor máximo é ${(el as HTMLInputElement).max}.`;
  if (v.badInput) return "Digite um número válido.";
  if (v.stepMismatch) return "Use um valor válido para este campo.";
  if (v.patternMismatch) return el.title || "Confira o formato deste campo.";
  return el.validationMessage;
}

/**
 * Troca o balão do navegador ("Preencha este campo.") por uma mensagem da própria interface, abaixo do campo;
 * leva o foco ao primeiro campo com problema e some ao corrigir. Vale na demonstração e no sistema real.
 */
function useFieldValidation<E extends FormEl>(props: {
  onInvalid?: React.FormEventHandler<E>;
  onInput?: React.FormEventHandler<E>;
  onChange?: React.ChangeEventHandler<E>;
  "aria-describedby"?: string;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const errId = useId();
  const clear = (el: E) => {
    if (msg && el.validity.valid) setMsg(null);
    else if (msg) setMsg(validationText(el));
  };
  return {
    msg,
    errId,
    handlers: {
      onInvalid: (e: React.FormEvent<E>) => {
        props.onInvalid?.(e);
        const el = e.currentTarget;
        e.preventDefault();
        setMsg(validationText(el));
        if (el.form?.querySelector(":invalid") === el) el.focus();
      },
      onInput: (e: React.FormEvent<E>) => {
        props.onInput?.(e);
        clear(e.currentTarget);
      },
      onChange: (e: React.ChangeEvent<E>) => {
        props.onChange?.(e);
        clear(e.currentTarget);
      },
      "aria-invalid": msg ? true : undefined,
      "aria-describedby": cx(props["aria-describedby"], msg && errId) || undefined,
    },
  };
}

function FieldMessage({ id, msg }: { id: string; msg: string | null }) {
  if (!msg) return null;
  return (
    <p id={id} className="v2-fade-in mt-1.5 flex items-start gap-1.5 text-[13px] font-medium leading-snug text-bad">
      <AlertCircle className="mt-px size-4 shrink-0" aria-hidden />
      {msg}
    </p>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  const { msg, errId, handlers } = useFieldValidation<HTMLInputElement>(rest);
  return (
    <>
      <input ref={ref} className={cx(inputBase, "h-10", msg && inputInvalid, className)} {...rest} {...handlers} />
      <FieldMessage id={errId} msg={msg} />
    </>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  const { msg, errId, handlers } = useFieldValidation<HTMLTextAreaElement>(rest);
  return (
    <>
      <textarea ref={ref} className={cx(inputBase, "min-h-24 py-2", msg && inputInvalid, className)} {...rest} {...handlers} />
      <FieldMessage id={errId} msg={msg} />
    </>
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  const { msg, errId, handlers } = useFieldValidation<HTMLSelectElement>(rest);
  return (
    <>
      <select ref={ref} className={cx(inputBase, "h-10 pr-8", msg && inputInvalid, className)} {...rest} {...handlers}>
        {children}
      </select>
      <FieldMessage id={errId} msg={msg} />
    </>
  );
});

export function Checkbox({ label, checked, onChange, id, hint }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; id?: string; hint?: ReactNode }) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <div className="flex items-start gap-2">
      <input id={cid} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 rounded border-line accent-[var(--color-brand)]" />
      <label htmlFor={cid} className="text-sm text-ink-2">
        {label}
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </label>
    </div>
  );
}

// ---------------------------------------------------------------- Tabs
export type TabItem = { key: string; label: ReactNode; count?: number; href?: string };
/** Em telas estreitas, rola a barra de abas para a aba aberta ficar à vista. */
function useRevealActive(active: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const tab = box?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!box || !tab || box.scrollWidth <= box.clientWidth) return;
    const left = tab.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    if (left < box.scrollLeft || left + tab.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = Math.max(0, left - 16);
  }, [active]);
  return ref;
}

export function Tabs({ items, active, onChange, className }: { items: TabItem[]; active: string; onChange?: (k: string) => void; className?: string }) {
  // a aba clicada já aparece selecionada enquanto a página carrega; quando `active` muda, volta a valer o que veio do servidor
  const [picked, setPicked] = useState<{ key: string; from: string } | null>(null);
  const shown = picked && picked.from === active ? picked.key : active;
  const boxRef = useRevealActive(shown);
  return (
    <div ref={boxRef} className={cx("-mx-1 overflow-x-auto scroll-thin", className)}>
      <div
        role="tablist"
        className="flex min-w-max gap-1 border-b border-line px-1"
        onKeyDown={(e) => {
          // ←/→ movem entre as abas (padrão de tablist)
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
          const i = tabs.indexOf(document.activeElement as HTMLElement);
          if (i < 0) return;
          e.preventDefault();
          tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]?.focus();
        }}
      >
        {items.map((t) => {
          const isActive = t.key === shown;
          const cls = cx(
            "relative -mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors v2-tab",
            isActive ? "border-brand text-brand-700" : "border-transparent text-ink-3 hover:text-ink",
          );
          const content = (
            <>
              {t.label}
              {t.count !== undefined && (
                <span className={cx("rounded-full px-1.5 text-xs tabular", isActive ? "bg-brand-50 text-brand-700" : "bg-line-2 text-ink-3")}>{t.count}</span>
              )}
            </>
          );
          return t.href ? (
            <Link key={t.key} href={t.href} role="tab" aria-selected={isActive} className={cls}>
              {content}
            </Link>
          ) : (
            <button key={t.key} type="button" role="tab" aria-selected={isActive} className={cls} onClick={() => {
              if (t.key !== active) setPicked({ key: t.key, from: active });
              onChange?.(t.key);
            }}>
              {content}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Table
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("relative overflow-x-auto scroll-thin", className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className, align = "left", onClick, sorted }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center"; onClick?: () => void; sorted?: "asc" | "desc" | null }) {
  return (
    <th
      scope="col"
      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
      className={cx(
        "whitespace-nowrap border-b border-line bg-surface px-3 py-2.5 text-[12.5px] font-semibold text-ink-3",
        align === "left" && "",
        align === "left" && "v2:text-left",
        align === "right" && "text-right",
        align === "center" && "text-center",
        onClick && "cursor-pointer select-none hover:text-ink",
        className,
      )}
      onClick={onClick}
    >
      {children}
      {sorted && (sorted === "asc" ? <ChevronUp className="ml-0.5 inline size-3.5 align-[-2px]" aria-hidden /> : <ChevronDown className="ml-0.5 inline size-3.5 align-[-2px]" aria-hidden />)}
    </th>
  );
}
export function Td({ children, className, align = "left", colSpan }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center"; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cx("border-b border-line-2 px-3 py-3 align-middle text-ink", align === "right" && "text-right tabular", align === "center" && "text-center", className)}>
      {children}
    </td>
  );
}
export function Tr({ children, onClick, className, selected }: { children: ReactNode; onClick?: () => void; className?: string; selected?: boolean }) {
  return (
    <tr onClick={onClick} className={cx(onClick && "cursor-pointer", "transition-colors hover:bg-canvas", selected && "bg-brand-50/60", className)}>
      {children}
    </tr>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-[13px] text-ink-3">
      <span className="tabular">
        {from}–{to} de {total.toLocaleString("pt-BR")}
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Página anterior" icon={<ChevronLeft className="size-4" />} />
        <span className="px-2 tabular">
          {page} / {pages}
        </span>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Próxima página" icon={<ChevronRight className="size-4" />} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Figure
/**
 * Valor de indicador. Em reais, separa "R$" e centavos em spans para a nova interface (v2)
 * desenhá-los como etiqueta de preço; o texto lido continua idêntico ("R$ 10.624,00").
 */
export function Figure({ value }: { value: ReactNode }) {
  if (typeof value !== "string") return <>{value}</>;
  const m = value.match(/^(-?)R\$\s?([\d.]+),(\d{2})$/);
  if (!m) return <>{value}</>;
  return (
    <>
      <span className="money-cur">{m[1]}R$ </span>
      {m[2]}
      <span className="money-cents">,{m[3]}</span>
    </>
  );
}

// ---------------------------------------------------------------- Stat
export function Stat({
  label,
  value,
  hint,
  icon,
  tone = "neutral",
  href,
  footnote,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  href?: string;
  footnote?: ReactNode;
}) {
  const iconTone: Record<Tone, string> = {
    neutral: "bg-line-2 text-ink-2",
    success: "bg-ok-50 text-ok",
    warning: "bg-warn-50 text-warn",
    danger: "bg-bad-50 text-bad",
    info: "bg-info-50 text-info",
    purple: "bg-brand-50 text-brand",
  };
  const inner = (
    <Card className={cx("h-full p-4", href && "transition-colors hover:border-brand/40")}>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink-3">
        {icon && <span className={cx("shrink-0 [&>svg]:size-4 v2:hidden", iconTone[tone].split(" ")[1])} aria-hidden>{icon}</span>}
        {label}
      </p>
      <p className="mt-2 text-[26px] font-bold leading-none tracking-tight text-ink tabular">
        <Figure value={value} />
      </p>
      {hint && <p className="mt-2 text-xs text-ink-3">{hint}</p>}
      {footnote && <p className="mt-2 border-t border-line-2 pt-2 text-[11px] text-ink-3 v2:hidden">{footnote}</p>}
    </Card>
  );
  return href ? (
    <Link href={href} className="block h-full rounded-xl">
      {inner}
    </Link>
  ) : (
    inner
  );
}

// ---------------------------------------------------------------- Page header / empty
export function PageHeader({ title, subtitle, actions, breadcrumb }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; breadcrumb?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {breadcrumb && <div className="mb-1 text-[13px] text-ink-3">{breadcrumb}</div>}
        <h1 className="text-[22px] font-bold tracking-tight text-ink sm:text-[26px] un:font-medium un:tracking-normal sm:un:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid size-11 place-items-center rounded-full bg-brand-50 text-brand">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-ink-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  const icon = tone === "danger" ? <XCircle className="size-4" /> : tone === "warning" ? <AlertTriangle className="size-4" /> : tone === "success" ? <CheckCircle2 className="size-4" /> : <Info className="size-4" />;
  return (
    <div className={cx("flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm", toneCls[tone], className)} role={tone === "danger" ? "alert" : "status"}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-[13px] leading-relaxed opacity-90">{children}</div>}
      </div>
    </div>
  );
}


/**
 * Mantém algo na tela enquanto faz a animação de saída (janelas, painéis).
 * `mounted`: ainda deve ser desenhado; `closing`: está saindo (use a classe de saída). Reabrir no meio cancela a saída.
 */
export function usePresence(open: boolean, exitMs: number) {
  const [state, setState] = useState({ open, mounted: open, closing: false });
  if (state.open !== open) setState({ open, mounted: open || state.mounted, closing: !open && state.mounted });
  useEffect(() => {
    if (!state.closing) return;
    const t = setTimeout(() => setState((s) => (s.closing ? { ...s, mounted: false, closing: false } : s)), exitMs);
    return () => clearTimeout(t);
  }, [state.closing, exitMs]);
  return { mounted: state.mounted, closing: state.closing };
}

// ---------------------------------------------------------------- Modal
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>("input,select,textarea,button:not([data-close])");
      el?.focus();
    }, 20);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [open, onClose]);
  const { mounted, closing } = usePresence(open, 200);
  if (!mounted) return null;
  const w = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }[size];
  return (
    <div
      className={cx("fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4", closing ? "pointer-events-none v2-fade-out" : "v2-fade-in")}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} className={cx("flex max-h-[92vh] w-full flex-col overscroll-contain rounded-t-2xl bg-surface shadow-[var(--shadow-pop)] sm:rounded-2xl", closing ? "v2-dialog-out" : "v2-dialog-in", w)}>
        <div className="flex items-start justify-between gap-3 border-b border-line-2 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}
          </div>
          <button data-close type="button" onClick={onClose} className="rounded-md p-1 text-ink-3 hover:bg-line-2 hover:text-ink" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line-2 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  danger,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Voltar
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm text-ink-2">{description}</div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Toast
type ToastItem = { id: number; tone: Tone; text: string; leaving?: boolean };
const ToastCtx = createContext<(text: string, tone?: Tone) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: Tone = "success") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, tone, text }]);
    setTimeout(() => setItems((s) => s.map((t) => (t.id === id ? { ...t, leaving: true } : t))), 4200);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4200 + 170);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx("pointer-events-auto rounded-lg border bg-surface px-4 py-3 text-sm shadow-lg", t.leaving ? "v2-toast-out" : "v2-toast-in", toneCls[t.tone])}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------------------------------------------------------- misc
export function KeyValue({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-1 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs text-ink-3">{k}</dt>
          <dd className="mt-0.5 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700 un:text-ink-2" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials || "?"}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("size-5 animate-spin text-brand", className)} aria-label="Carregando" />;
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cx("mb-2 text-[13px] font-semibold text-ink-2", className)}>{children}</h3>;
}

/** Faixa de indicadores num único painel, separados por divisórias finas (evita a grade de cards idênticos). */
export function StatStrip({ items, className, cols = "xl:grid-cols-6" }: { items: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: Tone }[]; className?: string; cols?: string }) {
  const toneText: Record<Tone, string> = { neutral: "text-ink", success: "text-ok", warning: "text-warn", danger: "text-bad", info: "text-info", purple: "text-brand-700" };
  return (
    <div className={cx("grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line-2 md:grid-cols-3", cols, className)}>
      {items.map((it, i) => {
        const body = (
          <>
            <p className="text-[13px] font-medium text-ink-3">{it.label}</p>
            <p className={cx("mt-1.5 text-[22px] font-bold leading-tight tracking-tight tabular sm:text-2xl", toneText[it.tone ?? "neutral"])}>
              <Figure value={it.value} />
            </p>
            {it.hint && <p className="mt-1 text-xs leading-snug text-ink-3">{it.hint}</p>}
          </>
        );
        return it.href ? (
          <Link key={i} href={it.href} className="block min-w-0 bg-surface p-4 transition-colors hover:bg-canvas sm:p-5">
            {body}
          </Link>
        ) : (
          <div key={i} className="min-w-0 bg-surface p-4 sm:p-5">
            {body}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- nova interface (v2): indicadores
/**
 * Variação em relação ao período anterior. `inverse`: subir é ruim (ex.: estoque baixo).
 * Com base anterior muito pequena, percentual engana (▲786%): mostra a diferença absoluta.
 */
export function Delta({ current, previous, inverse, suffix = "vs. período anterior", format }: { current: number; previous: number; inverse?: boolean; suffix?: string; format?: (n: number) => string }) {
  if (!previous && !current) return <span className="text-[12.5px] text-ink-3">sem movimento</span>;
  if (!previous) return <span className="text-[12.5px] text-ink-3">sem base para comparar</span>;
  const pctChange = ((current - previous) / Math.abs(previous)) * 100;
  const flat = Math.abs(pctChange) < 0.5;
  const good = inverse ? pctChange < 0 : pctChange > 0;
  const diff = current - previous;
  const absolute = Math.abs(pctChange) >= 300 && format;
  const shown = absolute ? `${diff > 0 ? "+" : "−"}${format!(Math.abs(diff))}` : `${Math.abs(pctChange).toLocaleString("pt-BR", { maximumFractionDigits: pctChange > -10 && pctChange < 10 ? 1 : 0 })}%`;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-ink-3">
      <span className={cx("inline-flex items-center gap-0.5 rounded-[5px] px-1 font-semibold tabular", flat ? "bg-line-2 text-ink-2" : good ? "bg-ok-50 text-ok" : "bg-bad-50 text-bad")}>
        {flat ? <Minus className="size-3" aria-hidden /> : pctChange > 0 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
        <span className="sr-only">{flat ? "estável" : pctChange > 0 ? "alta de" : "queda de"}</span> {flat ? "0%" : shown}
      </span>
      {suffix}
    </span>
  );
}

/** Minigráfico de linha (SVG puro, escala única, último ponto destacado). */
export function Sparkline({ data, className, label }: { data: number[]; className?: string; label?: string }) {
  const w = 120;
  const h = 32;
  if (data.length < 2) return null;
  const max = Math.max(...data);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 2 - ((v - min) / span) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w},${h} L0,${h} Z`;
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cx("h-8 w-full overflow-visible", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={area} fill="var(--color-brand)" opacity="0.08" />
      <path d={line} fill="none" stroke="var(--color-brand)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.5" fill="var(--color-surface)" stroke="var(--color-brand)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Indicador principal: rótulo, valor, variação e tendência. */
export function Kpi({ label, value, delta, trend, hint, href, tone = "neutral", className }: { label: string; value: ReactNode; delta?: ReactNode; trend?: number[]; hint?: ReactNode; href?: string; tone?: Tone; className?: string }) {
  const toneText: Record<Tone, string> = { neutral: "text-ink", success: "text-ok", warning: "text-warn", danger: "text-bad", info: "text-info", purple: "text-brand-700" };
  const body = (
    <Card className={cx("flex h-full flex-col p-3.5 sm:p-4", href && "transition-colors duration-150 group-hover:border-[#c8d0d7]", !href && className)}>
      <p className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-ink-3">
        {label}
        {href && <ChevronRight className="size-3.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
      </p>
      <p className={cx("mt-2 font-figures text-[26px] font-semibold leading-none tabular sm:text-[30px]", toneText[tone])}>
        <Figure value={value} />
      </p>
      <div className="mt-2 min-h-[18px]">{delta ?? (hint && <span className="text-[12px] text-ink-3">{hint}</span>)}</div>
      {trend && trend.length > 1 && <Sparkline data={trend} className="mt-auto pt-3" />}
    </Card>
  );
  return href ? (
    <Link href={href} className={cx("group block h-full rounded-xl", className)}>
      {body}
    </Link>
  ) : (
    body
  );
}

/** Botões segmentados para escolher uma opção entre poucas (ex.: período). */
/** Tópicos dentro de uma aba: fica logo abaixo das abas principais, num desenho mais leve para não competir com elas. */
export function SubTabs({ items, active, onChange, label, className }: { items: { key: string; label: string; count?: number }[]; active: string; onChange: (k: string) => void; label: string; className?: string }) {
  const boxRef = useRevealActive(active);
  return (
    <div ref={boxRef} className={cx("-mx-1 overflow-x-auto px-1 scroll-thin", className)}>
      <div
        role="tablist"
        aria-label={label}
        className="inline-flex min-w-max gap-0.5 rounded-lg border border-line bg-line-2/60 p-0.5"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
          const i = tabs.indexOf(document.activeElement as HTMLElement);
          if (i < 0) return;
          e.preventDefault();
          tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]?.focus();
        }}
      >
        {items.map((t) => {
          const on = t.key === active;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(t.key)}
              className={cx(
                "flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors duration-150 pointer-coarse:h-10",
                on ? "bg-surface text-ink shadow-[var(--shadow-raised)]" : "text-ink-3 hover:text-ink",
              )}
            >
              {t.label}
              {t.count !== undefined && <span className={cx("rounded-full px-1.5 text-xs tabular", on ? "bg-brand-50 text-brand-700" : "bg-line text-ink-3")}>{t.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Segmented({ options, value, onChange, label }:{ options: { key: string; label: string }[]; value: string; onChange: (k: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-line bg-line-2/60 p-0.5">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={cx("h-8 rounded-md px-3 text-[13px] font-medium transition-colors duration-150 pointer-coarse:h-10", on ? "bg-surface text-ink shadow-[var(--shadow-raised)]" : "text-ink-3 hover:text-ink")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
