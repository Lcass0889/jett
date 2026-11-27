/** Substituto de `next/link` para a demonstração publicada: navega em memória. */
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { navigate } from "./next-navigation";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | { pathname?: string; query?: Record<string, string> };
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
};

const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, replace, scroll: _scroll, prefetch: _prefetch, onClick, ...rest }, ref) {
  void _scroll;
  void _prefetch;
  const h = typeof href === "string" ? href : `${href.pathname ?? ""}${href.query ? `?${new URLSearchParams(href.query).toString()}` : ""}`;
  return (
    <a
      ref={ref}
      href={h}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0) return;
        if (h.startsWith("/")) {
          e.preventDefault();
          navigate(h, !!replace);
        }
      }}
    />
  );
});

export default Link;
