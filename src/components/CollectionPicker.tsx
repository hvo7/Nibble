import { useMemo, useState } from 'react';
import type { Collection, Recipe } from '../shared/model';
import { normalize, searchable } from '../shared/recipe';
import { Cover, Icon, Modal } from './ui';

type PickerProps = { collection: Collection; recipes: Recipe[]; onAdd: (recipes: Recipe[]) => Promise<void>; onNewRecipe: () => void };

/** Click recipes to select several at once, then add them all to one collection. */
function RecipePicker({ collection, recipes, onAdd, onNewRecipe, onBusy }: PickerProps & { onBusy?: (busy: boolean) => void }) {
  const [query, setQuery] = useState(''); const [selected, setSelected] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const available = useMemo(() => recipes.filter(r => !r.deletedAt && !r.collectionIds.includes(collection.id)), [recipes, collection.id]);
  const shown = useMemo(() => query ? available.filter(r => searchable(r).includes(normalize(query))) : available, [available, query]);
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  const allShown = shown.length > 0 && shown.every(r => selected.includes(r.id));
  const add = async () => {
    if (busy || !selected.length) return; setBusy(true); onBusy?.(true);
    try { await onAdd(available.filter(r => selected.includes(r.id))); setSelected([]); } finally { setBusy(false); onBusy?.(false); }
  };
  return <>
    <div className="library-toolbar picker-toolbar">
      <div className="search-input"><Icon name="search" size={18}/><input aria-label="Search recipes to add" placeholder="Find a recipe…" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <button className="secondary" disabled={!shown.length} onClick={() => setSelected(current => allShown ? current.filter(id => !shown.some(r => r.id === id)) : [...new Set([...current, ...shown.map(r => r.id)])])}>{allShown ? 'Clear selection' : 'Select all'}</button>
    </div>
    {shown.length ? <div className="picker-grid">{shown.map(recipe => { const on = selected.includes(recipe.id); return <button key={recipe.id} type="button" className={`picker-item ${on ? 'selected' : ''}`} aria-pressed={on} aria-label={`Select ${recipe.title}`} onClick={() => toggle(recipe.id)}>
      <Cover id={recipe.coverId}/><span className="picker-check">{on && <Icon name="check" size={16}/>}</span><strong>{recipe.title}</strong>
    </button>; })}</div>
      : <p className="notice">{available.length ? 'No recipes match that search.' : recipes.some(r => !r.deletedAt) ? 'Every recipe is already in this collection.' : 'You have no saved recipes yet. Add one to start this collection.'}</p>}
    <div className="dialog-footer">
      <button className="text-button" disabled={busy} onClick={onNewRecipe}><Icon name="plus" size={16}/>Add a new recipe instead</button>
      <button className="primary" disabled={busy || !selected.length} onClick={add}>{busy ? 'Adding…' : selected.length ? `Add ${selected.length} ${selected.length === 1 ? 'recipe' : 'recipes'}` : 'Select recipes'}</button>
    </div>
  </>;
}

/** Dialog version, opened from a collection card or an open collection. */
export function CollectionPicker({ onClose, ...props }: PickerProps & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return <Modal title={`Add recipes to ${props.collection.name}`} onClose={() => { if (!busy) onClose(); }} wide>
    <p className="muted">Click recipes to select them, then add them all at once.</p>
    <RecipePicker {...props} onBusy={setBusy}/>
  </Modal>;
}

/** Inline version, shown in the middle of an empty collection. */
export function CollectionPickerPanel(props: PickerProps) {
  return <section className="panel collection-picker-panel" aria-label={`Add recipes to ${props.collection.name}`}>
    <span className="eyebrow">THIS COLLECTION IS EMPTY</span>
    <h2>Pick recipes for {props.collection.name}</h2>
    <p className="muted">Click the recipes you've already saved to select them, then add them all at once.</p>
    <RecipePicker {...props}/>
  </section>;
}
