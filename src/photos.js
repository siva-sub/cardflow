import { useEffect, useRef, useState } from 'preact/hooks'

// Some desktops provide a filename but no MIME type. The decoder still verifies the image.
export function isPhoto(file) {
  return (
    file.type.startsWith('image/') ||
    ((!file.type || file.type === 'application/octet-stream') &&
      /\.(?:jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(file.name))
  )
}

// Mounted only on Scanner. Keep file drops from navigating away, even over a dialog.
export function usePhotoDrop(onFiles) {
  const [drag, setDrag] = useState(false)
  const handler = useRef()
  handler.current = onFiles
  useEffect(() => {
    const reset = () => setDrag(false)
    const leave = (event) => {
      if (!event.relatedTarget) reset()
    }
    const receive = (event) => {
      const data = event.dataTransfer
      if (!data?.types.includes('Files')) return
      event.preventDefault()
      const accept = handler.current && !document.querySelector('dialog[open]')
      if (event.type === 'drop') {
        reset()
        if (accept) handler.current(Array.from(data.files))
      } else {
        data.dropEffect = accept ? 'copy' : 'none'
        setDrag(!!accept)
      }
    }
    const events = {
      dragenter: receive,
      dragover: receive,
      drop: receive,
      dragleave: leave,
      dragend: reset,
      blur: reset,
    }
    for (const [type, fn] of Object.entries(events)) window.addEventListener(type, fn)
    return () => {
      for (const [type, fn] of Object.entries(events)) window.removeEventListener(type, fn)
    }
  }, [])
  return drag && !!onFiles
}
