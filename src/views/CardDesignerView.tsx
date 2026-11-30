import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Minus,
  Palette,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import { api, readImageFileAsDataUrl } from '../api';
import { CardCanvas } from '../components/CardCanvas';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type {
  CardElement,
  CardOrientation,
  CardSide,
  CardTemplate,
  InstitutionSettings,
  Member,
} from '../types';
import { createStarterTemplates } from '../utils/defaultTemplates';
import { CR80_HEIGHT_MM, CR80_WIDTH_MM } from '../utils/domain';

interface CardDesignerViewProps {
  templates: CardTemplate[];
  members: Member[];
  settings: InstitutionSettings;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const FONT_OPTIONS = ['Plus Jakarta Sans', 'JetBrains Mono', 'Amiri', 'Georgia', 'Arial'];

export const CardDesignerView: React.FC<CardDesignerViewProps> = ({
  templates,
  members,
  settings,
  onRefresh,
  onNotify,
}) => {
  const [activeId, setActiveId] = useState<string>(templates[0]?.id || '');
  const [draft, setDraft] = useState<CardTemplate | null>(templates[0] ? structuredClone(templates[0]) : null);
  const [side, setSide] = useState<CardSide>('front');
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [previewMemberId, setPreviewMemberId] = useState<string>(
    () => members.find((m) => Boolean(m.photoUrl))?.id || members[0]?.id || ''
  );
  const [zoom, setZoom] = useState<number>(480);
  const [leftTab, setLeftTab] = useState<'elements' | 'fields' | 'templates'>('elements');
  const [saving, setSaving] = useState(false);

  // Save as new template modal
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] = useState('Semua');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!activeId && templates[0]) {
      setActiveId(templates[0].id);
      setDraft(structuredClone(templates[0]));
    }
  }, [templates, activeId]);

  const selectTemplate = (id: string) => {
    const found = templates.find((t) => t.id === id);
    if (!found) return;
    setActiveId(found.id);
    setDraft(structuredClone(found));
    setSelectedElementId(null);
  };

  const previewMember = useMemo(
    () => members.find((m) => m.id === previewMemberId) || members[0] || null,
    [members, previewMemberId]
  );

  if (!draft) {
    return (
      <div className="bg-white border border-[#E3EAE3] rounded-xl p-8 text-center text-sm text-[#718078]">
        Memuat studio desain kartu...
      </div>
    );
  }

  const sideElements = draft.elements
    .filter((el) => el.side === side)
    .sort((a, b) => b.zIndex - a.zIndex);

  const selectedEl = draft.elements.find((el) => el.id === selectedElementId) || null;
  const activeBg = side === 'front' ? draft.frontBackground : draft.backBackground;

  const updateBackground = (patch: Partial<CardTemplate['frontBackground']>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      if (side === 'front') {
        return { ...prev, frontBackground: { ...prev.frontBackground, ...patch } };
      }
      return { ...prev, backBackground: { ...prev.backBackground, ...patch } };
    });
  };

  const updateElement = (id: string, patch: Partial<CardElement>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        elements: prev.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
      };
    });
  };

  const deleteElement = (id: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return { ...prev, elements: prev.elements.filter((el) => el.id !== id) };
    });
    if (selectedElementId === id) setSelectedElementId(null);
  };

  const addElement = (type: CardElement['type']) => {
    const maxZ = Math.max(1, ...draft.elements.filter((e) => e.side === side).map((e) => e.zIndex));
    const id = `${side}-${type}-${Date.now().toString(36)}`;
    let newEl: CardElement;

    if (type === 'text') {
      newEl = {
        id,
        side,
        type: 'text',
        label: 'Teks Bebas',
        text: 'TPQ Tahfidz Al Bayan',
        x: 320,
        y: 460,
        width: 340,
        height: 40,
        zIndex: maxZ + 1,
        visible: true,
        fontFamily: 'Plus Jakarta Sans',
        fontSize: 22,
        fontWeight: 600,
        color: side === 'front' ? '#FFFFFF' : '#12452F',
        textAlign: 'left',
      };
    } else if (type === 'line') {
      newEl = {
        id,
        side,
        type: 'line',
        label: 'Garis Dekoratif',
        x: 60,
        y: 320,
        width: 400,
        height: 4,
        zIndex: maxZ + 1,
        visible: true,
        backgroundColor: '#C5A45D',
        opacity: 0.9,
      };
    } else if (type === 'ornament') {
      newEl = {
        id,
        side,
        type: 'ornament',
        label: 'Ornamen Islami',
        x: 780,
        y: 40,
        width: 160,
        height: 160,
        zIndex: maxZ + 1,
        visible: true,
        color: '#C5A45D',
        opacity: 0.25,
        ornamentStyle: 'rub_el_hizb',
      };
    } else if (type === 'qr') {
      newEl = {
        id,
        side,
        type: 'qr',
        label: 'QR Code Tambahan',
        x: 790,
        y: 420,
        width: 160,
        height: 160,
        zIndex: maxZ + 1,
        visible: true,
        backgroundColor: '#FFFFFF',
        borderColor: '#C5A45D',
        borderWidth: 2,
        borderRadius: 12,
      };
    } else {
      newEl = {
        id,
        side,
        type: 'shape',
        label: 'Panel Warna',
        x: 60,
        y: 480,
        width: 260,
        height: 60,
        zIndex: maxZ + 1,
        visible: true,
        backgroundColor: '#176B45',
        borderRadius: 12,
        opacity: 0.85,
      };
    }

    setDraft((prev) => (prev ? { ...prev, elements: [...prev.elements, newEl] } : prev));
    setSelectedElementId(id);
  };

  const shiftZIndex = (id: string, delta: number) => {
    const el = draft.elements.find((e) => e.id === id);
    if (!el) return;
    updateElement(id, { zIndex: Math.max(1, el.zIndex + delta) });
  };

  const handleOrientationChange = (orientation: CardOrientation) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        orientation,
        widthMm: orientation === 'portrait' ? CR80_HEIGHT_MM : orientation === 'landscape' ? CR80_WIDTH_MM : prev.widthMm,
        heightMm: orientation === 'portrait' ? CR80_WIDTH_MM : orientation === 'landscape' ? CR80_HEIGHT_MM : prev.heightMm,
      };
    });
  };

  const handleUploadBgImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      updateBackground({ type: 'image', imageUrl: dataUrl });
      onNotify('success', 'Gambar latar belakang kartu berhasil dimuat.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengunggah background.');
    }
  };

  const handleReplaceInstitutionLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      await api.updateSettings({ logoUrl: dataUrl });
      await onRefresh();
      onNotify('success', 'Logo lembaga diperbarui dan langsung diterapkan pada kartu.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengganti logo lembaga.');
    }
  };

  const handleSaveDesign = async () => {
    setSaving(true);
    try {
      await api.updateTemplate(draft.id, draft);
      await onRefresh();
      onNotify('success', `Desain template "${draft.name}" berhasil disimpan ke database.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menyimpan desain.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim()) return;
    setSaving(true);
    try {
      const res = await api.createTemplate({
        name: newTplName.trim(),
        description: draft.description,
        categoryTarget: newTplCategory,
        orientation: draft.orientation,
        widthMm: draft.widthMm,
        heightMm: draft.heightMm,
        frontBackground: draft.frontBackground,
        backBackground: draft.backBackground,
        elements: draft.elements,
        isDefault: false,
      });
      await onRefresh();
      setActiveId(res.template.id);
      setDraft(structuredClone(res.template));
      setSaveAsOpen(false);
      setNewTplName('');
      onNotify('success', `Template baru "${res.template.name}" berhasil disimpan.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal membuat template baru.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    try {
      const res = await api.duplicateTemplate(draft.id);
      await onRefresh();
      setActiveId(res.template.id);
      setDraft(structuredClone(res.template));
      onNotify('success', `Template digandakan menjadi "${res.template.name}".`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menggandakan template.');
    }
  };

  const handleDeleteTemplate = async () => {
    try {
      await api.deleteTemplate(draft.id);
      await onRefresh();
      const remaining = templates.filter((t) => t.id !== draft.id);
      if (remaining[0]) {
        setActiveId(remaining[0].id);
        setDraft(structuredClone(remaining[0]));
      }
      setDeleteConfirmOpen(false);
      onNotify('success', 'Template desain berhasil dihapus.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menghapus template.');
      setDeleteConfirmOpen(false);
    }
  };

  const handleResetDesign = () => {
    const starter = createStarterTemplates().find((t) => t.id === draft.id);
    const fallback = templates.find((t) => t.id === draft.id);
    if (starter) {
      setDraft(structuredClone(starter));
      onNotify('info', 'Desain dikembalikan ke bawaan awal (belum disimpan).');
    } else if (fallback) {
      setDraft(structuredClone(fallback));
      onNotify('info', 'Perubahan dibatalkan ke versi tersimpan terakhir.');
    }
    setSelectedElementId(null);
  };

  return (
    <div className="space-y-4">
      {/* Top Studio Toolbar */}
      <div className="bg-white border border-[#E3EAE3] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Pilih template desain"
            value={draft.id}
            onChange={(e) => selectTemplate(e.target.value)}
            className="px-3 py-2 text-sm font-semibold text-[#12452F] bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.categoryTarget})
              </option>
            ))}
          </select>

          <div className="flex items-center p-1 bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setSide('front');
                setSelectedElementId(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                side === 'front' ? 'bg-[#12452F] text-white' : 'text-[#26352D]'
              }`}
            >
              Preview Depan
            </button>
            <button
              type="button"
              onClick={() => {
                setSide('back');
                setSelectedElementId(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                side === 'back' ? 'bg-[#12452F] text-white' : 'text-[#26352D]'
              }`}
            >
              Preview Belakang
            </button>
          </div>

          <select
            aria-label="Orientasi kartu"
            value={draft.orientation}
            onChange={(e) => handleOrientationChange(e.target.value as CardOrientation)}
            className="px-2.5 py-2 text-xs font-medium bg-white border border-[#E3EAE3] rounded-lg text-[#26352D]"
          >
            <option value="landscape">CR80 Landscape (85,6 × 53,98 mm)</option>
            <option value="portrait">CR80 Portrait (53,98 × 85,6 mm)</option>
            <option value="custom">Custom Size (mm)</option>
          </select>

          {draft.orientation === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="number"
                aria-label="Lebar mm"
                value={draft.widthMm}
                onChange={(e) => setDraft({ ...draft, widthMm: Number(e.target.value) || 85.6 })}
                className="w-16 px-2 py-1.5 border border-[#E3EAE3] rounded-lg font-mono tabular-nums"
              />
              <span>×</span>
              <input
                type="number"
                aria-label="Tinggi mm"
                value={draft.heightMm}
                onChange={(e) => setDraft({ ...draft, heightMm: Number(e.target.value) || 53.98 })}
                className="w-16 px-2 py-1.5 border border-[#E3EAE3] rounded-lg font-mono tabular-nums"
              />
              <span className="text-[#718078]">mm</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDesign}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#26352D] bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:bg-[#E5F2E9]/50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Desain
          </button>
          <button
            type="button"
            onClick={() => {
              setNewTplName(`${draft.name} Custom`);
              setNewTplCategory(draft.categoryTarget);
              setSaveAsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#12452F] bg-[#E5F2E9] rounded-lg hover:bg-[#d4eadb] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Simpan Sebagai Template
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveDesign}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Desain'}
          </button>
        </div>
      </div>

      {/* Main 3-Column Studio Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Elements, Custom Fields, Templates */}
        <div className="xl:col-span-3 bg-white border border-[#E3EAE3] rounded-xl overflow-hidden">
          <div className="grid grid-cols-3 border-b border-[#E3EAE3] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLeftTab('elements')}
              className={`py-2.5 text-center ${
                leftTab === 'elements' ? 'bg-[#E5F2E9] text-[#12452F]' : 'text-[#718078] hover:text-[#26352D]'
              }`}
            >
              Elemen
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('fields')}
              className={`py-2.5 text-center border-x border-[#E3EAE3] ${
                leftTab === 'fields' ? 'bg-[#E5F2E9] text-[#12452F]' : 'text-[#718078] hover:text-[#26352D]'
              }`}
            >
              Field Data
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('templates')}
              className={`py-2.5 text-center ${
                leftTab === 'templates' ? 'bg-[#E5F2E9] text-[#12452F]' : 'text-[#718078] hover:text-[#26352D]'
              }`}
            >
              Template
            </button>
          </div>

          <div className="p-4 max-h-[600px] overflow-y-auto space-y-4">
            {leftTab === 'elements' && (
              <>
                <div>
                  <h3 className="text-xs font-bold text-[#718078] mb-2">Tambah Elemen Baru</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => addElement('text')}
                      className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:border-[#176B45]"
                    >
                      <Type className="w-3.5 h-3.5 text-[#176B45]" />
                      Teks Bebas
                    </button>
                    <button
                      type="button"
                      onClick={() => addElement('line')}
                      className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:border-[#176B45]"
                    >
                      <Minus className="w-3.5 h-3.5 text-[#176B45]" />
                      Garis
                    </button>
                    <button
                      type="button"
                      onClick={() => addElement('ornament')}
                      className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:border-[#176B45]"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C5A45D]" />
                      Ornamen
                    </button>
                    <button
                      type="button"
                      onClick={() => addElement('shape')}
                      className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:border-[#176B45]"
                    >
                      <Square className="w-3.5 h-3.5 text-[#1C2E45]" />
                      Panel
                    </button>
                    <button
                      type="button"
                      onClick={() => addElement('qr')}
                      className="col-span-2 flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg hover:border-[#176B45]"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#176B45]" />
                      Tambah QR Code Verifikasi
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-[#718078] flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      Daftar Layer ({side === 'front' ? 'Depan' : 'Belakang'})
                    </h3>
                  </div>
                  <div className="space-y-1.5">
                    {sideElements.map((el) => (
                      <div
                        key={el.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs ${
                          selectedElementId === el.id
                            ? 'bg-[#E5F2E9] border-[#176B45] text-[#12452F] font-semibold'
                            : 'bg-white border-[#E3EAE3] text-[#26352D]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedElementId(el.id)}
                          className="flex-1 text-left truncate"
                        >
                          {el.label}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateElement(el.id, { visible: !el.visible })}
                            aria-label={`${el.visible ? 'Sembunyikan' : 'Tampilkan'} ${el.label}`}
                            className="p-1 text-[#718078] hover:text-[#12452F]"
                          >
                            {el.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => shiftZIndex(el.id, 1)}
                            aria-label={`Naikkan layer ${el.label}`}
                            className="p-1 text-[#718078] hover:text-[#12452F]"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => shiftZIndex(el.id, -1)}
                            aria-label={`Turunkan layer ${el.label}`}
                            className="p-1 text-[#718078] hover:text-[#12452F]"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {leftTab === 'fields' && (
              <div className="space-y-2">
                <p className="text-xs text-[#718078] mb-3">
                  Aktifkan atau nonaktifkan field informasi pada sisi {side === 'front' ? 'depan' : 'belakang'} kartu.
                </p>
                {draft.elements
                  .filter((el) => el.side === side)
                  .map((el) => (
                    <label
                      key={el.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E3EAE3] text-xs cursor-pointer hover:bg-[#FAF9F2]"
                    >
                      <span className="font-medium text-[#26352D]">{el.label}</span>
                      <input
                        type="checkbox"
                        checked={el.visible}
                        onChange={(e) => updateElement(el.id, { visible: e.target.checked })}
                        className="accent-[#176B45] w-4 h-4"
                      />
                    </label>
                  ))}
              </div>
            )}

            {leftTab === 'templates' && (
              <div className="space-y-3">
                <div className="space-y-2">
                  {templates.map((t) => (
                    <div
                      key={t.id}
                      className={`p-3 rounded-xl border ${
                        t.id === draft.id ? 'border-[#176B45] bg-[#E5F2E9]/50' : 'border-[#E3EAE3] bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectTemplate(t.id)}
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#26352D]">{t.name}</span>
                          <span className="text-[11px] text-[#176B45] font-medium">{t.categoryTarget}</span>
                        </div>
                        <p className="text-[11px] text-[#718078] mt-1 leading-snug">{t.description}</p>
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#E3EAE3] flex gap-2">
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Gandakan
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CENTER WORKSPACE: Live Drag-and-Drop Canvas */}
        <div className="xl:col-span-6 bg-[#FAF9F2] border border-[#E3EAE3] rounded-xl p-4 sm:p-6 flex flex-col items-center">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-5 pb-3 border-b border-[#E3EAE3]">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#718078] font-medium">Data Preview:</span>
              <select
                aria-label="Pilih anggota untuk live preview"
                value={previewMember?.id || ''}
                onChange={(e) => setPreviewMemberId(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-[#E3EAE3] rounded-lg text-xs font-medium text-[#26352D]"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.category})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#718078]">
              <label htmlFor="canvas-zoom">Zoom</label>
              <input
                id="canvas-zoom"
                type="range"
                min={300}
                max={640}
                step={20}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-24 accent-[#176B45]"
              />
            </div>
          </div>

          <div className="w-full overflow-x-auto flex justify-center py-4">
            <CardCanvas
              template={draft}
              side={side}
              member={previewMember}
              card={null}
              settings={settings}
              widthPx={draft.orientation === 'portrait' ? Math.round(zoom * 0.65) : zoom}
              interactive
              selectedElementId={selectedElementId}
              onSelectElement={setSelectedElementId}
              onUpdateElement={updateElement}
            />
          </div>

          <p className="mt-4 text-xs text-[#718078] text-center">
            Klik elemen pada kartu untuk memilih, seret untuk memindahkan posisi, atau tarik sudut emas di kanan bawah
            untuk mengubah ukuran secara langsung.
          </p>
        </div>

        {/* RIGHT PANEL: Inspector (Element or Background) */}
        <div className="xl:col-span-3 bg-white border border-[#E3EAE3] rounded-xl p-4 max-h-[640px] overflow-y-auto space-y-4">
          {selectedEl ? (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE3]">
                <div>
                  <h3 className="text-sm font-bold text-[#26352D]">{selectedEl.label}</h3>
                  <span className="text-[11px] text-[#718078]">Tipe: {selectedEl.type}</span>
                </div>
                <button
                  type="button"
                  onClick={() => deleteElement(selectedEl.id)}
                  aria-label="Hapus elemen terpilih"
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {selectedEl.type === 'text' && (
                <div>
                  <label className="block text-xs font-semibold text-[#26352D] mb-1">Isi Teks Bebas</label>
                  <textarea
                    rows={2}
                    value={selectedEl.text || ''}
                    onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg"
                  />
                </div>
              )}

              {selectedEl.type === 'logo' && (
                <div className="p-3 rounded-lg bg-[#FAF9F2] border border-[#E3EAE3]">
                  <label className="block text-xs font-semibold text-[#26352D] mb-1.5">
                    Ganti Logo Lembaga (PNG/JPG)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleReplaceInstitutionLogo}
                    className="w-full text-[11px] text-[#718078] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-[#E5F2E9] file:text-[#12452F] file:font-semibold"
                  />
                </div>
              )}

              {/* Position & Size */}
              <div>
                <div className="text-xs font-semibold text-[#718078] mb-2">Posisi &amp; Ukuran Presisi (px)</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ['X', 'x'],
                    ['Y', 'y'],
                    ['Lebar', 'width'],
                    ['Tinggi', 'height'],
                  ].map(([lbl, key]) => (
                    <div key={key}>
                      <label className="block text-[11px] text-[#718078] mb-0.5">{lbl}</label>
                      <input
                        type="number"
                        value={(selectedEl as any)[key]}
                        onChange={(e) => updateElement(selectedEl.id, { [key]: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono border border-[#E3EAE3] rounded-lg tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Typography controls for text/field */}
              {(selectedEl.type === 'text' || selectedEl.type === 'field') && (
                <div className="space-y-3 pt-3 border-t border-[#E3EAE3]">
                  <div>
                    <label className="block text-xs font-semibold text-[#26352D] mb-1">Jenis Font</label>
                    <select
                      value={selectedEl.fontFamily || 'Plus Jakarta Sans'}
                      onChange={(e) => updateElement(selectedEl.id, { fontFamily: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Ukuran Font</label>
                      <input
                        type="number"
                        min={10}
                        max={72}
                        value={selectedEl.fontSize || 20}
                        onChange={(e) => updateElement(selectedEl.id, { fontSize: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono border border-[#E3EAE3] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Ketebalan</label>
                      <select
                        value={selectedEl.fontWeight || 500}
                        onChange={(e) => updateElement(selectedEl.id, { fontWeight: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                      >
                        <option value={400}>Regular</option>
                        <option value={500}>Medium</option>
                        <option value={600}>SemiBold</option>
                        <option value={700}>Bold</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Warna Teks</label>
                      <input
                        type="color"
                        value={selectedEl.color || '#FFFFFF'}
                        onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                        className="w-full h-8 rounded border border-[#E3EAE3]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Perataan</label>
                      <select
                        value={selectedEl.textAlign || 'left'}
                        onChange={(e) =>
                          updateElement(selectedEl.id, {
                            textAlign: e.target.value as 'left' | 'center' | 'right',
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                      >
                        <option value="left">Kiri</option>
                        <option value="center">Tengah</option>
                        <option value="right">Kanan</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Visual Style */}
              <div className="space-y-3 pt-3 border-t border-[#E3EAE3]">
                <div className="grid grid-cols-2 gap-2">
                  {(selectedEl.type === 'shape' ||
                    selectedEl.type === 'line' ||
                    selectedEl.type === 'field' ||
                    selectedEl.type === 'logo' ||
                    selectedEl.type === 'qr') && (
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Warna Latar</label>
                      <input
                        type="color"
                        value={selectedEl.backgroundColor || '#176B45'}
                        onChange={(e) => updateElement(selectedEl.id, { backgroundColor: e.target.value })}
                        className="w-full h-8 rounded border border-[#E3EAE3]"
                      />
                    </div>
                  )}
                  {selectedEl.type === 'ornament' && (
                    <div>
                      <label className="block text-[11px] text-[#718078] mb-0.5">Warna Ornamen</label>
                      <input
                        type="color"
                        value={selectedEl.color || '#C5A45D'}
                        onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                        className="w-full h-8 rounded border border-[#E3EAE3]"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] text-[#718078] mb-0.5">Radius Sudut</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={selectedEl.borderRadius || 0}
                      onChange={(e) => updateElement(selectedEl.id, { borderRadius: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 text-xs font-mono border border-[#E3EAE3] rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[#718078] mb-0.5">
                    Opasitas ({Math.round((selectedEl.opacity ?? 1) * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedEl.opacity ?? 1}
                    onChange={(e) => updateElement(selectedEl.id, { opacity: Number(e.target.value) })}
                    className="w-full accent-[#176B45]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => shiftZIndex(selectedEl.id, 1)}
                    className="flex-1 py-1.5 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
                  >
                    Bawa ke Depan
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftZIndex(selectedEl.id, -1)}
                    className="flex-1 py-1.5 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
                  >
                    Kirim ke Belakang
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Background & Template Settings when no element is selected */
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#E3EAE3] flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#176B45]" />
                <h3 className="text-sm font-bold text-[#26352D]">
                  Latar Sisi {side === 'front' ? 'Depan' : 'Belakang'}
                </h3>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#26352D] mb-1">Nama Template</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#26352D] mb-1">Target Kategori</label>
                <select
                  value={draft.categoryTarget}
                  onChange={(e) => setDraft({ ...draft, categoryTarget: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                >
                  <option value="Semua">Semua Kategori</option>
                  {settings.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#26352D] mb-1">Tipe Latar</label>
                <select
                  value={activeBg.type}
                  onChange={(e) =>
                    updateBackground({ type: e.target.value as 'solid' | 'gradient' | 'image' })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                >
                  <option value="solid">Warna Solid</option>
                  <option value="gradient">Gradien Elegan</option>
                  <option value="image">Gambar Custom</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#718078] mb-0.5">Warna Utama</label>
                  <input
                    type="color"
                    value={activeBg.color}
                    onChange={(e) => updateBackground({ color: e.target.value })}
                    className="w-full h-8 rounded border border-[#E3EAE3]"
                  />
                </div>
                {activeBg.type === 'gradient' && (
                  <div>
                    <label className="block text-[11px] text-[#718078] mb-0.5">Warna Kedua</label>
                    <input
                      type="color"
                      value={activeBg.gradientTo || '#176B45'}
                      onChange={(e) => updateBackground({ gradientTo: e.target.value })}
                      className="w-full h-8 rounded border border-[#E3EAE3]"
                    />
                  </div>
                )}
              </div>

              {activeBg.type === 'image' && (
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[#26352D] mb-1">
                    <ImageIcon className="w-3.5 h-3.5 text-[#176B45]" />
                    Unggah Background Gambar
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadBgImage}
                    className="w-full text-[11px] text-[#718078] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-[#E5F2E9] file:text-[#12452F] file:font-semibold"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-[#E3EAE3] space-y-3">
                <div className="text-xs font-semibold text-[#26352D]">Pola Geometri Islami</div>
                <select
                  value={activeBg.ornamentPattern}
                  onChange={(e) =>
                    updateBackground({
                      ornamentPattern: e.target.value as CardTemplate['frontBackground']['ornamentPattern'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-[#E3EAE3] rounded-lg bg-white"
                >
                  <option value="none">Tanpa Pola</option>
                  <option value="lattice">Kisi Rub el Hizb</option>
                  <option value="stars">Bintang Geometri</option>
                  <option value="arch">Lengkung Islami</option>
                  <option value="waves">Gelombang Halus</option>
                </select>
                <div className="grid grid-cols-2 gap-2 items-center">
                  <div>
                    <label className="block text-[11px] text-[#718078] mb-0.5">Warna Pola</label>
                    <input
                      type="color"
                      value={activeBg.ornamentColor}
                      onChange={(e) => updateBackground({ ornamentColor: e.target.value })}
                      className="w-full h-8 rounded border border-[#E3EAE3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#718078] mb-0.5">
                      Opasitas ({Math.round(activeBg.ornamentOpacity * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={0.45}
                      step={0.02}
                      value={activeBg.ornamentOpacity}
                      onChange={(e) => updateBackground({ ornamentOpacity: Number(e.target.value) })}
                      className="w-full accent-[#176B45]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Save As New Template Modal */}
      {saveAsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-as-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <form
            onSubmit={handleSaveAsNew}
            className="bg-white border border-[#E3EAE3] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <h3 id="save-as-title" className="text-base font-bold text-[#26352D]">
              Simpan Sebagai Template Baru
            </h3>
            <div>
              <label htmlFor="new-tpl-name" className="block text-xs font-semibold text-[#26352D] mb-1">
                Nama Template
              </label>
              <input
                id="new-tpl-name"
                type="text"
                required
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="new-tpl-cat" className="block text-xs font-semibold text-[#26352D] mb-1">
                Kategori Anggota
              </label>
              <select
                id="new-tpl-cat"
                value={newTplCategory}
                onChange={(e) => setNewTplCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg bg-white"
              >
                <option value="Semua">Semua Kategori</option>
                {settings.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaveAsOpen(false)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45]"
              >
                Simpan Template
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Hapus Template Desain?"
        description={`Template "${draft.name}" akan dihapus permanen. Template yang masih dipakai kartu anggota tidak dapat dihapus.`}
        confirmLabel="Hapus Template"
        danger
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteTemplate}
      />
    </div>
  );
};
