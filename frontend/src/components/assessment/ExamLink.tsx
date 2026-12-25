'use client';
import { goTo } from './routes';

/** A real link, so it can be opened in a new tab, that switches in place. */
export default function ExamLink({
  href,
  ...rest
}: React.ComponentProps<'a'> & { href: string }) {
  return (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        goTo(href);
      }}
    />
  );
}
