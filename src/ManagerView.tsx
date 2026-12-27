import type { RNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { candidates, changeFavorite, checkKB, openFavorite, readFavorite, slots,
  type Context, type Favorite, type Slot, type Target } from './favorites';

type Model = {
  context: Context;
  targets: Target[];
  partial: boolean;
  // null means empty. An unreadable row stays locked until the manager reopens.
  rows: (Favorite | null | undefined)[];
};
type Confirmation = { slot: Slot; next: Target | null };

async function load(plugin: RNPlugin, signal: AbortSignal): Promise<Model> {
  const { contextData: context } = await plugin.widget.getWidgetContext<WidgetLocation.Popup>() as { contextData: Context };
  if (context.slot != null && !slots.includes(context.slot)) throw new Error('Invalid favorite');
  await checkKB(plugin, context.kb);
  signal.throwIfAborted();
  const [choices, rows] = await Promise.all([
    candidates(plugin, context, signal),
    Promise.all(slots.map(slot => readFavorite(plugin, context.kb, slot, signal).catch(() => undefined))),
  ]);
  signal.throwIfAborted();
  await checkKB(plugin, context.kb);
  return { context, rows, ...choices };
}

function identity(id: string) { return `…${id.slice(-6)}`; }

export function ManagerView({ plugin }: { plugin: RNPlugin }) {
  const dialog = useRef<HTMLElement>(null);
  const pending = useRef<AbortController>();
  const closing = useRef(false);
  const [model, setModel] = useState<Model>();
  const [selected, select] = useState('');
  const [confirmation, confirm] = useState<Confirmation>();
  const restore = useRef<Slot>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const target = model?.targets.find(item => item.id === selected);

  function focusRow(slot: Slot) {
    const row = dialog.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    (row?.querySelector<HTMLElement>('[data-assign]:enabled, [data-open], [data-confirm], [data-clear]') ?? row)?.focus();
  }

  useLayoutEffect(() => {
    const controller = new AbortController();
    pending.current = controller;
    dialog.current?.focus();
    load(plugin, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      const slot = data.context.slot;
      if (data.targets.length === 1) select(data.targets[0].id);
      if (slot && data.rows[slot - 1] !== undefined) {
        const reason = data.rows[slot - 1] ? 'could not open' : 'is empty';
        setStatus(`Favorite ${slot} ${reason}.` + (data.targets.length ? ' Choose a document to assign here.' : ''));
      }
      setModel(data);
      if (data.targets.length > 1) dialog.current?.querySelector('select')?.focus();
      else focusRow(slot ?? 1);
    }, () => {
      if (!controller.signal.aborted) setError('Could not load favorites. Check permissions and reopen in the intended knowledge base.');
    });
    // Abort synchronously on unmount, before any waiting SDK call can resume.
    return () => { pending.current?.abort(); };
  }, [plugin]);

  useLayoutEffect(() => {
    if (busy) dialog.current?.querySelector('button')?.focus();
  }, [busy]);

  function begin() {
    pending.current = new AbortController();
    setBusy(true);
    setError('');
    setStatus('');
    return pending.current.signal;
  }

  async function close(restoreFocus = true) {
    if (closing.current) return;
    closing.current = true;
    pending.current?.abort();
    setBusy(true);
    try {
      await plugin.widget.closePopup(restoreFocus);
    } catch {
      if (!dialog.current) return;
      closing.current = false;
      setBusy(false);
      confirm(undefined);
      setError('Could not close the manager. Try Close again or reopen it to refresh your favorites.');
    }
  }

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      void close();
    }
    if (event.key !== 'Tab') return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,select:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === event.currentTarget || (event.target as HTMLElement).tabIndex < 0 ||
        event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  async function save(slot: Slot, next: Target | null) {
    if (!model || busy) return;
    const previous = model.rows[slot - 1];
    if (previous === undefined) return;
    const signal = begin();
    try {
      await changeFavorite(plugin, model.context.kb, slot, previous, next, signal);
      if (signal.aborted) return;
      const rows = model.rows.slice();
      rows[slot - 1] = next;
      setModel({ ...model, rows });
      setStatus(next ? `Saved favorite ${slot} · ${identity(next.id)}` : `Cleared favorite ${slot}.`);
    } catch {
      if (!signal.aborted) setError('Could not save. Reopen Manage favorites to refresh the document and knowledge base.');
    } finally {
      if (!signal.aborted) {
        confirm(undefined);
        setBusy(false);
        focusRow(slot);
      }
    }
  }

  async function open(slot: Slot, item: Favorite) {
    if (!model || busy) return;
    const signal = begin();
    try {
      await openFavorite(plugin, model.context.kb, slot, item.id, signal);
      if (!signal.aborted) await close(false);
    } catch {
      if (signal.aborted) return;
      setError(`Cannot open favorite ${slot}. Check access and reopen the manager in the intended knowledge base.`);
      setBusy(false);
      focusRow(slot);
    }
  }

  function review(slot: Slot, next: Target | null) {
    setError('');
    setStatus('');
    confirm({ slot, next });
  }

  useEffect(() => {
    if (confirmation) {
      restore.current = confirmation.slot;
      dialog.current?.querySelector<HTMLButtonElement>('[data-cancel]')?.focus();
    } else if (restore.current) {
      focusRow(restore.current);
      restore.current = undefined;
    }
  }, [confirmation]);

  return <section className="fdh" role="dialog" aria-modal="true" aria-labelledby="fdh-title"
    tabIndex={-1} ref={dialog} onKeyDown={handleKey}>
    <header><h1 id="fdh-title">Manage favorites</h1><button onClick={() => void close()}>Close</button></header>
    {!model && !error && <p role="status">Loading favorites…</p>}
    {model && <>
      <div className="fdh-target">
        <label htmlFor={model.targets.length > 1 ? 'fdh-choice' : undefined}>Document to save</label>
        {model.targets.length > 1 && <select id="fdh-choice" value={selected} disabled={busy || !!confirmation}
          onChange={event => select(event.target.value)}>
          <option value="">Choose a document…</option>
          {model.targets.map(item => <option key={item.id} value={item.id}>
            {item.source} · {item.title} · {identity(item.id)}
          </option>)}
        </select>}
        {target && <div><strong className="fdh-title" title={target.title}>{target.title}</strong> <small>{target.source} · {identity(target.id)}</small></div>}
        {!model.targets.length && <p>Open a document, then run Manage favorites again to assign it.</p>}
        {model.partial && <p>Some locations were skipped. Focus the document and reopen to include it.</p>}
      </div>
      <ol aria-label="Favorite documents" aria-busy={busy}>
        {slots.map(slot => {
          const item = model.rows[slot - 1];
          const disabled = busy || !!confirmation;
          return <li key={slot} data-slot={slot} tabIndex={-1} className={slot === model.context.slot ? 'fdh-current' : ''}>
            <span className="fdh-number">{slot}</span>
            {item === undefined ? <span className="fdh-name">Read failed. Reopen to retry.</span> :
              confirmation?.slot === slot ? <>
              <span className="fdh-name fdh-title">{confirmation.next ? `Replace with “${confirmation.next.title}”?` : `Clear “${item?.title ?? 'Unavailable'}”?`}</span>
              <button data-cancel disabled={busy} onClick={() => { confirm(undefined); }}>Cancel</button>
              <button data-confirm className="fdh-action" disabled={busy} onClick={() => save(slot, confirmation.next)}>
                {confirmation.next ? 'Replace' : 'Clear'}
              </button>
            </> : <>
              {item?.title ? <button data-open className="fdh-name fdh-link" disabled={disabled}
                aria-label={`Open favorite ${slot}: ${item.title}, ${identity(item.id)}`} onClick={() => open(slot, item)}>
                <span className="fdh-title" title={item.title}>{item.title}</span><small>{identity(item.id)}</small>
              </button> : <span className="fdh-name">{item ? 'Unavailable' : 'Empty'}</span>}
              {item && <button data-clear disabled={disabled} aria-label={`Clear favorite ${slot}`}
                onClick={() => review(slot, null)}>Clear</button>}
              {target && item?.id === target.id ? <small>Saved</small> :
                <button data-assign className="fdh-action" disabled={disabled || !target}
                  aria-label={`${item ? 'Replace' : 'Assign'} favorite ${slot}`}
                  onClick={() => target && (item ? review(slot, target) : save(slot, target))}>
                  {item ? 'Replace' : 'Assign'}
                </button>}
            </>}
          </li>;
        })}
      </ol>
    </>}
    <div role="status">{!error && status}</div>
    {error && <p role="alert">{error}</p>}
    <footer>Default: <b>Ctrl + Shift + 1–5</b>. If blocked, run <b>Open favorite</b> in the omnibar. Remap in Settings → Keyboard Shortcuts.</footer>
  </section>;
}
