import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api, errMsg } from "../api";
import { useAuth } from "../auth";
import { useSocketEvent } from "../data";
import { EQUIPMENT_CATEGORIES } from "../lib";
import type { CatalogItem } from "../types";
import { Badge, Button, Empty, Field, Modal, PageHeader, Spinner, useToast } from "../ui";

/** The team's equipment catalog: enter each piece of gear once, then add it to any project with one click. */
export function EquipmentPage() {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("productions.create", "productions.manage");
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string>("ALL");
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [quickName, setQuickName] = useState("");
  const [quickCategory, setQuickCategory] = useState<string>("Camera");

  const load = useCallback(() => void api.get<CatalogItem[]>("/equipment-catalog").then(setItems), []);
  useEffect(load, [load]);
  useSocketEvent("equipment:changed", load);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter(
      (i) => (category === "ALL" || i.category === category) && (!needle || `${i.name} ${i.source ?? ""} ${i.notes ?? ""}`.toLowerCase().includes(needle)),
    );
  }, [items, q, category]);
  const groups = EQUIPMENT_CATEGORIES.map((c) => ({ category: c, rows: shown.filter((i) => i.category === c) })).filter((g) => g.rows.length > 0);

  async function quickAdd(e: FormEvent) {
    e.preventDefault();
    if (!quickName.trim()) return;
    try {
      await api.post("/equipment-catalog", { name: quickName, category: quickCategory });
      setQuickName("");
      load();
    } catch (err) {
      toast(errMsg(err), "error");
    }
  }

  async function remove(item: CatalogItem) {
    const note = item.usedOn > 0 ? ` It is on ${item.usedOn} project${item.usedOn === 1 ? "" : "s"}; they keep their own copy.` : "";
    if (!window.confirm(`Remove "${item.name}" from the catalog?${note}`)) return;
    try {
      await api.del(`/equipment-catalog/${item.id}`);
      load();
    } catch (err) {
      toast(errMsg(err), "error");
    }
  }

  if (!items) return <Spinner />;
  return (
    <>
      <PageHeader title="Equipment" subtitle="Your team's gear, entered once. Add it to any project with one click from the project's Equipment tab." />

      {canEdit && (
        <form className="quick-add" onSubmit={quickAdd}>
          <input type="text" value={quickName} onChange={(e) => setQuickName(e.target.value)} maxLength={120} placeholder="Add a new piece of gear, e.g. Sony FX3" aria-label="Name of the equipment" />
          <select value={quickCategory} onChange={(e) => setQuickCategory(e.target.value)} aria-label="Category">
            {EQUIPMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <Button variant="primary" type="submit" disabled={!quickName.trim()}><Plus size={16} /> Add</Button>
        </form>
      )}

      {items.length > 0 && (
        <div className="equip-filters">
          <label className="search-box">
            <Search size={16} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalog..." aria-label="Search the catalog" />
          </label>
          <div className="chips">
            <button className={`chip ${category === "ALL" ? "active" : ""}`} onClick={() => setCategory("ALL")}>All ({items.length})</button>
            {EQUIPMENT_CATEGORIES.filter((c) => items.some((i) => i.category === c)).map((c) => (
              <button key={c} className={`chip ${category === c ? "active" : ""}`} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <Empty icon={<Package size={40} />} title="No equipment yet">
          {canEdit ? "Add your cameras, lenses, lights and audio gear once above. Then add them to any project with one click." : "The team's gear will show up here."}
        </Empty>
      ) : groups.length === 0 ? (
        <Empty title="Nothing matches that search" />
      ) : (
        groups.map(({ category: c, rows }) => (
          <section key={c} className="card equip-group">
            <h3>{c} <span className="muted small">({rows.length})</span></h3>
            <div className="list">
              {rows.map((i) => (
                <div key={i.id} className="list-item equip-row">
                  <div className="grow">
                    <div className="equip-name">
                      {i.name}
                      {i.quantity > 1 && <Badge>× {i.quantity}</Badge>}
                    </div>
                    {(i.source || i.notes) && <div className="muted small">{[i.source, i.notes].filter(Boolean).join(" · ")}</div>}
                  </div>
                  <span className="muted small equip-used">{i.usedOn === 0 ? "Not on a project" : `On ${i.usedOn} project${i.usedOn === 1 ? "" : "s"}`}</span>
                  {canEdit && (
                    <>
                      <button className="icon-btn" aria-label={`Edit ${i.name}`} onClick={() => setEditing(i)}><Pencil size={15} /></button>
                      <button className="icon-btn" aria-label={`Remove ${i.name}`} onClick={() => void remove(i)}><Trash2 size={15} /></button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))
      )}

      {editing && <CatalogModal item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

function CatalogModal({ item, onClose, onSaved }: { item: CatalogItem; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [source, setSource] = useState(item.source ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/equipment-catalog/${item.id}`, {
        name,
        category,
        quantity: Math.max(1, Math.round(Number(quantity) || 1)),
        source: source.trim() || null,
        notes: notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      toast(errMsg(err), "error");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit equipment"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="catalog-form" disabled={busy || !name.trim()}>{busy ? "Saving..." : "Save"}</Button>
        </>
      }
    >
      <p className="muted small" style={{ marginBottom: 12 }}>Changes apply to the catalog and to projects you add this to from now on. Projects that already have it keep their own copy.</p>
      <form id="catalog-form" onSubmit={submit}>
        <Field label="Item"><input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus /></Field>
        <div className="row">
          <Field label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {EQUIPMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Usual quantity" hint="Used when you add it to a project">
            <input type="number" min={1} max={999} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
        </div>
        <Field label="Where it comes from" hint="Optional">
          <input type="text" value={source} onChange={(e) => setSource(e.target.value)} maxLength={120} placeholder="Own, rental shop, borrowed..." />
        </Field>
        <Field label="Notes" hint="Optional">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} />
        </Field>
      </form>
    </Modal>
  );
}
