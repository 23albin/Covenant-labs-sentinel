'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { hasRolePermission } from '@/lib/validation';
import type { OperatorRole, PersonnelRecord } from '@/types/sentinel';

interface PersonnelViewProps {
  operatorRole: OperatorRole;
  initialQuery?: string;
}

type SearchMode = 'all' | 'name' | 'id';

export default function PersonnelView({
  operatorRole,
  initialQuery = '',
}: PersonnelViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const [people, setPeople] = useState<PersonnelRecord[]>([]);
  const [selected, setSelected] = useState<PersonnelRecord | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Inline ID assignment state
  const [reassignId, setReassignId] = useState('');
  const [reassignSaving, setReassignSaving] = useState(false);

  // Photo upload ref
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Create / Edit modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assignedId, setAssignedId] = useState('FP-1010');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('1985-06-15');
  const [occupation, setOccupation] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [contact, setContact] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const selectPerson = useCallback((person: PersonnelRecord | null) => {
    setSelected(person);
    setReassignId(person?.assigned_id ?? '');
  }, []);

  const loadPeople = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ personnel: PersonnelRecord[] }>(
        `/api/personnel?q=${encodeURIComponent(query)}&mode=${searchMode}`
      );
      setPeople(res.personnel);
      setSelected((prev) => {
        const next =
          (prev ? res.personnel.find((p) => p.id === prev.id) : null) ??
          res.personnel[0] ??
          null;
        setReassignId(next?.assigned_id ?? '');
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load personnel records.');
    } finally {
      setLoading(false);
    }
  }, [query, searchMode]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadPeople();
    });
    return () => {
      active = false;
    };
  }, [loadPeople]);

  function openCreateModal() {
    setEditingId(null);
    setAssignedId(`FP-${Math.floor(1010 + Math.random() * 8900)}`);
    setFullName('');
    setDob('1985-06-15');
    setOccupation('');
    setOrganisation('');
    setContact('');
    setImageUrl('');
    setNotes('');
    setFormError('');
    setShowModal(true);
  }

  function openEditModal(person: PersonnelRecord) {
    setEditingId(person.id);
    setAssignedId(person.assigned_id);
    setFullName(person.full_name);
    setDob(person.date_of_birth);
    setOccupation(person.occupation);
    setOrganisation(person.organisation);
    setContact(person.contact_details);
    setImageUrl(person.image_url || '');
    setNotes(person.notes || '');
    setFormError('');
    setShowModal(true);
  }

  async function handleSubmitModal(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setStatusMsg('');
    try {
      if (editingId) {
        const res = await apiFetch<{ person: PersonnelRecord }>(`/api/personnel/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            assigned_id: assignedId,
            full_name: fullName,
            date_of_birth: dob,
            occupation,
            organisation,
            contact_details: contact,
            image_url: imageUrl,
            notes,
          }),
        });
        selectPerson(res.person);
        setStatusMsg(`Updated dossier ${res.person.assigned_id}.`);
      } else {
        const res = await apiFetch<{ person: PersonnelRecord }>('/api/personnel', {
          method: 'POST',
          body: JSON.stringify({
            assigned_id: assignedId,
            full_name: fullName,
            date_of_birth: dob,
            occupation,
            organisation,
            contact_details: contact,
            image_url: imageUrl,
            notes,
          }),
        });
        selectPerson(res.person);
        setStatusMsg(`Created fictional profile ${res.person.assigned_id}.`);
      }
      setShowModal(false);
      await loadPeople();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save personnel record.');
    }
  }

  async function handleAssignId(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError('');
    setStatusMsg('');
    setReassignSaving(true);
    try {
      const res = await apiFetch<{ person: PersonnelRecord }>(`/api/personnel/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigned_id: reassignId }),
      });
      selectPerson(res.person);
      setStatusMsg(`Assigned ID updated to ${res.person.assigned_id}.`);
      await loadPeople();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign ID.');
    } finally {
      setReassignSaving(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setError('');
    setStatusMsg('');
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ image_url: string }>(`/api/personnel/${selected.id}/photo`, {
        method: 'POST',
        body: formData,
      });
      setSelected((prev) => (prev ? { ...prev, image_url: res.image_url } : null));
      setStatusMsg(`Uploaded subject portrait for ${selected.assigned_id}.`);
      await loadPeople();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portrait upload failed.');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/personnel/${id}`, { method: 'DELETE' });
      if (selected?.id === id) setSelected(null);
      setStatusMsg('Deleted fictional personnel record.');
      await loadPeople();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/20 pb-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Personnel Search &amp; Subject Directory
          </h2>
          <p className="font-mono text-[11px] text-slate-400">
            Search by Name or Assigned ID · Assign custom subject IDs · Manage portrait imagery (Fictional records only)
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Fictional Subject</span>
          </button>
        )}
      </div>

      {/* Search Bar + Search Scope Tabs */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-cyan-400/70" />
          <input
            type="text"
            aria-label="Search personnel by Name or Assigned ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              searchMode === 'id'
                ? 'Filter by Assigned ID (e.g. ID-1001)...'
                : searchMode === 'name'
                ? 'Filter by Subject Name...'
                : 'Search by Name, Assigned ID, Occupation, or Organisation...'
            }
            className="w-full rounded-[2px] border border-cyan-500/30 bg-[#080E16] py-1.5 pl-8 pr-8 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search query"
              onClick={() => setQuery('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-[2px] border border-cyan-500/25 bg-[#080E16] p-0.5 shrink-0">
          {(
            [
              { id: 'all', label: 'All Fields' },
              { id: 'name', label: 'By Name' },
              { id: 'id', label: 'By Assigned ID' },
            ] as { id: SearchMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSearchMode(tab.id)}
              className={`rounded-[2px] px-2.5 py-1 font-mono text-[11px] whitespace-nowrap transition-colors ${
                searchMode === tab.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[2px] border border-rose-500/40 bg-rose-950/30 p-2.5 font-mono text-xs text-rose-300">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-[2px] border border-emerald-500/40 bg-emerald-950/25 p-2 font-mono text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Compact High-Density Directory Table with Portrait Thumbnails */}
        <div className="lg:col-span-7 overflow-x-auto rounded-[2px] border border-cyan-500/25 bg-[#080E16]">
          {loading ? (
            <div className="p-6 text-center font-mono text-xs text-slate-400">
              Querying subject index...
            </div>
          ) : people.length === 0 ? (
            <div className="p-6 text-center font-mono text-xs text-slate-400">
              No matching fictional personnel records found.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-cyan-500/25 bg-[#060B12] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Photo</th>
                  <th className="px-2.5 py-2">Assigned ID</th>
                  <th className="px-2.5 py-2">Full Name</th>
                  <th className="px-2.5 py-2">Occupation</th>
                  <th className="px-2.5 py-2">Organisation</th>
                  <th className="px-2.5 py-2 text-right">Cases</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/15">
                {people.map((p) => (
                  <tr
                    key={p.id}
                    className={`transition-colors hover:bg-[#0D1724] ${
                      selected?.id === p.id ? 'bg-cyan-950/35' : ''
                    }`}
                  >
                    <td className="px-2.5 py-1.5">
                      <button
                        type="button"
                        aria-label={`Inspect ${p.full_name}`}
                        onClick={() => selectPerson(p)}
                        className="block h-9 w-9 overflow-hidden rounded-[2px] border border-cyan-500/35 bg-[#04070B]"
                      >
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.full_name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center font-mono text-[11px] font-semibold text-cyan-300">
                            {p.avatar_initials}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[11px] text-cyan-300 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => selectPerson(p)}
                        className="hover:underline"
                      >
                        {p.assigned_id}
                      </button>
                    </td>
                    <td className="px-2.5 py-1.5 font-medium text-slate-100">
                      <button
                        type="button"
                        onClick={() => selectPerson(p)}
                        className="text-left hover:text-cyan-300"
                      >
                        {p.full_name}
                      </button>
                    </td>
                    <td className="px-2.5 py-1.5 text-[11px] text-slate-300">{p.occupation}</td>
                    <td className="px-2.5 py-1.5 text-[11px] text-slate-400">{p.organisation}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono text-[11px] text-teal-300">
                      {p.related_cases?.length ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Profile Detail + Portrait Upload + Assign ID */}
        <div className="lg:col-span-5 rounded-[2px] border border-cyan-500/25 bg-[#080E16] p-3.5">
          {!selected ? (
            <div className="py-10 text-center font-mono text-xs text-slate-400">
              Select a fictional personnel record to inspect portrait, ID assignment, and linked cases.
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3 border-b border-cyan-500/20 pb-3">
                <div className="flex items-center gap-3">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[2px] border border-cyan-400/45 bg-[#04070B]">
                    {selected.image_url ? (
                      <img
                        src={selected.image_url}
                        alt={selected.full_name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-mono text-lg font-semibold text-cyan-300">
                        {selected.avatar_initials}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-cyan-300">
                      {selected.assigned_id} · Fictional Training Subject
                    </div>
                    <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-100">
                      {selected.full_name}
                    </h3>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {selected.occupation}
                    </div>
                    {canWrite && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handlePhotoUpload}
                          className="hidden"
                          aria-label="Upload subject portrait image"
                        />
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-cyan-500/35 bg-[#04070B] px-2 py-1 font-mono text-[10px] text-cyan-300 hover:bg-cyan-500/10"
                        >
                          <Camera className="h-3 w-3" />
                          <span>{uploadingPhoto ? 'Uploading...' : 'Upload Image'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(selected)}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-cyan-500/35 bg-[#04070B] px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-cyan-300"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit Dossier</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Delete ${selected.assigned_id}`}
                    onClick={() => handleDelete(selected.id)}
                    className="rounded-[2px] border border-rose-500/35 p-1.5 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Quick Assign / Reassign ID Control */}
              {canWrite && (
                <form
                  onSubmit={handleAssignId}
                  className="flex items-center gap-2 rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-2"
                >
                  <label
                    htmlFor="reassign-id-input"
                    className="font-mono text-[10px] uppercase tracking-wider text-slate-400 whitespace-nowrap"
                  >
                    Assign ID
                  </label>
                  <input
                    id="reassign-id-input"
                    type="text"
                    required
                    value={reassignId}
                    onChange={(e) => setReassignId(e.target.value.toUpperCase())}
                    placeholder="FP-1001"
                    className="min-w-0 flex-1 rounded-[2px] border border-cyan-500/30 bg-[#080E16] px-2 py-1 font-mono text-xs text-cyan-300 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={reassignSaving}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-400/40 bg-emerald-600/20 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 whitespace-nowrap shrink-0"
                  >
                    <Check className="h-3 w-3" />
                    <span>{reassignSaving ? 'Saving...' : 'Assign ID'}</span>
                  </button>
                </form>
              )}

              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <dt className="font-mono text-[10px] text-slate-400">Date of Birth (Fictional)</dt>
                  <dd className="mt-0.5 font-mono text-slate-200">{selected.date_of_birth}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[10px] text-slate-400">Record Created</dt>
                  <dd className="mt-0.5 font-mono text-slate-200">
                    {selected.created_at.slice(0, 10)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="font-mono text-[10px] text-slate-400">Organisation</dt>
                  <dd className="mt-0.5 text-slate-200">{selected.organisation}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="font-mono text-[10px] text-slate-400">Authorised Contact</dt>
                  <dd className="mt-0.5 font-mono text-cyan-300">{selected.contact_details}</dd>
                </div>
              </dl>

              <div>
                <h4 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Analytical Notes
                </h4>
                <p className="mt-1 rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2 text-xs text-slate-300">
                  {selected.notes || 'No notes recorded.'}
                </p>
              </div>

              <div>
                <h4 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Related Cases ({selected.related_cases?.length ?? 0})
                </h4>
                {selected.related_cases && selected.related_cases.length > 0 ? (
                  <ul className="mt-1 space-y-1">
                    {selected.related_cases.map((rc) => (
                      <li
                        key={rc.id}
                        className="flex items-center justify-between rounded-[2px] border border-cyan-500/15 bg-[#04070B] px-2.5 py-1 text-xs"
                      >
                        <span className="font-mono text-cyan-300">{rc.case_ref}</span>
                        <span className="truncate px-2 text-slate-200">{rc.title}</span>
                        <span className="font-mono text-[11px] text-slate-400">{rc.status}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    No cases linked via Entity Intelligence yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            role="dialog"
            aria-label={editingId ? 'Edit fictional personnel record' : 'Add fictional personnel record'}
            className="w-full max-w-lg rounded-[2px] border border-cyan-500/35 bg-[#080E16] p-4"
          >
            <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2.5">
              <div className="flex items-center gap-2 text-cyan-300">
                <UserCheck className="h-4 w-4" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {editingId ? 'Edit Fictional Subject Dossier' : 'Add Fictional Personnel Record'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="mt-2.5 rounded-[2px] border border-rose-500/40 bg-rose-950/30 p-2 font-mono text-xs text-rose-300">
                {formError}
              </div>
            )}
            <form onSubmit={handleSubmitModal} className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">
                    Assigned ID
                  </label>
                  <input
                    type="text"
                    required
                    value={assignedId}
                    onChange={(e) => setAssignedId(e.target.value.toUpperCase())}
                    className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">
                    Fictional DOB
                  </label>
                  <input
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Mercer (Fictional)"
                  className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">
                    Occupation
                  </label>
                  <input
                    type="text"
                    required
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-slate-300">
                    Organisation
                  </label>
                  <input
                    type="text"
                    required
                    value={organisation}
                    onChange={(e) => setOrganisation(e.target.value)}
                    className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">
                  Authorised Test Contact
                </label>
                <input
                  type="text"
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="test-contact@fictional.invalid"
                  className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">
                  Subject Image URL (HTTPS or Upload after save)
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... or /assets/personnel/fp-1001.jpg"
                  className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">
                  Analytical Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-[2px] border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-[2px] border border-cyan-400/50 bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  {editingId ? 'Save Changes' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
