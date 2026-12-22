// Segmentation worker for automatic multi-card detection. One dedicated worker
// owns the ONNX session; the caller decides when to terminate it so the WASM
// heap is free before OCR starts.
import * as ort from './ort.wasm.min.mjs'
import { tensorFor } from './field-boxes.js'
import { decodeCardMasks } from './card-masks.js'
import { densePage, locate } from './regions.js'
import { QUALITY, debugDecision, filterClusters } from './card-quality.js'
import {
  SCAN,
  dilateMask,
  erodeMask,
  largestComponent,
  maskArea,
  canvasPixels,
  cardsFromClusters,
  claheCanvas,
  claheImage,
  drawView,
  fitCanvas,
  fullView,
  liveCards,
  proposalFromQuad,
  dropRejectedRegions,
  proposalFromView,
  rejectedRegion,
  resolveConfidence,
  resolveDecodeConfidence,
  resolveModel,
  stretchImage,
  summarizeProposals,
  tileViews,
  unsharpCanvas,
} from './card-detect.js'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href
ort.env.logLevel = 'error'

// Sessions are cached by file name, so a still model and a lighter live model
// can be used in the same camera session without reloading on every switch.
// Retrained exports are selected by file and side; the decoder reads the mask
// prototype count and spatial grid from the ONNX output, so one card class
// with 32 prototypes works at 320, 384 or 512 square input.
const sessions = new Map()
const loading = new Map()

async function model(file = 'cards.onnx') {
  if (sessions.has(file)) return sessions.get(file)
  if (!loading.has(file)) {
    const task = ort.InferenceSession.create(new URL(file, self.location.href).href, {
      executionProviders: ['wasm'],
    })
    loading.set(file, task)
    task.catch(() => loading.delete(file))
  }
  const session = await loading.get(file)
  sessions.set(file, session)
  loading.delete(file)
  return session
}



const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

async function scan(source, options = {}) {
  const config = { ...SCAN, ...options }
  const live = options.mode === 'live'
  const captureOnly = options.mode === 'capture'
  const sourceW = source.width,
    sourceH = source.height,
    long = Math.max(sourceW, sourceH)
  const working = options.working || (live ? config.working : config.working)
  const work = fitCanvas(source, working)
  const workW = work.width,
    workH = work.height
  const { file: modelFile, side: modelSide } = resolveModel(live, options, config, captureOnly)
  const confidence = resolveConfidence(live, options, config)
  const decodeConfidence = resolveDecodeConfidence(live, options, config)
  const sess = await model(modelFile)
  const proposals = [],
    rejects = [],
    edgeQuads = []
  let viewsRun = 0,
    rawCards = 0,
    rejected = 0
  const started = now()

  async function runView(view, prep = 'plain') {
    viewsRun++
    const drawn = drawView(source, view, modelSide)
    if (prep === 'contrast') unsharpCanvas(drawn.canvas, config.contrast)
    else if (prep === 'clahe') claheCanvas(drawn.canvas, config.clahe)
    const { input } = tensorFor(drawn.canvas, ort, modelSide)
    const outputs = await sess.run({ [sess.inputNames[0]]: input })
    const decoded = decodeCardMasks(
      Object.values(outputs),
      { width: view.w, height: view.h, scale: drawn.scale, dx: drawn.dx, dy: drawn.dy },
      { confidence: decodeConfidence, iou: config.iou, maxCards: config.decodeMaxCards },
    )
    rawCards += decoded.cards.length
    const raster = {
      ...view,
      scale: drawn.scale,
      mw: decoded.width,
      mh: decoded.height,
    }
    for (const card of decoded.cards) {
      const proposal = proposalFromView({
        card,
        labels: decoded.labels,
        view: raster,
        viewId: view.id,
        prep,
        sourceW,
        sourceH,
        workW,
        workH,
        config,
      })
      if (proposal) proposals.push(proposal)
      else {
        rejected++
        const region = rejectedRegion(card, view, { sourceW, sourceH, workW, workH, config })
        if (region) rejects.push(region)
      }
    }
    return decoded.cards.length
  }

  async function edgeProposals() {
    const edge = fitCanvas(source, config.edgeWorking)
    const pixels = canvasPixels(edge)
    const found = []
    edgeQuads.length = 0
    const collect = (quads, method) => {
      for (const quad of quads) {
        const proposal = proposalFromQuad(quad, {
          edgeW: edge.width,
          edgeH: edge.height,
          sourceW,
          sourceH,
          workW,
          workH,
          config,
        })
        if (proposal) {
          proposal.prep = method
          found.push(proposal)
        }
      }
    }
    const strong = () =>
      found.some((p) => Math.max(p.mask.w, p.mask.h) >= config.edge.strongFraction * Math.max(workW, workH))
    const step = (method, img) => {
      const quads = locate(img, null)
      edgeQuads.push({ method, quads })
      collect(quads, method)
    }
    step('edge', pixels)
    if (!strong()) {
      step('stretch', stretchImage(pixels))
      if (!strong()) step('clahe', claheImage(pixels))
    }
    return found
  }

  const full = fullView(sourceW, sourceH)
  let clusters = []
  let dense = false

  if (live || captureOnly) {
    // Camera path: one full-frame view. Live returns only quads; capture returns
    // cleaned masks for the ready cards. Low-contrast fallbacks are opt-in so a
    // normal live tick stays one view.
    await runView(full, 'plain')
    // Low-contrast cards: CLAHE is the cheap live fallback. The capture scan
    // also tries one unsharp view; live keeps empty ticks fast.
    if (options.fallbacks && rawCards === 0) await runView(full, 'clahe')
    if (captureOnly && options.contrastFallback && rawCards === 0) await runView(full, 'contrast')
    if (live && options.fallbacks && rawCards === 0 && options.edgeFallback)
      proposals.push(...(await edgeProposals()))
    // Dense capture: small tracked cards mean a pile, so 2x2 tiles find the rest.
    if (captureOnly && String(options.views || '').includes('2x2'))
      for (const view of tileViews(sourceW, sourceH, { grid: 2, fraction: config.tileFraction })) await runView(view, config.tilePrep)
    clusters = summarizeProposals(proposals, config)
  } else {
    await runView(full, 'plain')
    clusters = summarizeProposals(proposals, config)
    const fullCount = clusters.length
    if (fullCount === 0) {
      dense = densePage(canvasPixels(work), [
        { x: 0, y: 0 },
        { x: workW, y: 0 },
        { x: workW, y: workH },
        { x: 0, y: workH },
      ])
      if (!dense) {
        await runView(full, 'clahe')
        clusters = summarizeProposals(proposals, config)
        if (clusters.length === 0) {
          await runView(full, 'contrast')
          clusters = summarizeProposals(proposals, config)
        }
        if (clusters.length === 0) {
          proposals.push(...(await edgeProposals()))
          clusters = summarizeProposals(proposals, config)
          const dominant = clusters.some(
            (c) => Math.max(c.bbox.w, c.bbox.h) >= config.edge.strongFraction * Math.max(workW, workH),
          )
          if (!dominant) {
            for (const view of tileViews(sourceW, sourceH, { grid: config.tileGrid, fraction: config.tileFraction })) await runView(view, config.tilePrep)
            clusters = summarizeProposals(proposals, config)
          }
        } else if (!clusters.some((c) => Math.max(c.bbox.w, c.bbox.h) >= 0.35 * Math.max(workW, workH))) {
          // Weak contrast detections: combine edge and tiled views too.
          proposals.push(...(await edgeProposals()))
          clusters = summarizeProposals(proposals, config)
          if (!clusters.some((c) => Math.max(c.bbox.w, c.bbox.h) >= 0.35 * Math.max(workW, workH))) {
            for (const view of tileViews(sourceW, sourceH, { grid: config.tileGrid, fraction: config.tileFraction })) await runView(view, config.tilePrep)
            clusters = summarizeProposals(proposals, config)
          }
        }
      }
    } else if (fullCount >= 3) {
      // Match the benchmarked full + CLAHE configuration: the contrast view
      // often separates cards the plain full frame missed.
      await runView(full, 'clahe')
      clusters = summarizeProposals(proposals, config)
      if (config.tiles !== 'fallback') {
        for (const view of tileViews(sourceW, sourceH, { grid: config.tileGrid, fraction: config.tileFraction })) await runView(view, config.tilePrep)
        clusters = summarizeProposals(proposals, config)
      }
    } else {
      await runView(full, 'clahe')
      clusters = summarizeProposals(proposals, config)
    }
  }

  if (!live) clusters = dropRejectedRegions(clusters, rejects, config)
  // Stage two: low-confidence proposals were only used to build and merge
  // masks; a cluster must reach the accept threshold to become a card. Edge
  // clusters carry the edge score (0.8), so a large edge card still passes.
  clusters = clusters.filter((c) => c.score >= confidence)
  // False-positive screen: drop clear non-card clusters (dark clothing, desk
  // strips, edge-on stacks, fragments) before they become cards. `options.
  // quality: false` disables it; `options.qualityModel` (0.99) enables the
  // optional learned verifier, which is off by default.
  let quality = null
  if (options.quality !== false && clusters.length) {
    const qualityConfig = options.quality && typeof options.quality === 'object' ? options.quality : QUALITY
    quality = filterClusters(canvasPixels(work), clusters, { views: viewsRun, clusters: clusters.length, modelThreshold: options.qualityModel }, qualityConfig)
    clusters = quality.clusters
  }
  const maxCards = live ? config.liveMaxCards : config.maxCards
  const liveOut = live ? liveCards(clusters, { workW, workH, maxCards }) : null
  const { cards, labels } = liveOut ? { cards: liveOut, labels: null } : cardsFromClusters(clusters, { workW, workH, maxCards, masks: true, debug: !!options.debug })
  const result = {
    ok: true,
    mode: live ? 'live' : captureOnly ? 'capture' : 'auto',
    width: workW,
    height: workH,
    sourceWidth: sourceW,
    sourceHeight: sourceH,
    cards,
    ...(labels ? { labels } : {}),
    dense,
    stats: { model: modelFile, side: modelSide, confidence, decodeConfidence, views: viewsRun, rawCards, rejected, rejects: rejects.length, proposals: proposals.length, clusters: clusters.length, quality: quality ? quality.dropped.length : 0, qualityMs: quality?.ms ?? 0, ms: Math.round(now() - started) },
  }
  if (options.debug && quality) result.qualityDebug = quality.decisions.map((d, i) => debugDecision(d, i))
  if (options.debug) result.edgeQuads = edgeQuads
  if (options.debug) result.clustersDebug = clusters.map((c) => ({ score: Math.round(c.score * 1000) / 1000, area: c.area, bbox: [c.bbox.x, c.bbox.y, c.bbox.w, c.bbox.h], edgeCode: c.edgeOnly, members: c.members.map((m) => ({ score: Math.round(m.score * 1000) / 1000, view: m.viewId, prep: m.prep, area: m.area, detail: Math.round(m.detail), bbox: [m.mask.x, m.mask.y, m.mask.w, m.mask.h] })) }))
  if (options.debug) result.proposals = proposals.map((p) => ({ score: Math.round(p.score * 1000) / 1000, prep: p.prep, view: p.viewId, bbox: [p.mask.x, p.mask.y, p.mask.w, p.mask.h], area: p.area, edge: p.edge, comp: largestComponent(p.mask).size }))
  if (options.debug) result.clusterMasks = clusters.map((c) => ({ x: c.mask.x, y: c.mask.y, w: c.mask.w, h: c.mask.h, data: c.mask.data }))
  if (options.debug) result.clusterClean = clusters.map((c) => { const er = erodeMask(c.mask, 2); const ec = largestComponent(er); const dl = dilateMask({ x: ec.x, y: ec.y, w: ec.w, h: ec.h, data: ec.data }, 2); const dc = largestComponent(dl); return { score: Math.round(c.score * 1000) / 1000, area: maskArea(c.mask), comp: largestComponent(c.mask).size, erode: ec.size, dilate: dc.size, rawBbox: [c.mask.x, c.mask.y, c.mask.w, c.mask.h] } })
  return result
}

self.onmessage = async ({ data }) => {
  if (data?.type === 'warm') {
    try {
      const options = data.options || {}
      const still = resolveModel(false, options)
      await model(still.file)
      if (options.live !== false) {
        const liveModel = resolveModel(true, options)
        if (liveModel.file !== still.file) await model(liveModel.file)
      }
      self.postMessage({ ok: true, warm: true })
    } catch (error) {
      self.postMessage({ ok: false, error: String(error?.message || error) })
    }
    return
  }
  let source
  try {
    source = data.source
    const result = await scan(source, data.options || {})
    const transfer = result.labels ? [result.labels.buffer] : []
    source?.close?.()
    self.postMessage(result, transfer)
  } catch (error) {
    try {
      source?.close?.()
    } catch {
      /* already closed */
    }
    self.postMessage({ ok: false, error: String(error?.message || error) })
  }
}
