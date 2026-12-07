import React, { useMemo, useState } from 'react';
import { Download, Package, Pencil, Plus, ShieldAlert, Trash2, Wrench } from 'lucide-react';
import { InventoryItemRecord, ItemCondition, UserProfile } from '../types/lifetrack';
import {
  createInventoryItem,
  deleteInventoryItem,
  updateInventoryItem,
} from '../services/lifetrackService';
import { exportRowsToCsv, formatMoney, getTodayIso } from '../lib/validation';

const INVENTORY_CATEGORIES = ['Electronics', 'Appliances', 'Furniture', 'Clothing & Gear', 'Vehicle / Bike', 'Tools', 'Other'];

interface InventoryProps {
  profile: UserProfile;
  items: InventoryItemRecord[];
  onRefresh: () => Promise<void>;
}

export const InventoryModule: React.FC<InventoryProps> = ({ profile, items, onRefresh }) => {
  const cur = profile.currency;
  const today = getTodayIso();

  const [editing, setEditing] = useState<InventoryItemRecord | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(INVENTORY_CATEGORIES[0]);
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [vendor, setVendor] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [maintenanceDays, setMaintenanceDays] = useState('');
  const [nextMaintenanceDate, setNextMaintenanceDate] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [condition, setCondition] = useState<ItemCondition>('good');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const summary = useMemo(() => {
    const totalValue = items.reduce((s, i) => s + i.purchasePrice, 0);
    const activeWarranties = items.filter((i) => i.warrantyExpiry && i.warrantyExpiry >= today).length;
    const maintenanceDue = items.filter((i) => i.nextMaintenanceDate && i.nextMaintenanceDate <= today).length;
    return { totalValue, activeWarranties, maintenanceDue };
  }, [items, today]);

  const resetForm = () => {
    setEditing(null);
    setName('');
    setCategory(INVENTORY_CATEGORIES[0]);
    setPurchaseDate(today);
    setPurchasePrice('');
    setVendor('');
    setWarrantyExpiry('');
    setMaintenanceDays('');
    setNextMaintenanceDate('');
    setSerialNumber('');
    setCondition('good');
    setNotes('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const payload = {
        name,
        category,
        purchaseDate,
        purchasePrice: Number(purchasePrice) || 0,
        vendor,
        warrantyExpiry,
        maintenanceIntervalDays: maintenanceDays ? Number(maintenanceDays) : 0,
        nextMaintenanceDate,
        serialNumber,
        condition,
        notes,
      };
      if (editing) {
        await updateInventoryItem(profile.uid, editing.id, payload);
        setFeedback({ kind: 'ok', text: 'Inventory item updated.' });
      } else {
        await createInventoryItem(profile.uid, payload);
        setFeedback({ kind: 'ok', text: 'Inventory item saved.' });
      }
      resetForm();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save item.' });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: InventoryItemRecord) => {
    setEditing(item);
    setName(item.name);
    setCategory(item.category);
    setPurchaseDate(item.purchaseDate);
    setPurchasePrice(String(item.purchasePrice));
    setVendor(item.vendor || '');
    setWarrantyExpiry(item.warrantyExpiry || '');
    setMaintenanceDays(item.maintenanceIntervalDays ? String(item.maintenanceIntervalDays) : '');
    setNextMaintenanceDate(item.nextMaintenanceDate || '');
    setSerialNumber(item.serialNumber || '');
    setCondition(item.condition);
    setNotes(item.notes || '');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Personal Inventory</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track possessions, purchase prices, warranties, and maintenance reminders
          </p>
        </div>
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() =>
            exportRowsToCsv(
              `lifetrack-inventory-${today}.csv`,
              ['Name', 'Category', 'Purchase Date', 'Price', 'Vendor', 'Warranty Expiry', 'Next Maintenance', 'Condition', 'Serial'],
              items.map((i) => [
                i.name,
                i.category,
                i.purchaseDate,
                i.purchasePrice,
                i.vendor || '',
                i.warrantyExpiry || '',
                i.nextMaintenanceDate || '',
                i.condition,
                i.serialNumber || '',
              ])
            )
          }
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Inventory CSV
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Tracked Asset Value</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {formatMoney(summary.totalValue, cur)}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Active Warranties</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {summary.activeWarranties}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Maintenance Due</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {summary.maintenanceDue}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`text-sm px-4 py-2.5 rounded-lg border ${
            feedback.kind === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">
            {editing ? 'Edit Possession' : 'Add Purchase / Possession'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Item Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Smartphone, Laptop"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Purchase Date
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Purchase Price ({cur})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Warranty Expiry
              </label>
              <input
                type="date"
                value={warrantyExpiry}
                onChange={(e) => setWarrantyExpiry(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Next Maintenance
              </label>
              <input
                type="date"
                value={nextMaintenanceDate}
                onChange={(e) => setNextMaintenanceDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Vendor / Store
              </label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Condition
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as ItemCondition)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm capitalize"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            value={serialNumber}
            onChange={(e) => setSerialNumber(e.target.value)}
            placeholder="Serial / IMEI number (optional)"
            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
          />

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Warranty or maintenance notes"
            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {editing ? 'Update Item' : 'Add to Inventory'}
            </button>
            {editing && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {items.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Package className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No possessions tracked yet. Record purchases to monitor warranty expiry and upkeep.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const warrantyActive = item.warrantyExpiry && item.warrantyExpiry >= today;
              const maintDue = item.nextMaintenanceDate && item.nextMaintenanceDate <= today;

              return (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{item.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span>{item.category}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">Bought {item.purchaseDate}</span>
                      <span>·</span>
                      <span className="capitalize">{item.condition.replace('_', ' ')}</span>
                      {item.vendor && (
                        <>
                          <span>·</span>
                          <span>{item.vendor}</span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      {item.warrantyExpiry && (
                        <span
                          className={`inline-flex items-center gap-1 font-mono ${
                            warrantyActive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Warranty: {item.warrantyExpiry}
                        </span>
                      )}
                      {item.nextMaintenanceDate && (
                        <span
                          className={`inline-flex items-center gap-1 font-mono ${
                            maintDue
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Maint: {item.nextMaintenanceDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold">
                      {formatMoney(item.purchasePrice, cur)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label="Edit inventory item"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteInventoryItem(profile.uid, item.id);
                        await onRefresh();
                      }}
                      aria-label="Delete inventory item"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
