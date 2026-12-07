import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

const dialogs: Array<() => void> = [];
export function dismissTopModal() {
  const close = dialogs.at(-1);
  if (!close) return false;
  close();
  return true;
}

const focusable = 'a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

export function AppModal({ title, onClose, children, className = '', initialFocus, restoreFocusRef, titleClassName, role = 'dialog', descriptionId }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  initialFocus?: string;
  restoreFocusRef?: RefObject<HTMLElement | null>;
  titleClassName?: string;
  role?: 'dialog' | 'alertdialog';
  descriptionId?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = restoreFocusRef?.current ?? (document.activeElement as HTMLElement | null);
    const cancel = () => close.current();
    const viewport = window.visualViewport;
    const fit = () => {
      const height = viewport?.scale === 1 ? viewport.height : window.innerHeight;
      dialog.style.setProperty('--app-modal-height', `${height}px`);
    };
    dialogs.push(cancel);
    document.documentElement.classList.add('has-app-modal');
    dialog.showModal();
    fit();
    viewport?.addEventListener('resize', fit);
    window.addEventListener('resize', fit);
    (initialFocus && dialog.querySelector<HTMLElement>(initialFocus) || dialog.querySelector<HTMLElement>('h2'))?.focus({ preventScroll: true });
    return () => {
      const index = dialogs.indexOf(cancel);
      if (index !== -1) dialogs.splice(index, 1);
      if (!dialogs.length) document.documentElement.classList.remove('has-app-modal');
      viewport?.removeEventListener('resize', fit);
      window.removeEventListener('resize', fit);
      if (dialog.open) dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [initialFocus, restoreFocusRef]);
  return <dialog ref={ref} className={`app-modal ${className}`} role={role} aria-modal="true" aria-labelledby={id} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); close.current(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(focusable)).filter(el => el.getClientRects().length && el.tabIndex >= 0);
      const current = document.activeElement as HTMLElement;
      const index = items.indexOf(current);
      if (!items.length) { event.preventDefault(); event.currentTarget.querySelector<HTMLElement>('h2')?.focus(); }
      else if (index < 0 || (event.shiftKey ? index === 0 : index === items.length - 1)) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    }}>
    <h2 className={titleClassName} tabIndex={-1} id={id}>{title}</h2>
    {children}
  </dialog>;
}
