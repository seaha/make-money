// ===== State =====
let isUnlocked = false
let originalImage = null
let processedCanvas = null
let currentMask = null
let currentMaskData = null
let mode = "ai"
let bgColor = "#ffffff"
let suitOverlay = "none"
let usingCustomSize = false
let mediaPipeReady = false
let selfieSegmentation = null
let manualSampled = false

const $ = id => document.getElementById(id)
const canvas = $("previewCanvas")
const ctx = canvas.getContext("2d")

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show")
  setTimeout(() => t.classList.remove("show"), 2200)
}

// ===== Upload =====
$("uploadArea").addEventListener("click", () => $("fileInput").click())
$("uploadArea").addEventListener("dragover", e => { e.preventDefault(); $("uploadArea").style.borderColor="#007aff" })
$("uploadArea").addEventListener("dragleave", () => { $("uploadArea").style.borderColor="#d2d2d7" })
$("uploadArea").addEventListener("drop", e => { e.preventDefault(); $("uploadArea").style.borderColor="#d2d2d7"; handleFile(e.dataTransfer.files[0]) })
$("fileInput").addEventListener("change", e => { if(e.target.files[0]) handleFile(e.target.files[0]) })

function handleFile(file) {
  if(!file || !file.type.startsWith("image/")) return toast("请上传图片")
  const reader = new FileReader()
  reader.onload = e => {
    const img = new Image()
    img.onload = () => {
      originalImage = img; processedCanvas = null; currentMask = null; currentMaskData = null; manualSampled = false
      $("placeholder").style.display = "none"; canvas.style.display = "block"
      $("editSection").style.display = "flex"; $("previewInfo").style.display = "block"
      canvas.width = img.width; canvas.height = img.height
      ctx.drawImage(img, 0, 0)
      setStatus("已上传", "ready")
      if(mode === "manual") setupManualCanvas()
    }
    img.src = e.target.result
  }
  reader.readAsDataURL(file)
}

function setStatus(text, cls) {
  $("statusBadge").textContent = text
  $("statusBadge").className = "status-badge" + (cls ? " " + cls : "")
}

// ===== Size =====
const SIZES = {
  "1cun":{w:25,h:35},"2cun":{w:35,h:49},
  "xiaoyicun":{w:22,h:32},"dayicun":{w:33,h:48}
}
$("sizeSelect").addEventListener("change", function() {
  $("customSizeRow").style.display = this.value==="custom" ? "flex" : "none"
  usingCustomSize = this.value === "custom"
  updatePreview()
})

// ===== Background Color =====
document.querySelectorAll(".color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"))
    btn.classList.add("active"); bgColor = btn.dataset.color; updatePreview()
  })
})

// ===== Suit =====
document.querySelectorAll(".toggle-btn[data-suit]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".toggle-btn[data-suit]").forEach(b => b.classList.remove("active"))
    btn.classList.add("active"); suitOverlay = btn.dataset.suit; updatePreview()
  })
})

// ===== Mode Switch =====
document.querySelectorAll("#modeGroup .toggle-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#modeGroup .toggle-btn").forEach(b => b.classList.remove("active"))
    btn.classList.add("active"); mode = btn.dataset.mode
    $("manualHint").style.display = mode === "manual" ? "block" : "none"
    if(mode === "manual" && originalImage) setupManualCanvas()
  })
})

// ===== Manual Background Removal (Click-to-Sample) =====
let clickHandler = null
function setupManualCanvas() {
  if(clickHandler) canvas.removeEventListener("click", clickHandler)
  canvas.style.cursor = "crosshair"
  clickHandler = function(e) {
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const mx = Math.round((e.clientX - rect.left) * scaleX)
    const my = Math.round((e.clientY - rect.top) * scaleY)
    if(mx < 0 || mx >= canvas.width || my < 0 || my >= canvas.height) return
    doManualFill(mx, my)
  }
  canvas.addEventListener("click", clickHandler)
}

function doManualFill(sx, sy) {
  if(!originalImage) return
  setStatus("正在处理...", "processing")

  // Get the original image pixel data
  const tempC = document.createElement("canvas")
  tempC.width = originalImage.width; tempC.height = originalImage.height
  const tctx = tempC.getContext("2d")
  tctx.drawImage(originalImage, 0, 0)
  const imgData = tctx.getImageData(0, 0, tempC.width, tempC.height)
  const d = imgData.data

  // Sample the clicked pixel
  const idx = (sy * tempC.width + sx) * 4
  const sr = d[idx], sg = d[idx+1], sb = d[idx+2]

  // Flood-fill to find background - but instead of actual flood fill,
  // use color similarity threshold to mark background pixels
  const tolerance = 40
  const mask = new Uint8Array(tempC.width * tempC.height)

  // Use edge-aware flood fill: expand from click point
  const visited = new Uint8Array(tempC.width * tempC.height)
  const queue = [{x:sx, y:sy}]
  visited[sy * tempC.width + sx] = 1

  while(queue.length > 0) {
    const {x, y} = queue.shift()
    const pi = (y * tempC.width + x) * 4
    const pr = d[pi], pg = d[pi+1], pb = d[pi+2]
    const diff = Math.abs(pr - sr) + Math.abs(pg - sg) + Math.abs(pb - sb)

    // Check edge strength using neighboring pixels
    let edgeStrength = 0
    if(x > 0) {
      const ni = (y * tempC.width + (x-1)) * 4
      edgeStrength += Math.abs(d[ni]-pr) + Math.abs(d[ni+1]-pg) + Math.abs(d[ni+2]-pb)
    }
    if(x < tempC.width-1) {
      const ni = (y * tempC.width + (x+1)) * 4
      edgeStrength += Math.abs(d[ni]-pr) + Math.abs(d[ni+1]-pg) + Math.abs(d[ni+2]-pb)
    }

    if(diff < tolerance && edgeStrength < 120) {
      mask[y * tempC.width + x] = 255 // mark as background

      // Neighbors
      const neighbors = [[-1,0],[1,0],[0,-1],[0,1]]
      for(const [nx, ny] of neighbors) {
        const px = x + nx, py = y + ny
        if(px >= 0 && px < tempC.width && py >= 0 && py < tempC.height && !visited[py * tempC.width + px]) {
          visited[py * tempC.width + px] = 1
          queue.push({x:px, y:py})
        }
      }
    }
  }

  // Create mask ImageData like MediaPipe format
  const maskCanvas = document.createElement("canvas")
  maskCanvas.width = tempC.width; maskCanvas.height = tempC.height
  const mctx = maskCanvas.getContext("2d")
  const maskImg = mctx.createImageData(tempC.width, tempC.height)
  for(let i=0; i<mask.length; i++) {
    maskImg.data[i*4] = mask[i]     // R = mask value
    maskImg.data[i*4+1] = mask[i]
    maskImg.data[i*4+2] = mask[i]
    maskImg.data[i*4+3] = 255
  }
  mctx.putImageData(maskImg, 0, 0)

  // Store the mask
  currentMaskData = maskImg.data
  currentMask = {segmentationMask: maskCanvas}

  // Apply to result
  const resultC = document.createElement("canvas")
  resultC.width = tempC.width; resultC.height = tempC.height
  const rctx = resultC.getContext("2d")
  rctx.drawImage(originalImage, 0, 0)
  const rData = rctx.getImageData(0, 0, tempC.width, tempC.height)
  const rd = rData.data
  const bg = hexToRgb(bgColor)
  for(let i=0; i<mask.length; i++) {
    if(mask[i] >= 128) {
      rd[i*4] = bg.r; rd[i*4+1] = bg.g; rd[i*4+2] = bg.b; rd[i*4+3] = 255
    }
  }
  rctx.putImageData(rData, 0, 0)
  processedCanvas = resultC

  manualSampled = true
  setStatus("完成(手动)", "ready")
  toast("✅ 背景已移除")
  updatePreview()
}

// ===== MediaPipe AI =====
async function initMediaPipe(useCDN = false) {
  if(typeof SelfieSegmentation === "undefined") return false
  try {
    const basePath = useCDN
      ? "https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/"
      : "./models/"
    selfieSegmentation = new SelfieSegmentation({locateFile: f => basePath + f})
    selfieSegmentation.setOptions({modelSelection:1, selfieMode:false})
    selfieSegmentation.onResults(r => { currentMask = r })
    const wc = document.createElement("canvas"); wc.width=200; wc.height=200
    wc.getContext("2d").fillRect(0,0,200,200)
    await selfieSegmentation.send({image: wc})
    mediaPipeReady = true; return true
  } catch(e) { console.error("MediaPipe init:", e); return false }
}

async function runSegmentation() {
  if(!originalImage) return
  setStatus("AI 抠图中...", "processing")

  try {
    if(!mediaPipeReady) {
      $("aiLoading").classList.add("show")
      // Try local first, then CDN
      let ok = await initMediaPipe(false)
      if(!ok) ok = await initMediaPipe(true)
      $("aiLoading").classList.remove("show")
      if(!ok) { toast("AI 模型加载失败"); setStatus("加载失败",""); return }
    }
    currentMaskData = null
    await selfieSegmentation.send({image: originalImage})
    if(!currentMask) { toast("抠图失败,重试"); return }

    const mc = document.createElement("canvas")
    mc.width = originalImage.width; mc.height = originalImage.height
    mc.getContext("2d").drawImage(currentMask.segmentationMask, 0, 0, originalImage.width, originalImage.height)
    currentMaskData = mc.getContext("2d").getImageData(0, 0, mc.width, mc.height).data

    const rc = document.createElement("canvas")
    rc.width = originalImage.width; rc.height = originalImage.height
    const rctx = rc.getContext("2d")
    rctx.drawImage(originalImage, 0, 0)
    const rd = rctx.getImageData(0,0,rc.width,rc.height).data
    const d = new Uint8ClampedArray(rd)
    const bg = hexToRgb(bgColor)
    for(let i=0; i<d.length; i+=4) {
      if(currentMaskData[i] < 128) {
        d[i]=bg.r; d[i+1]=bg.g; d[i+2]=bg.b; d[i+3]=255
      }
    }
    rctx.putImageData(new ImageData(d, rc.width, rc.height), 0, 0)
    processedCanvas = rc

    setStatus("抠图完成", "ready")
    toast("✅ AI 抠图完成！")
    updatePreview()
  } catch(e) {
    console.error(e); setStatus("抠图失败",""); toast("AI 出错，试试手动模式")
  }
}

$("processBtn").addEventListener("click", runSegmentation)

function hexToRgb(hex) {
  return {r:parseInt(hex.slice(1,3),16), g:parseInt(hex.slice(3,5),16), b:parseInt(hex.slice(5,7),16)}
}

// ===== Preview =====
function updatePreview() {
  if(!processedCanvas && !originalImage) return
  if(processedCanvas && (currentMaskData || currentMask)) {
    // Re-apply current bg color
    const tc = document.createElement("canvas")
    tc.width = originalImage.width; tc.height = originalImage.height
    const tctx = tc.getContext("2d")
    tctx.drawImage(originalImage, 0, 0)
    const rd = tctx.getImageData(0,0,tc.width,tc.height)
    const d = rd.data
    const bg = hexToRgb(bgColor)
    for(let i=0; i<d.length; i+=4) {
      if(currentMaskData && currentMaskData[i] < 128) {
        d[i]=bg.r; d[i+1]=bg.g; d[i+2]=bg.b; d[i+3]=255
      }
    }
    tctx.putImageData(rd, 0, 0)
    canvas.width = originalImage.width; canvas.height = originalImage.height
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(tc.canvas, 0, 0)
    if(suitOverlay === "shirt") drawShirt(ctx, canvas.width, canvas.height)
  } else {
    canvas.width = originalImage.width; canvas.height = originalImage.height
    ctx.drawImage(originalImage, 0, 0)
  }
  updateSizeInfo()
}

function updateSizeInfo() {
  const s = usingCustomSize
    ? {w:parseInt($("customW").value)||25, h:parseInt($("customH").value)||35}
    : SIZES[$("sizeSelect").value] || SIZES["1cun"]
  $("sizeInfo").textContent = `输出：${s.w}×${s.h}mm (${Math.round(s.w*11.8)}×${Math.round(s.h*11.8)}px @300dpi)`
}

function drawShirt(ctx, w, h) {
  ctx.save(); ctx.globalAlpha = 0.92
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "#e0e0e0"; ctx.lineWidth = 2
  const cx = w/2, st = h * 0.65, sw = w * 0.5, sh = h * 0.35
  ctx.beginPath()
  ctx.moveTo(cx-sw/2, st+sh); ctx.lineTo(cx-sw/2, st+10)
  ctx.lineTo(cx-15, st+30); ctx.lineTo(cx, st+15)
  ctx.lineTo(cx+15, st+30); ctx.lineTo(cx+sw/2, st+10)
  ctx.lineTo(cx+sw/2, st+sh); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.strokeStyle = "#d0d0d0"; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(cx, st+15); ctx.lineTo(cx, st+sh); ctx.stroke()
  ctx.fillStyle = "#d0d0d0"
  ctx.beginPath(); ctx.arc(cx, st+sh*0.5, 3, 0, Math.PI*2); ctx.fill()
  ctx.restore()
}

// ===== Export =====
$("exportBtn").addEventListener("click", () => {
  if(!originalImage) return toast("请先上传照片")
  if(!processedCanvas) return toast(mode === "ai" ? "请先点击 AI 自动抠图" : "请先在预览图上点击背景区域")

  const s = usingCustomSize
    ? {w:parseInt($("customW").value)||25, h:parseInt($("customH").value)||35}
    : SIZES[$("sizeSelect").value] || SIZES["1cun"]
  const dpi = 300
  const pw = Math.round(s.w * dpi / 25.4)
  const ph = Math.round(s.h * dpi / 25.4)
  const ec = document.createElement("canvas")
  ec.width = pw; ec.height = ph
  const ectx = ec.getContext("2d")
  ectx.fillStyle = bgColor; ectx.fillRect(0,0,pw,ph)

  // Draw person scaled to fit
  const scale = Math.min(pw/originalImage.width*0.7, ph/originalImage.height*0.7, 1)
  const dw = originalImage.width*scale, dh = originalImage.height*scale
  const dx = (pw-dw)/2, dy = (ph-dh)/2

  ectx.drawImage(processedCanvas, dx, dy, dw, dh)

  if(!isUnlocked) {
    ectx.fillStyle = "rgba(0,0,0,0.15)"; ectx.font = `${Math.round(pw*0.028)}px sans-serif`
    ectx.textAlign = "center"; ectx.textBaseline = "bottom"
    ectx.fillText("证件照工厂 · 付费去水印 ¥4.90", pw/2, ph-14)
  }

  const link = document.createElement("a")
  link.download = `证件照_${s.w}x${s.h}mm.png`
  link.href = ec.toDataURL("image/png"); link.click()
  toast(isUnlocked ? "✅ 高清无水印导出" : "导出完成（含底部水印）")
})

// ===== Unlock =====
$("unlockBtn").addEventListener("click", () => $("unlockModal").classList.add("show"))
$("modalCancel").addEventListener("click", () => $("unlockModal").classList.remove("show"))
$("payBtn").addEventListener("click", () => {
  $("unlockModal").classList.remove("show"); isUnlocked = true
  toast("🔓 已解锁！可去水印高清导出")
})
