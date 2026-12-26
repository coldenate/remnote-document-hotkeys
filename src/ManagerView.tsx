import type { RNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { candidates, changeFavorite, checkKB, lookupDocument, readFavorite, slots,
  type Context, type Favorite, type Slot, type Target } from './favorites';

type Model = {
  context: Context;
  targets: Target[];
  partial: boolean;
  rows: (Favorite | null)[];
};
type Confirmation = { slot: Slot; next: Target | null };

async function load(plugin: RNPlugin): Promise<Model> {
  const { contextData: context } = await plugin.widget.getWidgetContext<WidgetLocation.Popup>() as { contextData: Context };
  await checkKB(plugin, context.kb);
  const [choices, rows] = await Promise.all([
    candidates(plugin, context),
    Promise.all(slots.map(slot => readFavorite(plugin, context.kb, slot))),
  ]);
  await checkKB(plugin, context.kb);
  return { context, rows, ...choices };
}

function identity(id: string) { return `…${id.slice(-6)}`; }

export function ManagerView({ plugin }: { plugin: RNPlugin }) {
  const dialog = useRef<HTMLElement>(null);
  const alive = useRef(true);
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

  useEffect(() => {
    alive.current = true;
    dialog.current?.focus();
    load(plugin).then(data => {
      if (!alive.current) return;
      const slot = data.context.slot;
      if (data.targets.length === 1) select(data.targets[0].id);
      if (slot) {
        const reason = data.rows[slot - 1] ? 'could not open' : 'is empty';
        setStatus(`Favorite ${slot} ${reason}. Choose a document to assign here.`);
      }
      setModel(data);
      if (data.targets.length > 1) dialog.current?.querySelector('select')?.focus();
      else focusRow(slot ?? 1);
    }, () => {
      if (alive.current) setError('Could not load favorites. Check permissions and reopen in the intended knowledge base.');
    });
    return () => { alive.current = false; };
  }, [plugin]);

  function close() { void plugin.widget.closePopup(true); }

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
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
    setBusy(true);
    setError('');
    try {
      await changeFavorite(plugin, model.context.kb, slot, model.rows[slot - 1], next);
      if (!alive.current) return;
      const rows = model.rows.slice();
      rows[slot - 1] = next;
      setModel({ ...model, rows });
      setStatus(next ? `Saved “${next.title}” to favorite ${slot}.` : `Cleared favorite ${slot}.`);
    } catch {
      if (alive.current) setError('Could not save. Reopen Manage favorites to refresh the document and knowledge base.');
    } finally {
      if (alive.current) {
        confirm(undefined);
        setBusy(false);
        focusRow(slot);
      }
    }
  }

  async function open(slot: Slot, item: Favorite) {
    if (!model || busy) return;
    setBusy(true);
    setError('');
    try {
      const rem = await lookupDocument(plugin, item.id);
      if (!rem) throw new Error('Unavailable');
      await checkKB(plugin, model.context.kb);
      if (!alive.current) return;
      await rem.openRemAsPage();
      if (alive.current) await plugin.widget.closePopup(false);
    } catch {
      if (!alive.current) return;
      setError(`Cannot open favorite ${slot}. Replace it or clear the slot.`);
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
    <header><h1 id="fdh-title">Manage favorites</h1><button onClick={close}>Close</button></header>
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
        {target && <div><strong>{target.title}</strong> <small>{target.source} · {identity(target.id)}</small></div>}
        {!model.targets.length && <p>Open a document, then run Manage favorites again to assign it.</p>}
        {model.partial && <p>Some locations were skipped. Focus the document and reopen to include it.</p>}
      </div>
      <ol aria-label="Favorite documents" aria-busy={busy}>
        {slots.map(slot => {
          const item = model.rows[slot - 1];
          const disabled = busy || !!confirmation;
          return <li key={slot} data-slot={slot} tabIndex={-1} className={slot === model.context.slot ? 'fdh-current' : ''}>
            <span className="fdh-number">{slot}</span>
            {confirmation?.slot === slot ? <>
              <span className="fdh-name">{confirmation.next ? `Replace with “${confirmation.next.title}”?` : `Clear “${item?.title ?? 'Unavailable'}”?`}</span>
              <button data-cancel disabled={busy} onClick={() => { confirm(undefined); }}>Cancel</button>
              <button data-confirm className="fdh-action" disabled={busy} onClick={() => save(slot, confirmation.next)}>
                {confirmation.next ? 'Replace' : 'Clear'}
              </button>
            </> : <>
              {item?.title ? <button data-open className="fdh-name fdh-link" disabled={disabled}
                aria-label={`Open favorite ${slot}: ${item.title}, ${identity(item.id)}`} onClick={() => open(slot, item)}>
                {item.title}<small>{identity(item.id)}</small>
              </button> : <span className="fdh-name">{item ? 'Unavailable' : 'Empty'}</span>}
              {item && <button data-clear disabled={disabled} aria-label={`Clear favorite ${slot}`}
                onClick={() => review(slot, null)}>Clear</button>}
              {item && item.id === selected ? <small>Saved</small> :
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
