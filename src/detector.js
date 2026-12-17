import { locate } from './regions.js'

// One small transferred frame in flight; recognition has its own worker.
self.onmessage = ({ data: { image, layout } }) => {
  self.postMessage(locate(image, layout, true))
}
