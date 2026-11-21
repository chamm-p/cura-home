import * as RadixDialog from '@radix-ui/react-dialog'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Photo } from '../services/inventory'

// Großansicht der Fotos eines Objekts. Als eigener Radix-Dialog, damit
// Escape/Klick daneben nur die Lightbox schließt, nicht den Bearbeiten-Dialog.
export function PhotoLightbox({
  photos,
  index,
  onClose,
}: {
  photos: Photo[]
  index: number | null
  onClose: () => void
}) {
  const [current, setCurrent] = useState(index ?? 0)
  useEffect(() => {
    if (index !== null) setCurrent(index)
  }, [index])

  const open = index !== null && photos.length > 0
  const many = photos.length > 1
  const prev = () => setCurrent((i) => (i - 1 + photos.length) % photos.length)
  const next = () => setCurrent((i) => (i + 1) % photos.length)
  const photo = photos[Math.min(current, photos.length - 1)]

  return (
    <RadixDialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[60] bg-black/90" />
        <RadixDialog.Content
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 focus:outline-none"
          onClick={onClose}
          onKeyDown={(e) => {
            if (!many) return
            if (e.key === 'ArrowLeft') prev()
            if (e.key === 'ArrowRight') next()
          }}
          aria-describedby={undefined}
        >
          <RadixDialog.Title className="sr-only">Foto</RadixDialog.Title>
          {photo && (
            <img
              src={photo.url}
              alt=""
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          )}
          <RadixDialog.Close
            className="absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
            aria-label="Schließen"
          >
            <X className="h-6 w-6" />
          </RadixDialog.Close>
          {many && (
            <>
              <button
                type="button"
                aria-label="Vorheriges Foto"
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                onClick={(e) => {
                  e.stopPropagation()
                  prev()
                }}
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="Nächstes Foto"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                onClick={(e) => {
                  e.stopPropagation()
                  next()
                }}
              >
                <ChevronRight className="h-6 w-6" />
              </button>
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-sm text-white">
                {current + 1} / {photos.length}
              </div>
            </>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
