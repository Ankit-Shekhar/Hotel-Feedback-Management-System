import { useState } from 'react'
import { LuxuryButton } from '../../components/ui'

function HotelPhotoGallery({ hotel, photos, loading, selectedFiles, onFilesChange, onAddPhotos, onReplacePhoto, onDeletePhoto, onDragReorder }) {
  const [draggedPhotoId, setDraggedPhotoId] = useState(null)

  const dropOn = (targetPhotoId) => {
    const sourcePhotoId = draggedPhotoId
    setDraggedPhotoId(null)
    if (sourcePhotoId && targetPhotoId && sourcePhotoId !== targetPhotoId) onDragReorder(sourcePhotoId, targetPhotoId)
  }

  return <section className="space-y-4 rounded-xl border border-white/10 bg-primary/45 p-4">
    <div>
      <p className="text-sm font-medium">Hotel photo gallery</p>
      <p className="mt-1 text-xs text-ivory/55">{photos.length}/10 photos. Drag photos to reorder; the first photo is the public listing thumbnail.</p>
    </div>
    {photos.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{photos.map((photo, index) => <article
      key={photo._id || photo.publicId || photo.url || index}
      draggable={!loading && Boolean(photo._id)}
      onDragStart={() => setDraggedPhotoId(photo._id)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); dropOn(photo._id) }}
      className="overflow-hidden rounded-xl border border-white/10 bg-secondary/70"
    >
      <img src={photo.url} alt={`${hotel.name} gallery photo ${index + 1}`} className="h-40 w-full object-cover" />
      <div className="space-y-3 p-3">
        <p className="text-xs text-goldSoft">{index === 0 ? 'Listing thumbnail · First position' : `Gallery photo ${index + 1} · Drag to reorder`}</p>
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
