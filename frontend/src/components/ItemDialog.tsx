import {
  Camera,
  FileText,
  Images,
  Loader2,
  Paperclip,
  ScanSearch,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CATEGORIES } from '../lib/categories'
import { fmtDate } from '../lib/format'
import {
  type Area,
  type Attachment,
  type Item,
  type Photo,
  addAttachment,
  addPhoto,
  categorizeName,
  deleteAttachment,
  deleteItem,
  deletePhoto,
  getItem,
  listItems,
  openAttachment,
  recognizeItem,
  setPrimaryPhoto,
  updateItem,
} from '../services/inventory'
import { type PriceEstimate, estimatePrice, pricingStatus } from '../services/pricing'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { Input } from './ui/input'
import { PhotoLightbox } from './PhotoLightbox'
import { Select } from './ui/select'

export function ItemDialog({
  itemId,
  areas,
  onClose,
  onChanged,
  onNavigate,
}: {
  itemId: string | null
  areas: Area[]
  onClose: () => void
  onChanged: () => void
  onNavigate: (id: string) => void
}) {
  const [item, setItem] = useState<Item | null>(null)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [areaId, setAreaId] = useState<string | null>(null)
  const [forSale, setForSale] = useState(false)
  const [forDisposal, setForDisposal] = useState(false)
  const [catHint, setCatHint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [priceAvailable, setPriceAvailable] = useState(false)
  const [recognizing, setRecognizing] = useState(false)
  const [estimating, setEstimating] = useState(false)
  const [suggestion, setSuggestion] = useState<PriceEstimate | null>(null)
  const [priceError, setPriceError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const pdfRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLightbox(null)
    setFileError(null)
    if (!itemId) return
    setSuggestion(null)
    setPriceError(null)
    getItem(itemId).then((it) => {
      setItem(it)
      setName(it.name ?? '')
      setCategory(it.category ?? '')
      setDescription(it.description ?? '')
      setPrice(it.price_new != null ? String(it.price_new) : '')
      setAreaId(it.area_id)
      setForSale(it.for_sale)
      setForDisposal(it.for_disposal)
    })
    pricingStatus()
      .then((s) => setPriceAvailable(s.available))
      .catch(() => setPriceAvailable(false))
  }, [itemId])

  // Auto-Vorschlag beim Verlassen des Namensfelds (nur wenn noch keine Kategorie).
  async function autoCategorize() {
    if (!name.trim() || category) return
    try {
      const cat = await categorizeName(name.trim())
      if (cat) setCategory((cur) => cur || cat)
    } catch {
      /* ignorieren */
    }
  }

  // „Neu erkennen": mit Foto → Vision (Name/Kategorie/Beschreibung),
  // ohne Foto → reine LLM-Kategorisierung anhand des Namens.
  async function reRecognize() {
    if (!item) return
    setCatHint(null)
    setRecognizing(true)
    try {
      if (item.photos.length > 0) {
        const updated = await recognizeItem(item.id)
        setItem(updated)
        setName(updated.name ?? '')
        setCategory(updated.category ?? '')
        if (updated.description) setDescription(updated.description)
        onChanged()
      } else {
        if (!name.trim()) {
          setCatHint('Ohne Foto bitte zuerst einen Namen vergeben.')
          return
        }
        const cat = await categorizeName(name.trim())
        if (cat) setCategory(cat)
        else setCatHint('Keine Kategorie ermittelt — ist ein LLM-Backend konfiguriert?')
      }
    } catch (e: any) {
      setCatHint(e?.response?.data?.detail || 'Erkennung fehlgeschlagen.')
    } finally {
      setRecognizing(false)
    }
  }

  async function suggestPrice() {
    if (!name.trim()) {
      setPriceError('Bitte zuerst einen Namen vergeben.')
      return
    }
    setPriceError(null)
    setEstimating(true)
    try {
      const res = await estimatePrice(name.trim(), description.trim() || null)
      setSuggestion(res)
      if (res.price != null) setPrice(String(res.price))
    } catch (e: any) {
      setPriceError(e?.response?.data?.detail || 'Preisvorschlag fehlgeschlagen.')
    } finally {
      setEstimating(false)
    }
  }

  async function doSave() {
    if (!item) return
    const p = price.trim() ? Number(price.replace(',', '.')) : null
    await updateItem(item.id, {
      name: name.trim() || null,
      category: category || null,
      description: description.trim() || null,
      price_new: Number.isFinite(p as number) ? p : null,
      area_id: areaId,
      is_catalogued: !!name.trim(),
      for_sale: forSale,
      for_disposal: forDisposal,
    })
    onChanged()
  }

  async function save() {
    if (!item) return
    setBusy(true)
    try {
      await doSave()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  // Speichern und direkt zum nächsten „zu prüfen"-Objekt springen.
  async function saveAndNext() {
    if (!item) return
    const current = item.id
    setBusy(true)
    try {
      await doSave()
      const pending = await listItems({ needs_verification: true })
      const next = pending.find((i) => i.id !== current)
      if (next) onNavigate(next.id)
      else onClose()
    } finally {
      setBusy(false)
    }
  }

  // Lädt die gewählten Dateien nacheinander hoch. Schlägt eine fehl, laufen die
  // übrigen weiter; die fehlgeschlagenen werden mit Grund genannt.
  async function uploadFiles(
    e: React.ChangeEvent<HTMLInputElement>,
    upload: (itemId: string, file: File) => Promise<Item>,
  ) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length || !item) return
    setFileError(null)
    setBusy(true)
    setUploading(true)
    const errors: string[] = []
    try {
      for (const file of files) {
        try {
          setItem(await upload(item.id, file))
        } catch (err: any) {
          const reason =
            err?.response?.status === 413
              ? 'Datei ist zu groß (max. 25 MB)'
              : err?.response?.data?.detail || 'Upload fehlgeschlagen'
          errors.push(`${file.name}: ${reason}`)
        }
      }
      if (errors.length) setFileError(errors.join(' · '))
      onChanged()
    } finally {
      setUploading(false)
      setBusy(false)
    }
  }

  async function showAttachment(a: Attachment) {
    if (!item) return
    setFileError(null)
    try {
      await openAttachment(item.id, a.id)
    } catch {
      setFileError(`${a.filename} konnte nicht geöffnet werden.`)
    }
  }

  async function removeAttachment(a: Attachment) {
    if (!item || !confirm(`„${a.filename}" wirklich löschen?`)) return
    setFileError(null)
    setBusy(true)
    try {
      setItem(await deleteAttachment(item.id, a.id))
      onChanged()
    } catch {
      setFileError(`${a.filename} konnte nicht gelöscht werden.`)
    } finally {
      setBusy(false)
    }
  }

  async function changePhoto(action: () => Promise<Item>, failed: string) {
    setFileError(null)
    setBusy(true)
    try {
      setItem(await action())
      onChanged()
    } catch {
      setFileError(failed)
    } finally {
      setBusy(false)
    }
  }

  function removePhoto(p: Photo) {
    if (!item || !confirm('Dieses Foto wirklich löschen?')) return
    changePhoto(() => deletePhoto(item.id, p.id), 'Foto konnte nicht gelöscht werden.')
  }

  function makePrimary(p: Photo) {
    if (!item) return
    changePhoto(
      () => setPrimaryPhoto(item.id, p.id),
      'Hauptfoto konnte nicht geändert werden.',
    )
  }

  const primaryId = (item?.photos.find((p) => p.is_primary) ?? item?.photos[0])?.id

  async function remove() {
    if (!item || !confirm('Dieses Objekt wirklich löschen?')) return
    setBusy(true)
    try {
      await deleteItem(item.id)
      onChanged()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!itemId} onOpenChange={(v) => !v && onClose()} title="Objekt bearbeiten">
      {!item ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : (
        <div className="space-y-4">
          {item.needs_verification && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              <ScanSearch className="h-4 w-4 shrink-0" />
              Automatisch erkannt — bitte prüfen und speichern.
            </div>
          )}
          {item.photos.length > 0 && (
            <div className="space-y-1">
              <div className="flex gap-3 overflow-x-auto p-1">
                {item.photos.map((p, i) => {
                  const isPrimary = p.id === primaryId
                  return (
                    <div key={p.id} className="w-28 shrink-0 space-y-1">
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setLightbox(i)}
                          className="block cursor-zoom-in rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                          title="Foto groß anzeigen"
                        >
                          <img
                            src={p.thumb_url}
                            alt=""
                            className={
                              'h-28 w-28 rounded-xl object-cover ' +
                              (isPrimary && item.photos.length > 1 ? 'ring-2 ring-indigo-500' : '')
                            }
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePhoto(p)}
                          disabled={busy || recognizing}
                          title="Foto löschen"
                          aria-label="Foto löschen"
                          className="absolute right-1 top-1 rounded-full bg-black/55 p-1.5 text-white hover:bg-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      {item.photos.length > 1 &&
                        (isPrimary ? (
                          <span className="flex items-center justify-center gap-1 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                            <Star className="h-3.5 w-3.5 fill-current" /> Hauptfoto
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => makePrimary(p)}
                            disabled={busy || recognizing}
                            title="Als Hauptfoto für die Erkennung verwenden"
                            className="flex w-full items-center justify-center gap-1 rounded-lg py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <Star className="h-3.5 w-3.5" /> Auswählen
                          </button>
                        ))}
                    </div>
                  )
                })}
              </div>
              {item.photos.length > 1 && (
                <p className="text-xs text-slate-400">
                  „Neu erkennen“ nutzt nur das Hauptfoto. Es ist auch das Vorschaubild in der Liste.
                </p>
              )}
            </div>
          )}
          <PhotoLightbox
            photos={item.photos}
            index={lightbox}
            onClose={() => setLightbox(null)}
          />

          {item.attachments.length > 0 && (
            <ul className="space-y-1">
              {item.attachments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => showAttachment(a)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:underline"
                    title={`${a.filename} öffnen`}
                  >
                    <FileText className="h-4 w-4 shrink-0 text-red-500" />
                    <span className="truncate">{a.filename}</span>
                    <span className="shrink-0 text-xs text-slate-400">
                      {fmtSize(a.size_bytes)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeAttachment(a)}
                    disabled={busy}
                    title="PDF löschen"
                    aria-label={`${a.filename} löschen`}
                    className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:text-red-600 disabled:opacity-50 dark:text-slate-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Kamera und Galerie getrennt: mit capture bietet das Handy nur die Kamera an. */}
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            onChange={(e) => uploadFiles(e, addPhoto)}
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            className="visually-hidden"
            onChange={(e) => uploadFiles(e, addPhoto)}
          />
          <input
            ref={pdfRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="visually-hidden"
            onChange={(e) => uploadFiles(e, addAttachment)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => cameraRef.current?.click()}
              disabled={busy}
            >
              <Camera className="h-4 w-4" /> Foto aufnehmen
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => galleryRef.current?.click()}
              disabled={busy}
            >
              <Images className="h-4 w-4" /> Fotos auswählen
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => pdfRef.current?.click()}
              disabled={busy}
            >
              <Paperclip className="h-4 w-4" /> PDF anhängen
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={reRecognize}
              disabled={busy || recognizing}
              title={
                item.photos.length > 0
                  ? 'Anhand des Hauptfotos per Vision neu erkennen'
                  : 'Kategorie per LLM anhand des Namens erkennen'
              }
            >
              {recognizing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanSearch className="h-4 w-4" />
              )}
              Neu erkennen
            </Button>
          </div>
          {uploading && (
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Lädt hoch…
            </p>
          )}
          {fileError && <p className="text-sm text-red-500">{fileError}</p>}
          {catHint && <p className="text-xs text-amber-600">{catHint}</p>}

          <Field label="Name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={autoCategorize}
              placeholder="Objektname"
            />
          </Field>
          <Field label="Kategorie">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">— keine —</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bereich">
              <Select value={areaId ?? ''} onChange={(e) => setAreaId(e.target.value || null)}>
                <option value="">Ohne Bereich</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Neupreis">
              <Input
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="z.B. 89,99"
              />
              {item.price_new != null && item.price_determined_at && (
                <p className="mt-1 text-xs text-slate-400">
                  ermittelt am {fmtDate(item.price_determined_at)}
                </p>
              )}
            </Field>
          </div>

          {priceAvailable && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={suggestPrice}
                disabled={estimating}
              >
                {estimating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 text-indigo-500" />
                )}
                Preis vorschlagen
              </Button>
              {priceError && <p className="mt-1 text-sm text-red-500">{priceError}</p>}
              {suggestion && (
                <div className="mt-2 rounded-xl bg-indigo-50 p-3 text-sm dark:bg-indigo-500/10">
                  <p className="text-slate-600 dark:text-slate-300">
                    {suggestion.note ||
                      (suggestion.mode === 'websearch'
                        ? 'Vorschlag mit Websuche'
                        : 'LLM-Schätzung')}
                  </p>
                  {suggestion.sources.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {suggestion.sources.map((s, i) => (
                        <li key={i} className="truncate">
                          <a
                            href={s}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {s}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          <Field label="Beschreibung">
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="optional"
            />
          </Field>

          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={forSale}
                onChange={(e) => setForSale(e.target.checked)}
              />
              Zu verkaufen
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={forDisposal}
                onChange={(e) => setForDisposal(e.target.checked)}
              />
              Zu entsorgen
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button variant="danger" size="sm" onClick={remove} disabled={busy}>
              <Trash2 className="h-4 w-4" /> Löschen
            </Button>
            <div className="flex flex-wrap gap-2">
              {item.needs_verification ? (
                <>
                  <Button variant="secondary" onClick={save} disabled={busy}>
                    Speichern & schließen
                  </Button>
                  <Button onClick={saveAndNext} disabled={busy}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Speichern & nächstes
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" onClick={onClose} disabled={busy}>
                    Abbrechen
                  </Button>
                  <Button onClick={save} disabled={busy}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Speichern'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}

function fmtSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
        {label}
      </label>
      {children}
    </div>
  )
}
