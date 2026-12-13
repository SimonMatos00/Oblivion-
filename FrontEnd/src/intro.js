const tau = Math.PI * 2
const clamp = x => Math.max(0, Math.min(1, x))
function ease(x) {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

async function mask(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 500
  const ctx = canvas.getContext('2d', {willReadFrequently:true})
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, 500, 500)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    data[i + 3] = data[i] * data[i + 3] / 255
    data[i] = data[i + 1] = data[i + 2] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}

function particles(word) {
  const data = word.getContext('2d').getImageData(70, 227, 42, 42).data
  const dots = []
  for (let i = 0; i < 42 * 42; i++) {
    if (data[4 * i + 3] < 65) continue
    dots.push({ x: i % 42 - 21, y: Math.floor(i / 42) - 21,
      angle: Math.random() * tau, radius: 45 + Math.random() * 160,
      delay: Math.random() * .45 })
  }
  return dots
}

function circle(ctx, radius) {
  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, tau)
  ctx.fill()
}

function lettering(ctx, word, dots, t) {
  const move = ease((t - 1.18) / 1.04)
  const center = ease((t - 7.02) / .52)
  const close = ease((t - 7.46) / .42)
  ctx.save()
  ctx.translate(-160 * move * (1 - center), 0)
  if (close > 0) {
    const outer = 19 - 8 * close
    const inner = 16 * (1 - close)
    ctx.lineWidth = outer - inner
    ctx.strokeStyle = 'white'
    ctx.globalAlpha = ease(close * 5)
    ctx.beginPath()
    ctx.arc(0, 0, (outer + inner) / 2, 0, tau)
    ctx.stroke()
  }
  if (t < 1.5) {
    for (const d of dots) {
      const p = ease((t - d.delay) / .92)
      const a = d.angle + 1.7 * p
      const r = d.radius * (1 - p)
      ctx.globalAlpha = p * (1 - ease((t - 1.16) / .32))
      ctx.fillRect(d.x + r * Math.cos(a), d.y + r * Math.sin(a), 1.3, 1.3)
    }
  }
  const cuts = [68, 119, 164, 207, 238, 293, 325, 381, 433]
  for (let i = 0; i < 8; i++) {
    const p = i ? ease((t - 1.18 - .128 * i) / .52) : ease((t - .94) / .42)
    const erased = i ? ease((t - 6.1 - (7 - i) * .13) / .14) : ease(close * 5)
    ctx.globalAlpha = p * (1 - erased)
    const width = cuts[i + 1] - cuts[i]
    ctx.drawImage(word, cuts[i], 222, width, 52, cuts[i] - 91, -26 + 9 * (1-p), width, 52)
  }
  ctx.restore()
  if (t >= 2.6 && t < 6.1) {
    ctx.save()
    ctx.translate(0, 62)
    ctx.rotate((t - 2.6) / 3.5 * tau)
    ctx.globalAlpha = ease((t - 2.6) / .18) * ease((6.1 - t) / .18)
    const opacity = ctx.globalAlpha
    for (let i = 0; i < 12; i++) {
      const angle = -i * tau / 12
      ctx.globalAlpha = opacity * (1 - i * .075)
      ctx.beginPath()
      ctx.arc(8 * Math.cos(angle), 8 * Math.sin(angle), 1.35 - i * .04, 0, tau)
      ctx.fill()
    }
    ctx.restore()
  }
}

// Fetch the complete clip so offline playback needs no HTTP range requests.
function prepareFlight(video, signal) {
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.onloadedmetadata = () => { video.currentTime = .2 }
  fetch('/flight.mp4', { signal })
    .then(response => {
      if (!response.ok) throw new Error('Vídeo indisponível')
      return response.blob()
    })
    .then(blob => {
      if (!signal.aborted) video.src = URL.createObjectURL(blob)
    })
    .catch(() => { video.onloadedmetadata = null })
}

function flight(ctx, source, time) {
  const reveal = ease(time / .42)
  const scale = .1 + .9 * reveal
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = reveal
  ctx.scale(scale, scale)
  if (source.videoWidth) {
    ctx.drawImage(source, -256, -133, 512, 288)
  } else {
    ctx.drawImage(source, -250, -206)
  }
  ctx.restore()
}

const speed = 1.6
const loadingSeconds = .7

function timeline(seconds) {
  const loadingStart = 2.6 / speed
  if (seconds < loadingStart) return seconds * speed
  const progress = (seconds - loadingStart) / loadingSeconds
  if (progress < 1) return 2.6 + progress * 3.5
  const afterLoading = (seconds - loadingStart - loadingSeconds) * speed
  return 6.1 + afterLoading + .184 * clamp(afterLoading / .736)
}

export async function intro(canvas) {
  const ctx = canvas.getContext('2d')
  const video = document.createElement('video')
  const controller = new AbortController()
  let useVideo = false
  let started = false
  let frame
  function finish() {
    controller.abort()
    video.pause()
    if (video.src) URL.revokeObjectURL(video.src)
    cancelAnimationFrame(frame)
    clearTimeout(timeout)
    window.removeEventListener('keydown', skip)
    canvas.remove()
  }
  function skip(event) {
    if (event.key === 'Escape') finish()
  }
  canvas.addEventListener('click', finish, {once:true})
  const timeout = setTimeout(finish, 7000)
  window.addEventListener('keydown', skip)
  if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
  try {
    prepareFlight(video, controller.signal)
    const [word, eagle] = await Promise.all([mask('/word.png'), mask('/eagle.png')])
    const dots = particles(word)
    let start
    function renderFrame(now) {
      try { draw(now) } catch { finish() }
    }
    function draw(now) {
      start ??= now
      const elapsed = (now - start) / 1000
      const t = timeline(elapsed)
      if (!canvas.isConnected || t >= 12.07) return finish()
      const w = innerWidth, h = innerHeight
      const ratio = Math.min(devicePixelRatio, 1.5, 1920 / Math.max(w,h))
      const scale = Math.min(w / 460, h / 340, 1.55)
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio)
        canvas.height = Math.round(h * ratio)
      }
      ctx.setTransform(ratio * scale, 0, 0, ratio * scale, canvas.width / 2, canvas.height / 2)
      ctx.clearRect(-w / scale, -h / scale, 2*w / scale, 2*h / scale)
      ctx.fillStyle = 'white'
      const flightTime = t - 8
      if (t < 7.88) lettering(ctx, word, dots, t)
      else if (flightTime < .46) circle(ctx, 11 * (1 - ease((flightTime - .05) / .41)))
      if (flightTime >= 0) {
        if (!started) {
          started = true
          useVideo = video.readyState >= 2 && !video.seeking
          video.playbackRate = speed
          if (useVideo) video.play().catch(() => { useVideo = false })
        }
        if (useVideo && video.currentTime >= 3.12 && !video.paused) video.pause()
        flight(ctx, useVideo && !video.error ? video : eagle, flightTime)
      }
      if (flightTime > 3) {
        const p = clamp((flightTime - 3) / .6)
        circle(ctx, p * p * Math.hypot(w, h) * .52 / scale)
        canvas.style.opacity = 1 - ease((flightTime - 3.68) / .39)
      }
      frame = requestAnimationFrame(renderFrame)
    }
    frame = requestAnimationFrame(renderFrame)
  } catch {
    finish()
  }
}

