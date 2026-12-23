import { useEffect, useRef } from 'react'
import { LuxuryButton } from '../../components/ui'

function HotelPhotoGallery({ hotel, photos, loading, selectedFiles, onFilesChange, onAddPhotos, onReplacePhoto, onDeletePhoto, onDragReorder }) {
  const dragRef = useRef(null)
  const reorderRef = useRef(onDragReorder)
  reorderRef.current = onDragReorder

  useEffect(() => {
    const onPointerMove = (event) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const element = document.elementFromPoint(event.clientX, event.clientY)
      const targetCard = element?.closest('[data-gallery-photo-id]')
      if (targetCard) drag.targetId = targetCard.dataset.galleryPhotoId
    }
    const onPointerUp = (event) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      dragRef.current = null
      if (drag.targetId && drag.targetId !== drag.sourceId) reorderRef.current(drag.sourceId, drag.targetId)
    }
    const onPointerCancel = () => { dragRef.current = null }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [])

  const beginDrag = (event, photoId) => {
    if (loading || !photoId) return
    event.preventDefault()
    dragRef.current = { pointerId: event.pointerId, sourceId: photoId, targetId: photoId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  return <section className="space-y-4 rounded-xl border border-white/10 bg-primary/45 p-4">
    <div>
      <p className="text-sm font-medium">Hotel photo gallery</p>
      <p className="mt-1 text-xs text-ivory/55">{photos.length}/10 photos. Hold the drag handle and move a photo; the first photo is the public listing thumbnail.</p>
    </div>
    {photos.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{photos.map((photo, index) => <article
      key={photo._id || photo.publicId || photo.url || index}
      data-gallery-photo-id={photo._id || undefined}
      className="overflow-hidden rounded-xl border border-white/10 bg-secondary/70"
    >
      <img draggable="false" src={photo.url} alt={`${hotel.name} gallery photo ${index + 1}`} className="h-40 w-full select-none object-cover" />
      <div className="space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-goldSoft">{index === 0 ? 'Listing thumbnail · First position' : `Gallery photo ${index + 1}`}</p>
          <button type="button" disabled={loading || !photo._id} onPointerDown={(event) => beginDrag(event, photo._id)} onClick={(event) => event.preventDefault()} aria-label={`Drag photo ${index + 1} to reorder`} title="Hold and drag to reorder" className="touch-none cursor-grab rounded-lg border border-white/15 px-3 py-2 text-xs text-ivory/75 active:cursor-grabbing disabled:opacity-40">Hold and drag</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <label htmlFor={`replace-hotel-photo-${photo._id || index}`} className={`cursor-pointer rounded-full border border-gold/30 px-3 py-2 text-xs font-semibold text-gold ${loading || !photo._id ? 'pointer-events-none opacity-50' : ''}`}>Replace image</label>
          <input id={`replace-hotel-photo-${photo._id || index}`} type="file" accept="image/*" className="hidden" disabled={loading || !photo._id} onChange={(event) => { onReplacePhoto(photo._id, event.target.files?.[0]); event.target.value = '' }} />
          <LuxuryButton type="button" disabled={loading || !photo._id} className="border border-red-300/30 bg-transparent px-3 py-2 text-xs text-red-100" onClick={() => onDeletePhoto(photo._id)}>Remove</LuxuryButton>
        </div>
      </div>
    </article>)}</div> : <p className="rounded-lg border border-dashed border-white/15 p-5 text-sm text-ivory/60">No photos in the gallery. Add a photo to set the hotel thumbnail.</p>}
    {photos.length < 10 ? <div className="space-y-3 border-t border-white/10 pt-4">
      <label className="block space-y-2 text-sm text-ivory/80">Add photos ({10 - photos.length} remaining)<input type="file" accept="image/*" multiple onChange={onFilesChange} className="block w-full rounded-xl border border-white/10 p-3" /></label>
      <LuxuryButton type="button" disabled={loading || selectedFiles.length === 0} onClick={onAddPhotos}>{loading ? 'Saving gallery...' : `Add ${selectedFiles.length || ''} photo${selectedFiles.length === 1 ? '' : 's'}`}</LuxuryButton>
    </div> : <p className="border-t border-white/10 pt-4 text-sm text-ivory/55">The gallery has reached its 10-photo limit. Remove a photo to add another.</p>}
  </section>
}

export default HotelPhotoGallery
