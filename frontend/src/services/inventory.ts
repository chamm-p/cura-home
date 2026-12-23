import api from './api'

export interface Area {
  id: string
  name: string
  sort_order: number
}

export interface Photo {
  id: string
  url: string
  thumb_url: string
  is_primary: boolean
}

export interface Attachment {
  id: string
  filename: string
  size_bytes: number
}

export interface Item {
  id: string
  area_id: string | null
  name: string | null
  category: string | null
  description: string | null
  price_new: number | null
  price_source: string | null
  price_determined_at: string | null
  is_catalogued: boolean
  for_sale: boolean
  for_disposal: boolean
  needs_verification: boolean
  custom_values: Record<string, unknown>
  created_at: string
  updated_at: string
  photos: Photo[]
  attachments: Attachment[]
}

export interface AreaSummary {
  area_id: string | null
  area_name: string
  item_count: number
  total_price: number
  items_without_price: number
}

export interface InventorySummary {
  by_area: AreaSummary[]
  total_price: number
  total_items: number
}

// ─── Areas ───
export const listAreas = () => api.get<Area[]>('/api/areas').then((r) => r.data)
export const createArea = (name: string) =>
  api.post<Area>('/api/areas', { name }).then((r) => r.data)
export const updateArea = (id: string, body: Partial<Area>) =>
  api.put<Area>(`/api/areas/${id}`, body).then((r) => r.data)
export const deleteArea = (id: string) => api.delete(`/api/areas/${id}`)

// ─── Items ───
export interface ItemFilters {
  area_id?: string | null
  uncatalogued?: boolean
  no_price?: boolean
  category?: string | null
  needs_verification?: boolean
  for_sale?: boolean
  for_disposal?: boolean
}

export function listItems(filters: ItemFilters = {}) {
  const params: Record<string, string> = {}
  if (filters.area_id) params.area_id = filters.area_id
  if (filters.uncatalogued) params.uncatalogued = 'true'
  if (filters.no_price) params.no_price = 'true'
  if (filters.category) params.category = filters.category
  if (filters.needs_verification) params.needs_verification = 'true'
  if (filters.for_sale) params.for_sale = 'true'
  if (filters.for_disposal) params.for_disposal = 'true'
  return api.get<Item[]>('/api/items', { params }).then((r) => r.data)
}

export const getItem = (id: string) =>
  api.get<Item>(`/api/items/${id}`).then((r) => r.data)

export interface ItemPayload {
  area_id?: string | null
  name?: string | null
  category?: string | null
  description?: string | null
  price_new?: number | null
  is_catalogued?: boolean
  for_sale?: boolean
  for_disposal?: boolean
  needs_verification?: boolean
  custom_values?: Record<string, unknown>
}

export const createItem = (body: ItemPayload) =>
  api.post<Item>('/api/items', body).then((r) => r.data)
export const updateItem = (id: string, body: ItemPayload) =>
  api.put<Item>(`/api/items/${id}`, body).then((r) => r.data)
export const deleteItem = (id: string) => api.delete(`/api/items/${id}`)

export const getSummary = () =>
  api.get<InventorySummary>('/api/items/summary').then((r) => r.data)

export function capture(file: File, areaId: string | null) {
  const form = new FormData()
  form.append('file', file)
  if (areaId) form.append('area_id', areaId)
  return api.post<Item>('/api/items/capture', form).then((r) => r.data)
}

// Stößt Erkennung + Pricing asynchron über die (neuen) Objekte an.
export const processItems = (itemIds: string[]) =>
  api
    .post<{ scheduled: number }>('/api/items/process', { item_ids: itemIds })
    .then((r) => r.data)

// ─── Bulk-Aktionen ───
export const bulkDeleteItems = (itemIds: string[]) =>
  api.post<{ affected: number }>('/api/items/bulk/delete', { item_ids: itemIds }).then((r) => r.data)

export const bulkSetArea = (itemIds: string[], areaId: string | null) =>
  api
    .post<{ affected: number }>('/api/items/bulk/area', { item_ids: itemIds, area_id: areaId })
    .then((r) => r.data)

export function addPhoto(itemId: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  return api.post<Item>(`/api/items/${itemId}/photos`, form).then((r) => r.data)
}

export const deletePhoto = (itemId: string, photoId: string) =>
  api.delete<Item>(`/api/items/${itemId}/photos/${photoId}`).then((r) => r.data)

// Hauptfoto = Grundlage für „Neu erkennen" und Vorschaubild in der Liste.
export const setPrimaryPhoto = (itemId: string, photoId: string) =>
  api.put<Item>(`/api/items/${itemId}/photos/${photoId}/primary`).then((r) => r.data)

// ─── PDF-Anhänge ───
export function addAttachment(itemId: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  return api.post<Item>(`/api/items/${itemId}/attachments`, form).then((r) => r.data)
}

export const deleteAttachment = (itemId: string, attachmentId: string) =>
  api.delete<Item>(`/api/items/${itemId}/attachments/${attachmentId}`).then((r) => r.data)

// PDFs liegen hinter der Anmeldung, deshalb als Blob laden. Der Tab wird sofort
// geöffnet: nach dem await würden ihn Safari & Co. als Popup blockieren.
export async function openAttachment(itemId: string, attachmentId: string) {
  const tab = window.open('', '_blank')
  try {
    const resp = await api.get(`/api/items/${itemId}/attachments/${attachmentId}`, {
      responseType: 'blob',
    })
    const url = URL.createObjectURL(resp.data as Blob)
    if (tab) tab.location.href = url
    else window.location.href = url
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
}

// Erneute Vision-Erkennung eines bestehenden Objekts (anhand seines Hauptfotos).
export const recognizeItem = (itemId: string) =>
  api.post<Item>(`/api/items/${itemId}/recognize`).then((r) => r.data)

// ─── Vision ───
export const visionStatus = () =>
  api
    .get<{ available: boolean; backend: string | null }>('/api/vision/status')
    .then((r) => r.data)

// Kategorie aus dem Namen vorschlagen (Text, ohne Foto). null = nichts/kein Backend.
export const categorizeName = (name: string) =>
  api
    .post<{ category: string | null }>('/api/vision/categorize', { name })
    .then((r) => r.data.category)
