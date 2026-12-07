import React, { useState } from 'react';
import { BookOpen, Compass, Download, Lock, MapPin, Plus, Trash2 } from 'lucide-react';
import { JournalEntryRecord, JournalMood, UserProfile } from '../types/lifetrack';
import {
  createJournalEntry,
  deleteJournalEntry,
  updateUserPrivacySettings,
} from '../services/lifetrackService';
import { exportRowsToCsv, getTodayIso } from '../lib/validation';

interface JournalProps {
  profile: UserProfile;
  entries: JournalEntryRecord[];
  onRefresh: () => Promise<void>;
  onProfileChange: (next: UserProfile) => void;
}

export const JournalModule: React.FC<JournalProps> = ({
  profile,
  entries,
  onRefresh,
  onProfileChange,
}) => {
  const today = getTodayIso();
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [activities, setActivities] = useState('');
  const [mood, setMood] = useState<JournalMood>('calm');
  const [placeName, setPlaceName] = useState('');

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const locationAllowed = profile.privacySettings.locationTrackingEnabled;

  const handleEnableLocationPermission = async () => {
    const nextPrivacy = {
      ...profile.privacySettings,
      locationTrackingEnabled: !locationAllowed,
    };
    await updateUserPrivacySettings(profile.uid, nextPrivacy);
    onProfileChange({ ...profile, privacySettings: nextPrivacy });
    if (locationAllowed) {
      setCoords(null);
    }
  };

  const handleCaptureCurrentLocation = () => {
    if (!locationAllowed) {
      setFeedback({
        kind: 'error',
        text: 'Enable opt-in location capture first before requesting GPS coordinates.',
      });
      return;
    }
    if (!('geolocation' in navigator)) {
      setFeedback({ kind: 'error', text: 'Browser geolocation is not supported on this device.' });
      return;
    }
    setCapturingGps(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setCapturingGps(false);
        setFeedback({ kind: 'ok', text: 'Current GPS coordinates attached to this entry.' });
      },
      (err) => {
        setCapturingGps(false);
        setFeedback({
          kind: 'error',
          text: err.message || 'Location permission was declined by the browser.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await createJournalEntry(profile.uid, {
        date,
        title,
        notes,
        activities,
        mood,
        placeName,
        latitude: coords?.lat,
        longitude: coords?.lng,
        locationCapturedWithConsent: Boolean(coords && locationAllowed),
      });
      setTitle('');
      setNotes('');
      setActivities('');
      setPlaceName('');
      setCoords(null);
      setFeedback({ kind: 'ok', text: 'Journal entry saved.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save journal.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Location & Daily Journal</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Daily notes, places visited, activities, and strictly opt-in GPS attachment
          </p>
        </div>
        <button
          type="button"
          disabled={entries.length === 0}
          onClick={() =>
            exportRowsToCsv(
              `lifetrack-journal-${today}.csv`,
              ['Date', 'Title', 'Mood', 'Place', 'Activities', 'Notes', 'Latitude', 'Longitude'],
              entries.map((j) => [
                j.date,
                j.title,
                j.mood,
                j.placeName || '',
                j.activities || '',
                j.notes,
                j.latitude ?? '',
                j.longitude ?? '',
              ])
            )
          }
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Journal CSV
        </button>
      </div>

      {/* Explicit Privacy Gate Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Lock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-medium">
              Opt-In Location History: {locationAllowed ? 'Enabled (manual trigger only)' : 'Off'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              LIFETRACK never tracks location in the background. Coordinates are only recorded when
              you enable this permission and click Attach Current Location.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleEnableLocationPermission}
          className={`min-h-[40px] px-4 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
            locationAllowed
              ? 'bg-teal-600 text-white border-teal-600'
              : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
          }`}
        >
          {locationAllowed ? 'Disable GPS Consent' : 'Allow Manual GPS'}
        </button>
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
          <h2 className="font-display text-base font-semibold">Write Daily Entry</h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Mood
              </label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as JournalMood)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm capitalize"
              >
                <option value="energized">Energized</option>
                <option value="calm">Calm</option>
                <option value="focused">Focused</option>
                <option value="neutral">Neutral</option>
                <option value="tired">Tired</option>
                <option value="stressed">Stressed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Entry Title
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Saturday errands & weekly planning"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Place Visited (Optional text)
            </label>
            <input
              type="text"
              maxLength={160}
              value={placeName}
              onChange={(e) => setPlaceName(e.target.value)}
              placeholder={`e.g. Accra, ${profile.startingLocation}`}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          {locationAllowed && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {coords ? `${coords.lat}, ${coords.lng}` : 'No GPS coordinates attached'}
              </div>
              <button
                type="button"
                disabled={capturingGps}
                onClick={handleCaptureCurrentLocation}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Compass className="w-3.5 h-3.5 text-teal-600" />
                {capturingGps ? 'Locating...' : 'Attach GPS'}
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Daily Activities
            </label>
            <input
              type="text"
              maxLength={500}
              value={activities}
              onChange={(e) => setActivities(e.target.value)}
              placeholder="e.g. Work, market shopping, evening walk"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Personal Notes
            </label>
            <textarea
              required
              rows={4}
              maxLength={4000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write your reflections, highlights, or reminders..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Save Journal Entry
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          {entries.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No journal entries recorded yet. Capture today’s activities and notes.
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold">{entry.title}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="font-mono tabular-nums">{entry.date}</span>
                      <span>·</span>
                      <span className="capitalize">{entry.mood}</span>
                      {entry.placeName && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {entry.placeName}
                          </span>
                        </>
                      )}
                      {entry.locationCapturedWithConsent &&
                        entry.latitude !== undefined &&
                        entry.longitude !== undefined && (
                          <>
                            <span>·</span>
                            <span className="font-mono">
                              {entry.latitude}, {entry.longitude}
                            </span>
                          </>
                        )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteJournalEntry(profile.uid, entry.id);
                      await onRefresh();
                    }}
                    aria-label="Delete journal entry"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {entry.activities && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Activities: {entry.activities}
                  </p>
                )}
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {entry.notes}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
