
import { useEffect, useMemo, useRef, useState } from 'react'
import Hls from 'hls.js'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './App.css'

const IS_LOCAL_HOST = ['localhost', '127.0.0.1'].includes(window.location.hostname)
const API_DEFAULT = IS_LOCAL_HOST
  ? '/damts-api'
  : (import.meta.env.VITE_DAMTS_API_BASE || 'https://dashcam-api.catalystgroups.in')
let API = API_DEFAULT.replace(/\/+$/, '')
const LOGOUT_URL = import.meta.env.VITE_DAMTS_LOGOUT_URL || '/index.php?logout=1'
const CREDENTIALS = import.meta.env.VITE_DAMTS_WITH_CREDENTIALS === 'true'

// In local development, route HLS media segments through Vite so the browser
// never makes cross-origin requests to dashcam-media (which does not send CORS).
const MEDIA_PROXY = '/damts-media'
const MEDIA_HOST_RE = /https?:\/\/dashcam-media\.catalystgroups\.in/gi

class DamtsHlsLoader extends Hls.DefaultConfig.loader {
  load(context, config, callbacks) {
    const originalSuccess = callbacks.onSuccess
    callbacks.onSuccess = (response, stats, contextArg, networkDetails) => {
      const payload = response?.data
      if (typeof payload === 'string' && /\.m3u8(?:$|[?#])/i.test(context.url || '')) {
        response.data = payload.replace(MEDIA_HOST_RE, MEDIA_PROXY)
      }
      originalSuccess(response, stats, contextArg, networkDetails)
    }
    return super.load(context, config, callbacks)
  }
}
const DAY = 86400000

async function api(path) {
  const response = await fetch(API + path, {
    cache: 'no-store',
    credentials: CREDENTIALS ? 'include' : 'omit'
  })
  if (!response.ok) throw new Error(`${response.status} ${path}`)
  return response.json()
}

const today = (tz = 'Asia/Kolkata') => {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())

  const v = Object.fromEntries(p.map(x => [x.type, x.value]))
  return `${v.year}-${v.month}-${v.day}`
}

const shiftDay = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const pointsFrom = r => (r?.rows || []).map(x => ({
  t: x[0],
  lat: x[1],
  lon: x[2],
  spd: x[3],
  hdg: x[4],
  alt: x[5],
  fix: x[6],
  sats: x[7],
  rpm: x[8],
  fuel: x[9],
  temp: x[10]
}))

const sampleAt = (arr, t) => {
  if (!arr?.length || !Number.isFinite(t)) return null
  let lo = 0, hi = arr.length - 1, idx = -1
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid].t <= t) { idx = mid; lo = mid + 1 } else hi = mid - 1 }
  if (idx < 0) return null
  const a = arr[idx], b = arr[idx + 1]
  if (t - a.t > 5000) return null
  if (!b || b.t - a.t > 3000 || a.lat == null || b.lat == null) return a
  const f = (t - a.t) / (b.t - a.t)
  return { ...a, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f,
    spd: a.spd == null || b.spd == null ? a.spd : a.spd + (b.spd - a.spd) * f }
}

const duration = s => {
  const n = Math.max(0, Math.round(s || 0))
  const h = Math.floor(n / 3600)
  const m = Math.floor(n % 3600 / 60)

  return h
    ? `${h}h ${String(m).padStart(2, '0')}m`
    : `${m}m ${String(n % 60).padStart(2, '0')}s`
}

function Dashboard() {
  const [config, setConfig] = useState({
    timezone: 'Asia/Kolkata',
    liveBase: 'https://dashcam-live.catalystgroups.in',
    playbackBase: 'https://dashcam-playback.catalystgroups.in'
  })

  const [devices, setDevices] = useState([])
  const [device, setDevice] = useState('')
  const [day, setDay] = useState(today())
  const [mode, setMode] = useState('live')
  const [points, setPoints] = useState([])
  const [coverage, setCoverage] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const [follow, setFollow] = useState(true)
  const [clock, setClock] = useState('')
  const [zoom, setZoom] = useState('fit')
  const [toast, setToast] = useState('')

  const videoRef = useRef(null)
  const hlsRef = useRef(null)
  const pendingSeekRef = useRef(null)
  const seekWallRef = useRef(null)
  const retryTimerRef = useRef(null)
  const mapEl = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const lineRef = useRef(null)

  const todayValue = today(config.timezone)
  const selected = devices.find(d => d.device_id === device)

  const [videoMessage, setVideoMessage] = useState('Connecting to camera…')
  const [retryCount, setRetryCount] = useState(0)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiOn, setAiOn] = useState(false)
  const [full, setFull] = useState(false)
  const [seekRange, setSeekRange] = useState('fit')
  const [wallTime, setWallTime] = useState(null)
  const [hoverTime, setHoverTime] = useState(null)
  const [aiStatus, setAiStatus] = useState('AI detector is off')
  const [aiWarning, setAiWarning] = useState(false)
  const [aiEngine, setAiEngine] = useState('browser')
  const [recording, setRecording] = useState(false)
  const timelineRef = useRef(null)
  const chartRef = useRef(null)
  const aiCanvasRef = useRef(null)
  const videoWrapRef = useRef(null)
  const aiModelRef = useRef(null)
  const aiBusyRef = useRef(false)
  const aiLastRef = useRef(0)
  const pointsRef = useRef(points)
  const coverageRef = useRef(coverage)
  const zoomRef = useRef(zoom)
  const wallTimeRef = useRef(wallTime)
  const latest = points.length ? points[points.length - 1] : null
  const activePoint = wallTime != null ? sampleAt(points, wallTime) : (mode === 'live' ? latest : null)
  pointsRef.current = points
  coverageRef.current = coverage
  zoomRef.current = zoom
  wallTimeRef.current = wallTime

  const ticks = [
    '00:00', '03:00', '06:00', '09:00',
    '12:00', '15:00', '18:00', '21:00', '24:00'
  ]

  useEffect(() => {
    let alive = true

    ;(async () => {
      try {
        const c = await api('/api/v1/config')
        if (!alive) return

        if (c.api_base && !IS_LOCAL_HOST) API = String(c.api_base).replace(/\/+$/, '')

        setConfig({
          timezone: c.timezone || 'Asia/Kolkata',
          liveBase: IS_LOCAL_HOST ? '/damts-live' : (c.live_base || 'https://dashcam-live.catalystgroups.in'),
          playbackBase: IS_LOCAL_HOST ? '/damts-playback' : (c.playback_base || 'https://dashcam-playback.catalystgroups.in')
        })

        const ds = await api('/api/v1/devices')
        if (!alive) return

        setDevices(ds)

        const q = new URLSearchParams(location.search).get('device')
        setDevice(
          ds.some(d => d.device_id === q)
            ? q
            : (ds[0]?.device_id || '')
        )

        setError('')
      } catch (e) {
        if (alive) setError(`Cannot reach DAMTS server: ${e.message}`)
      }
    })()

    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const f = () => setClock(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: config.timezone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(new Date())
    )

    f()
    const id = setInterval(f, 1000)
    return () => clearInterval(id)
  }, [config.timezone])

  // Keep telemetry locked to the actual HLS frame wall-clock, not the newest sample.
  useEffect(() => {
    let raf = 0
    let lastPaint = 0
    const tick = now => {
      if (now - lastPaint >= 180) {
        lastPaint = now
        const v = videoRef.current
        const h = hlsRef.current
        let t = null
        if (v && h && v.readyState >= 2 && h.playingDate) t = h.playingDate.getTime()
        if (mode === 'live' && !t && pointsRef.current.length) t = pointsRef.current.at(-1).t
        setWallTime(t)
        setRecording(Boolean(t && (coverageRef.current?.ranges || []).some(([a,b]) => t >= a && t <= b)))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [mode, device, day])

  useEffect(() => {
    if (!device || !day) return

    let alive = true
    setLoading(true)

    Promise.all([
      api(`/api/v1/devices/${encodeURIComponent(device)}/coverage?date=${day}`)
        .catch(() => null),

      api(`/api/v1/devices/${encodeURIComponent(device)}/telemetry?date=${day}`)
        .catch(() => ({ rows: [] }))
    ]).then(([c, t]) => {
      if (alive) {
        setCoverage(c)
        setPoints(pointsFrom(t))
        setLoading(false)
      }
    })

    return () => {
      alive = false
    }
  }, [device, day])

  useEffect(() => {
    if (mode !== 'live' || day !== todayValue || !device) return

    const poll = async () => {
      try {
        const last = points.length
          ? points[points.length - 1].t
          : Date.now() - 600000

        const r = await api(
          `/api/v1/devices/${encodeURIComponent(device)}/telemetry?from_ms=${last + 1}`
        )

        const next = pointsFrom(r)
        if (next.length) {
          setPoints(old => [...old, ...next])
        }
      } catch {}
    }

    const id = setInterval(poll, 2000)
    return () => clearInterval(id)
  }, [device, day, mode, todayValue, points])

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const ds = await api('/api/v1/devices')
        setDevices(ds)

        if (mode === 'live' && day === todayValue && device) {
          const c = await api(
            `/api/v1/devices/${encodeURIComponent(device)}/coverage?date=${day}`
          )
          setCoverage(c)
        }
      } catch {}
    }, 15000)

    return () => clearInterval(id)
  }, [device, day, mode, todayValue])

  useEffect(() => {
    if (!device) return

    const p = new URLSearchParams(location.search)
    p.set('device', device)
    p.set('date', day)
    p.set('mode', mode)

    history.replaceState(
      null,
      '',
      `${location.pathname}?${p}`
    )
  }, [device, day, mode])

  useEffect(() => {
    const el = mapEl.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      zoomControl: true
    }).setView([28.6139, 77.209], 11)

    L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }
    ).addTo(map)

    lineRef.current = L.polyline([], {
      color: '#2563eb',
      weight: 5,
      opacity: 0.9
    }).addTo(map)

    markerRef.current = L.marker(
      [28.6139, 77.209],
      {
        icon: L.divIcon({
          className: '',
          html: '<div class="car-marker">▲</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        }),
        opacity: 0
      }
    ).addTo(map)

    mapRef.current = map

    const resize = () => {
      requestAnimationFrame(() => map.invalidateSize())
    }

    const observer = new ResizeObserver(resize)
    observer.observe(el)
    window.addEventListener('resize', resize)
    resize()

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const valid = points.filter(
      p => p.lat != null && p.lon != null
    )

    const segments = []
    let seg = []
    let prev = null

    valid.forEach(p => {
      if (prev != null && p.t - prev > 30000) {
        if (seg.length) segments.push(seg)
        seg = []
      }

      seg.push([p.lat, p.lon])
      prev = p.t
    })

    if (seg.length) segments.push(seg)

    lineRef.current?.setLatLngs(segments)

    const p = activePoint?.lat != null ? activePoint : (mode === 'live' ? valid.at(-1) : null)

    if (p) {
      markerRef.current?.setLatLng([p.lat, p.lon]).setOpacity(1)

      if (follow) {
        map.panTo([p.lat, p.lon], { animate: false })
      }
    } else {
      markerRef.current?.setOpacity(0)
    }
  }, [points, follow, activePoint, mode])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !device) return

    clearTimeout(retryTimerRef.current)
    hlsRef.current?.destroy()
    hlsRef.current = null

    const base = (mode === 'live'
      ? config.liveBase
      : config.playbackBase).replace(/\/+$/, '')

    const url = `${base}/hls/${encodeURIComponent(device)}/${
      mode === 'live' ? 'live.m3u8' : `${day}/playlist.m3u8`
    }`

    setVideoMessage(
      mode === 'live'
        ? 'Connecting to live camera…'
        : 'Loading recording…'
    )

    if (Hls.isSupported()) {
      const h = new Hls({
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 5,
        maxLiveSyncPlaybackRate: 1.15,
        manifestLoadingMaxRetry: 2,
        levelLoadingMaxRetry: 3,
        fragLoadingMaxRetry: 4,
        backBufferLength: 30,
        loader: IS_LOCAL_HOST ? DamtsHlsLoader : Hls.DefaultConfig.loader,
        xhrSetup: x => {
          x.withCredentials = CREDENTIALS
        }
      })

      hlsRef.current = h
      h.loadSource(url)
      h.attachMedia(v)

      h.on(Hls.Events.MANIFEST_PARSED, () => {
        setVideoMessage('')
        v.play().catch(() => {})
        if (pendingSeekRef.current != null) {
          const target = pendingSeekRef.current
          pendingSeekRef.current = null
          window.setTimeout(() => seekWallRef.current?.(target), 150)
        }
      })

      h.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return

        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) {
          h.recoverMediaError()
          return
        }

        h.destroy()
        hlsRef.current = null
        const status = d.response?.code
        if (!(mode === 'playback' && status === 404)) {
          retryTimerRef.current = window.setTimeout(() => setRetryCount(n => n + 1), mode === 'live' ? 10000 : 8000)
        }

        setVideoMessage(
          mode === 'live' && status === 404
            ? 'Vehicle offline — no live video. Retrying automatically…'
            : mode === 'playback' && status === 404
            ? 'No recording for this day. Pick another date or switch to Live.'
            : `Video could not load (${d.details || 'stream error'}${status ? ` · HTTP ${status}` : ''}). Retrying…`
        )
      })
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = url

      v.onloadedmetadata = () => {
        setVideoMessage('')
        v.play().catch(() => {})
      }

      v.onerror = () => setVideoMessage('Video stream unavailable.')
    } else {
      setVideoMessage('This browser does not support HLS playback.')
    }

    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
      clearTimeout(retryTimerRef.current)
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
  }, [device, mode, day, config, retryCount])

  useEffect(() => {
    const f = () => setFull(Boolean(document.fullscreenElement))

    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])

  const fullScreen = () => {
    const w = videoRef.current?.parentElement
    if (!w) return

    document.fullscreenElement
      ? document.exitFullscreen()
      : w.requestFullscreen?.()
  }

  const pip = async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture()
      } else if (document.pictureInPictureEnabled) {
        await videoRef.current.requestPictureInPicture()
      } else {
        setToast('Picture-in-Picture is not supported')
      }
    } catch {
      setToast('Picture-in-Picture could not be started')
    }
  }

  useEffect(() => {
    if (!toast) return

    const id = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(id)
  }, [toast])

  const trip = useMemo(() => {
    let dist = 0
    let max = 0
    let moving = 0
    let prev = null

    for (const p of points) {
      if (p.spd != null) {
        max = Math.max(max, p.spd)
        if (p.spd > 3) moving++
      }

      if (p.lat == null) {
        prev = null
        continue
      }

      if (prev && p.t - prev.t <= 10000) {
        const r = Math.PI / 180
        const dlat = (p.lat - prev.lat) * r
        const dlon = (p.lon - prev.lon) * r

        const a =
          Math.sin(dlat / 2) ** 2 +
          Math.cos(prev.lat * r) *
          Math.cos(p.lat * r) *
          Math.sin(dlon / 2) ** 2

        const km = 6371 * 2 * Math.asin(Math.sqrt(a))
        if (km < 0.5) dist += km
      }

      prev = p
    }

    return { dist, max, moving }
  }, [points])

  const changeDay = d => {
    if (!d || d > todayValue) return

    setDay(d)
    if (d !== todayValue) setMode('playback')
  }

  const changeMode = m => {
    if (m === 'live' && day !== todayValue) {
      setDay(todayValue)
    }

    setMode(m)
  }

  const prevPoint = activePoint
  const dayStart = coverage?.day_start_ms ?? Date.parse(`${day}T00:00:00+05:30`)
  const view = useMemo(() => {
    const anchor = wallTime || (mode === 'live' ? Date.now() : dayStart + DAY / 2)
    if (zoom === '24h') return [dayStart, dayStart + DAY]
    if (zoom === '1h' || zoom === '6h') {
      const width = (zoom === '1h' ? 1 : 6) * 3600000
      const start = mode === 'live' ? Date.now() - width * .9 : anchor - width / 2
      return [start, start + width]
    }
    const starts = (coverage?.ranges || []).flatMap(x => x)
    if (points.length) starts.push(points[0].t, points.at(-1).t)
    if (mode === 'live') starts.push(Date.now())
    if (!starts.length) return [dayStart, dayStart + DAY]
    const a = Math.min(...starts), b = Math.max(...starts), margin = Math.max((b-a)*.04, 60000)
    return [a-margin, b+margin]
  }, [coverage, points, zoom, mode, dayStart, wallTime])

  const seekWall = t => {
    if (mode === 'live') { pendingSeekRef.current = t; setMode('playback'); return }
    const h = hlsRef.current, v = videoRef.current
    const level = h?.levels?.[Math.max(0, h.currentLevel)]
    const frags = level?.details?.fragments || []
    if (!frags.length) { setToast('Recording timeline is loading. Try again in a moment.'); return }
    let f = frags.find(fr => fr.programDateTime && fr.programDateTime <= t && t < fr.programDateTime + fr.duration * 1000)
    if (!f) { f = frags.find(fr => fr.programDateTime > t) || frags.at(-1); if (f?.programDateTime) setToast(`No video at selected time; moved to ${new Date(f.programDateTime).toLocaleTimeString('en-GB',{timeZone:config.timezone})}`) }
    if (f?.programDateTime) { v.currentTime = f.start + Math.max(0, (t-f.programDateTime)/1000) + .01; v.play().catch(()=>{}) }
  }

  seekWallRef.current = seekWall

  useEffect(() => {
    const canvas = chartRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, rect.width*dpr); canvas.height = Math.max(1, rect.height*dpr)
    const ctx = canvas.getContext('2d'); ctx.scale(dpr,dpr)
    const w=rect.width,h=rect.height,[a,b]=view, frac=t=>(t-a)/(b-a)
    ctx.clearRect(0,0,w,h); ctx.strokeStyle='#1f2b45'; ctx.lineWidth=1
    ;[.33,.66].forEach(y=>{ctx.beginPath();ctx.moveTo(0,h*y);ctx.lineTo(w,h*y);ctx.stroke()})
    const pts=points.filter(p=>p.spd!=null&&p.t>=a-5000&&p.t<=b+5000)
    if(!pts.length){ctx.fillStyle='#8a9ab6';ctx.font='11px system-ui';ctx.fillText('No speed data in this range',10,h/2);return}
    const max=Math.max(60,...pts.map(p=>p.spd))*1.1, X=t=>frac(t)*w, Y=v=>h-3-v/max*(h-7)
    const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'rgba(96,165,250,.35)');grad.addColorStop(1,'rgba(96,165,250,0)')
    let run=[];const flush=()=>{if(run.length<2){run=[];return}ctx.beginPath();ctx.moveTo(X(run[0].t),h);run.forEach(p=>ctx.lineTo(X(p.t),Y(p.spd)));ctx.lineTo(X(run.at(-1).t),h);ctx.closePath();ctx.fillStyle=grad;ctx.fill();ctx.beginPath();run.forEach((p,i)=>i?ctx.lineTo(X(p.t),Y(p.spd)):ctx.moveTo(X(p.t),Y(p.spd)));ctx.strokeStyle='#60a5fa';ctx.lineWidth=1.6;ctx.stroke();run=[]}
    pts.forEach(p=>{if(run.length&&p.t-run.at(-1).t>10000)flush();run.push(p)});flush()
    if(wallTime!=null&&wallTime>=a&&wallTime<=b){ctx.strokeStyle='#f59e0b';ctx.beginPath();ctx.moveTo(X(wallTime),0);ctx.lineTo(X(wallTime),h);ctx.stroke()}
  },[points,view,wallTime])

  // Browser AI object detection: same COCO-SSD model family as the original PHP dashboard.
  useEffect(() => {
    if (!aiOn || aiEngine !== 'browser') { setAiWarning(false); const c=aiCanvasRef.current; if(c){const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height)} setAiStatus('AI detector is off'); return }
    let stopped=false, timer=0
    const load = async () => {
      try {
        if (!window.tf) await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';s.onload=resolve;s.onerror=reject;document.head.appendChild(s)})
        if (!window.cocoSsd) await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js';s.onload=resolve;s.onerror=reject;document.head.appendChild(s)})
        aiModelRef.current = await window.cocoSsd.load({base:'lite_mobilenet_v2'})
        if (!stopped) {setAiStatus('AI detection running'); detect()}
      } catch { if(!stopped)setAiStatus('AI model could not load — check internet connection') }
    }
    const detect = async () => {
      const v=videoRef.current, c=aiCanvasRef.current, model=aiModelRef.current
      if(stopped)return
      if(v&&c&&model&&!v.paused&&v.readyState>=2&&!aiBusyRef.current){
        aiBusyRef.current=true
        try {
          const preds=await model.detect(v,20,.45)
          if(!stopped){const r=v.getBoundingClientRect(),d=window.devicePixelRatio||1;c.width=Math.max(1,r.width*d);c.height=Math.max(1,r.height*d);const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,r.width,r.height);x.lineWidth=2;x.font='12px system-ui';let closeAhead=false;preds.forEach(p=>{const [rawX,rawY,rawW,rawH]=p.bbox;const scale=Math.min(r.width/(v.videoWidth||16),r.height/(v.videoHeight||9)),bx=(r.width-(v.videoWidth||16)*scale)/2+rawX*scale,by=(r.height-(v.videoHeight||9)*scale)/2+rawY*scale,bw=rawW*scale,bh=rawH*scale;const normalizedY=rawY/(v.videoHeight||1),normalizedH=rawH/(v.videoHeight||1),normalizedX=rawX/(v.videoWidth||1),normalizedW=rawW/(v.videoWidth||1);if(!['traffic light','stop sign'].includes(p.class)&&normalizedX<.70&&normalizedX+normalizedW>.30&&normalizedH>.35&&normalizedY+normalizedH>.6)closeAhead=true;const group=['car','truck','bus','motorcycle','bicycle','train'].includes(p.class)?'#38bdf8':['person'].includes(p.class)?'#fbbf24':['traffic light','stop sign'].includes(p.class)?'#4ade80':'#fb923c';x.strokeStyle=group;x.strokeRect(bx,by,bw,bh);x.fillStyle=group;const label=`${p.class} ${Math.round(p.score*100)}%`;x.fillRect(bx,Math.max(0,by-20),x.measureText(label).width+10,20);x.fillStyle='#06101d';x.fillText(label,bx+5,Math.max(14,by-6))});setAiWarning(closeAhead)}
        } catch {} finally {aiBusyRef.current=false}
      }
      timer=window.setTimeout(detect,350)
    }
    load()
    return ()=>{stopped=true;clearTimeout(timer)}
  },[aiOn,aiEngine])

  // Optional GPU-worker AI engine, synchronized against the same HLS wall-clock as telemetry.
  useEffect(() => {
    if (!aiOn || aiEngine !== 'gpu') return
    let stopped=false, timer=0, frames=[], from=0, to=0, lastFetch=0
    const tick = async () => {
      const t=wallTimeRef.current, v=videoRef.current, c=aiCanvasRef.current
      if (t && device && (!frames.length || t < from || t > to-20000 || (mode==='live' && Date.now()-lastFetch>1500))) {
        try {
          lastFetch=Date.now(); from=t-5000; to=t+(mode==='live'?30000:120000)
          const r=await api(`/api/v1/devices/${encodeURIComponent(device)}/ai?from_ms=${from}&to_ms=${to}`)
          frames=r.frames||[]
        } catch {}
      }
      if (t && v && c) {
        let lo=0,hi=frames.length-1,best=-1
        while(lo<=hi){const m=(lo+hi)>>1;if(frames[m][0]<=t){best=m;lo=m+1}else hi=m-1}
        const x=c.getContext('2d'),r=v.getBoundingClientRect(),d=window.devicePixelRatio||1
        c.width=Math.max(1,r.width*d);c.height=Math.max(1,r.height*d);x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,r.width,r.height)
        if(best>=0&&t-frames[best][0]<=400){
          const vw=v.videoWidth||16,vh=v.videoHeight||9,scale=Math.min(r.width/vw,r.height/vh),ox=(r.width-vw*scale)/2,oy=(r.height-vh*scale)/2
          x.lineWidth=2;x.font='12px system-ui';let closeAhead=false
          ;(frames[best][1]||[]).forEach(o=>{const [name,score,nx,ny,nw,nh]=o;const bx=ox+nx*vw*scale,by=oy+ny*vh*scale,bw=nw*vw*scale,bh=nh*vh*scale;if(!['traffic light','stop sign'].includes(name)&&nx<.70&&nx+nw>.30&&nh>.35&&ny+nh>.6)closeAhead=true;x.strokeStyle='#38bdf8';x.strokeRect(bx,by,bw,bh);const label=`${name} ${Math.round(score*100)}%`;x.fillStyle='#38bdf8';x.fillRect(bx,Math.max(0,by-19),x.measureText(label).width+10,19);x.fillStyle='#07111f';x.fillText(label,bx+5,Math.max(13,by-5))});setAiWarning(closeAhead)
          setAiStatus(`AI GPU · ${frames[best][1]?.length||0} detections`)
        } else {setAiWarning(false);setAiStatus(frames.length?'AI GPU · no analysis for this moment':'AI GPU · waiting for worker')}
      } else {setAiWarning(false);setAiStatus('AI GPU · waiting for video')}
      if(!stopped)timer=window.setTimeout(tick,250)
    }
    tick()
    return ()=>{stopped=true;clearTimeout(timer)}
  },[aiOn,aiEngine,device,mode])

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img className="brand-icon" src="/fintronics-icon.png" alt="FintronicsAI" />
          <div>
            <b>FintronicsAI</b>
            <small>PVT LTD</small>
          </div>
          <i />
          <div>
            <b>DAMTS</b>
            <small>Fleet Dashcam &amp; Telematics</small>
          </div>
        </div>

        <div className="controls">
          <label className="field">
            <span>Vehicle</span>
            <select
              value={device}
              onChange={e => setDevice(e.target.value)}
            >
              {devices.length
                ? devices.map(d => (
                    <option key={d.device_id} value={d.device_id}>
                      {d.name} {d.online ? '● online' : '○ offline'}
                    </option>
                  ))
                : <option value="">Loading devices…</option>
              }
            </select>
          </label>

          <div className="field date">
            <button onClick={() => changeDay(shiftDay(day, -1))}>‹</button>
            <input
              type="date"
              value={day}
              max={todayValue}
              onChange={e => changeDay(e.target.value)}
            />
            <button
              disabled={day >= todayValue}
              onClick={() => changeDay(shiftDay(day, 1))}
            >
              ›
            </button>
          </div>

          <div className="seg">
            <button
              className={mode === 'live' ? 'on live' : ''}
              onClick={() => changeMode('live')}
            >
              ● Live
            </button>
            <button
              className={mode === 'playback' ? 'on' : ''}
              onClick={() => changeMode('playback')}
            >
              Playback
            </button>
          </div>
        </div>

        <div className="right">
          <span className={`pill ${mode === 'playback' ? 'online' : wallTime ? ((Date.now()-wallTime)<30000 ? 'online' : 'offline') : (selected?.online ? 'online' : 'offline')}`}>
            <i />
            {mode === 'live' && wallTime ? `LIVE · ${Math.max(0,Math.round((Date.now()-wallTime)/1000))}s behind` : mode === 'playback' ? 'Playback' : (selected?.online ? 'Online · waiting for video' : 'Offline')}
          </span>
          <span className="clock">{clock}</span>
          <a className="logout" href={LOGOUT_URL} onClick={async e => { e.preventDefault(); try { await fetch(LOGOUT_URL, { credentials: 'same-origin', cache: 'no-store' }) } finally { window.location.assign('/') } }}>Logout</a>
        </div>
      </header>

      {error && <div className="alert">{error}</div>}

      <main className="layout">
        <section className="card camera">
          <div className="hd">
            <h3>Camera</h3>
            <div className="actions">
              <span>
                <span className={`record-dot ${recording ? 'active' : ''}`} /> {recording ? 'RECORDING' : `${coverage?.clips ?? 0} clips · ${duration(coverage?.seconds)} recorded`}
              </span>

              <button
                onClick={() => setAiOpen(x => !x)}
                className={aiOn ? 'selected' : ''}
              >
                ✦ AI
              </button>

              <button onClick={pip}>▣</button>
              <button onClick={fullScreen}>{full ? '↙' : '⛶'}</button>

              {aiOpen && (
                <div className="ai-menu">
                  <button onClick={() => {setAiOn(false);setAiEngine('browser');setAiOpen(false)}}>Off</button>
                  <button onClick={() => {setAiOn(true);setAiEngine('gpu');setAiOpen(false)}}>GPU server · YOLO worker</button>
                  <button onClick={() => {setAiOn(true);setAiEngine('browser');setAiOpen(false)}}>This browser · COCO-SSD</button>
                  <small>{aiStatus}</small>
                </div>
              )}
            </div>
          </div>

          <div className="video" ref={videoWrapRef}>
            <video
              ref={videoRef}
              controls
              playsInline
              muted={mode === 'live'}
              onDoubleClick={fullScreen}
            />
            <canvas className="ai-canvas" ref={aiCanvasRef} />
            <span className="video-frame-time">{wallTime ? new Date(wallTime).toLocaleString('en-GB',{timeZone:config.timezone}) : ''}</span>
            <span className="video-speed">{prevPoint?.spd != null ? Math.round(prevPoint.spd) : '–'} <small>km/h</small></span>
            <span className={`badge ${mode}`}>
              {mode === 'live' ? '● LIVE' : 'PLAYBACK'}
            </span>
            {aiOn && <span className="ai-chip">{aiStatus}</span>}
            {aiWarning && <span className="ai-warning">⚠ Object close ahead</span>}
            {videoMessage && (
              <div className="video-state">
                <b>{videoMessage}</b>
              </div>
            )}
          </div>
          
        </section>

        <section className="card map-card">
          <div className="hd">
            <h3>Location</h3>
            <button
              className={follow ? 'selected' : ''}
              onClick={() => setFollow(x => !x)}
            >
              Follow vehicle
            </button>
          </div>
          <div className="map" ref={mapEl} />
        </section>

        <section className="card timeline-card">
          <div className="timeline-info">
            <span>
              {coverage?.ranges?.length
                ? `${coverage.ranges.length} recording block${coverage.ranges.length===1?'':'s'} · ${new Date(coverage.ranges[0][0]).toLocaleTimeString('en-GB',{timeZone:config.timezone})} – ${new Date(coverage.ranges.at(-1)[1]).toLocaleTimeString('en-GB',{timeZone:config.timezone})}`
                : 'No video recorded on this day'}
            </span>

            <div className="zoom">
              {['fit', '1h', '6h', '24h'].map(z => (
                <button
                  key={z}
                  className={zoom === z ? 'on' : ''}
                  onClick={() => {
                    setZoom(z)
                    setSeekRange(z)
                  }}
                >
                  {z}
                </button>
              ))}
            </div>
          </div>

          <div className="timeline-track" ref={timelineRef}
            onPointerMove={e => {const r=e.currentTarget.getBoundingClientRect();setHoverTime(view[0]+(e.clientX-r.left)/r.width*(view[1]-view[0]))}}
            onPointerLeave={() => setHoverTime(null)}
            onClick={e => {const r=e.currentTarget.getBoundingClientRect();seekWall(view[0]+(e.clientX-r.left)/r.width*(view[1]-view[0]))}}>
            <div className="lane">
              {(coverage?.ranges || []).map((r, i) => {
                const left=Math.max(0,(r[0]-view[0])/(view[1]-view[0]));const right=Math.min(1,(r[1]-view[0])/(view[1]-view[0]));
                return right>left?<i key={i} style={{left:`${left*100}%`,width:`${(right-left)*100}%`}} />:null
              })}
            </div>
            <canvas ref={chartRef} className="speed-chart" />
            {wallTime!=null&&wallTime>=view[0]&&wallTime<=view[1]&&<i className="timeline-playhead" style={{left:`${(wallTime-view[0])/(view[1]-view[0])*100}%`}} />}
            {hoverTime!=null&&<span className="timeline-hover" style={{left:`${(hoverTime-view[0])/(view[1]-view[0])*100}%`}}>{new Date(hoverTime).toLocaleTimeString('en-GB',{timeZone:config.timezone})} · {sampleAt(points,hoverTime)?.spd!=null?`${Math.round(sampleAt(points,hoverTime).spd)} km/h`:'No telemetry'}</span>}
          </div>
          <div className="ticks"><span>{new Date(view[0]).toLocaleTimeString('en-GB',{timeZone:config.timezone})}</span><span>{new Date((view[0]+view[1])/2).toLocaleTimeString('en-GB',{timeZone:config.timezone})}</span><span>{new Date(view[1]).toLocaleTimeString('en-GB',{timeZone:config.timezone})}</span></div>
        </section>

        <section className="card trip-card">
          <div className="hd">
            <h3>Trip Summary</h3>
            <span>
              {new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
              })}
            </span>
          </div>

          <div className="summary">
            {[
              ['Distance', points.length ? trip.dist.toFixed(1) : '–', 'km'],
              ['Driving Time', points.length ? duration(trip.moving) : '–', ''],
              ['Max Speed', points.length ? Math.round(trip.max) : '–', 'km/h'],
              ['Video Recorded', duration(coverage?.seconds), '']
            ].map(x => (
              <div key={x[0]}>
                <b>{x[0]}</b>
                <strong>{x[1]}<small> {x[2]}</small></strong>
              </div>
            ))}
          </div>
        </section>

        <section className="card cluster full">
          <div className="hd">
            <h3>Instrument Cluster</h3>
            <span>{mode} · synced to telemetry</span>
          </div>

          <div className="gauges">
            <Gauge label="Speed" value={prevPoint?.spd} max={160} unit="KM/H" />
            <Gauge label="Engine" value={prevPoint?.rpm} max={8000} unit="RPM" />
            <Gauge label="Fuel" value={prevPoint?.fuel} max={100} unit="% FUEL" />
            <Compass value={prevPoint?.hdg} />
          </div>
        </section>

        <div className="data-grid">
          <section className="card full data-card">
            <div className="hd"><h3>GPS</h3></div>

            <div className="data">
              {[
                ['Fix', !prevPoint ? '–' : (prevPoint.lat != null ? '3D fix' : 'No fix')],
                ['Position', prevPoint?.lat != null
                  ? `${Number(prevPoint.lat).toFixed(5)}°, ${Number(prevPoint.lon).toFixed(5)}°`
                  : '–'],
                ['Altitude', prevPoint?.alt != null ? `${prevPoint.alt} m` : '–'],
                ['Satellites', prevPoint?.sats ?? '–'],
                ['Data Time', wallTime ? new Date(wallTime).toLocaleTimeString('en-GB') : '–'],
                ['Data Age', prevPoint ? (mode === 'live' ? `${Math.max(0,Math.round((Date.now()-prevPoint.t)/1000))} s ago` : new Date(prevPoint.t).toLocaleDateString('en-GB')) : 'No data at this time']
              ].map(x => (
                <div key={x[0]}>
                  <b>{x[0]}</b>
                  <strong>{x[1]}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="card full data-card">
            <div className="hd">
              <h3>Vehicle (OBD)</h3>
              <span>
                {prevPoint?.rpm != null || prevPoint?.fuel != null || prevPoint?.temp != null
                  ? 'connected'
                  : 'No OBD data from this vehicle'}
              </span>
            </div>

            <div className="data">
              {[
                ['Engine RPM', prevPoint?.rpm != null ? Math.round(prevPoint.rpm) : '–'],
                ['Fuel Level', prevPoint?.fuel != null ? `${Math.round(prevPoint.fuel)}%` : '–'],
                ['Coolant', prevPoint?.temp != null ? `${Math.round(prevPoint.temp)}°C` : '–'],
                ['Avg Moving', trip.moving > 60 ? `${Math.round(trip.dist/(trip.moving/3600))} km/h` : '– km/h']
              ].map(x => (
                <div key={x[0]}>
                  <b>{x[0]}</b>
                  <strong>{x[1]}</strong>
                </div>
              ))}
            </div>
          </section>
        </div>

      </main>

      {loading && <div className="loading">Loading device data…</div>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}


function Gauge({ label, value, max, unit }) {
  const valid = value != null && Number.isFinite(Number(value))
  const n = valid ? Math.max(0, Math.min(max, Number(value))) : 0
  const angle = -135 + (n / max) * 270

  const point = (cx, cy, r, a) => ({
    x: cx + Math.cos(a * Math.PI / 180) * r,
    y: cy + Math.sin(a * Math.PI / 180) * r
  })

  const arcPath = (cx, cy, r, a1, a2) => {
    const p1 = point(cx, cy, r, a1)
    const p2 = point(cx, cy, r, a2)
    const largeArc = Math.abs(a2 - a1) > 180 ? 1 : 0

    return `M ${p1.x} ${p1.y} A ${r} ${r} 0 ${largeArc} 1 ${p2.x} ${p2.y}`
  }

  const ticks = Array.from({ length: 17 }, (_, i) => i)

  const labels =
    unit === 'RPM'
      ? ['0', '1', '2', '3', '4', '5', '6', '7', '8']
      : unit === '% FUEL'
      ? ['E', '¼', '½', '¾', 'F']
      : ['0', '20', '40', '60', '80', '100', '120', '140', '160']

  return (
    <div className="gauge dashboard-gauge">
      <svg viewBox="0 0 220 220">
        {/* Main dial */}
        <path
          d={arcPath(110, 110, 83, 135, 405)}
          className="dial-track"
        />

        {/* Red accent arc */}
        <path
          d={arcPath(110, 110, 98, 300, 405)}
          className="dial-red-arc"
        />

        {/* Dial ticks */}
        {ticks.map(i => {
          const a = 135 + i * 270 / 16
          const p1 = point(110, 110, 73, a)
          const p2 = point(110, 110, i % 2 === 0 ? 84 : 80, a)

          return (
            <line
              key={i}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              className="dial-tick"
            />
          )
        })}

        {/* Dial numbers */}
        {labels.map((labelText, i) => {
          const a = 135 + i * 270 / (labels.length - 1)
          const p = point(110, 110, 58, a)

          return (
            <text
              key={`${labelText}-${i}`}
              x={p.x}
              y={p.y + 4}
              className="dial-number"
              textAnchor="middle"
            >
              {labelText}
            </text>
          )
        })}

        {/* Needle */}
        <g transform={`rotate(${angle} 110 110)`}>
          <path d="M110 110 L110 39" className="needle" />
        </g>

        <circle cx="110" cy="110" r="8" className="hub" />

        {/* Digital indicator */}
        <rect
          x="99"
          y="151"
          width="22"
          height="4"
          rx="1"
          className="digital-mark"
        />

        {/* Unit */}
        <text
          x="110"
          y="180"
          textAnchor="middle"
          className="unit"
        >
          {unit}
        </text>
      </svg>

      <b>{label}</b>

      <small>
        {valid
          ? 'Live data'
          : label === 'Speed'
          ? 'GPS speed'
          : 'No OBD data'}
      </small>
    </div>
  )
}




function Compass({ value }) {
  return (
    <div className="gauge dashboard-gauge">
      <div className="compass">
        <b>N</b>
        <span className="compass-east">E</span>
        <span className="compass-south">S</span>
        <span className="compass-west">W</span>
        <i
          style={{
            transform: `translate(-50%,-50%) rotate(${value || 0}deg)`
          }}
        />
      </div>
      <b>Heading</b>
      <small>{value != null ? `${Math.round(value)}°` : 'no data'}</small>
    </div>
  )
}


function AuthGate() {
  const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const authRequired = import.meta.env.PROD && !localHost
  const [status, setStatus] = useState(authRequired ? 'checking' : 'authenticated')
  const [step, setStep] = useState('phone')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState('')

  useEffect(() => {
    if (!authRequired) return
    let active = true
    fetch('/dashcam.php', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => {
        if (!active) return
        const finalPath = new URL(response.url).pathname.toLowerCase()
        setStatus(finalPath.endsWith('/dashcam.php') && response.ok ? 'authenticated' : 'login')
      })
      .catch(() => { if (active) setStatus('login') })
    return () => { active = false }
  }, [authRequired])

  const parseLoginResponse = html => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const err = doc.querySelector('#err')?.textContent?.trim() || ''
    const ok = doc.querySelector('#ok')?.textContent?.trim() || ''
    const otpStep = doc.querySelector('#step2')?.classList.contains('on')
    const phoneText = doc.querySelector('#sentTo')?.textContent?.trim() || ''
    return { err, ok, otpStep, phoneText }
  }

  const postLogin = async (action, fields = {}) => {
    setBusy(true); setError(''); setNotice('')
    try {
      const data = new FormData()
      data.set('action', action)
      Object.entries(fields).forEach(([key, value]) => data.set(key, value))
      const response = await fetch('/index.php', {
        method: 'POST', body: data, credentials: 'same-origin', cache: 'no-store'
      })
      const finalPath = new URL(response.url).pathname.toLowerCase()
      if (response.ok && finalPath.endsWith('/dashcam.php')) {
        setStatus('authenticated')
        return
      }
      const result = parseLoginResponse(await response.text())
      if (result.err) setError(result.err)
      if (result.ok) setNotice(result.ok)
      if (result.otpStep) {
        setStep('otp')
        setSentTo(result.phoneText || `+91 ${phone}`)
      } else if (action === 'reset') {
        setStep('phone'); setOtp('')
      }
      if (action !== 'reset' && !result.err && !result.ok && !result.otpStep) {
        setError('Login response was not recognised. Please open the original PHP login page to verify the server response.')
      }
    } catch (e) {
      setError(`Could not contact the existing login service: ${e.message}`)
    } finally { setBusy(false) }
  }

  if (status === 'checking') return <div className="auth-loading">Checking secure DAMTS session…</div>
  if (status === 'authenticated') return <Dashboard />

  return (
    <main className="auth-screen">
      <section className="auth-story">
        <div className="auth-brand"><img src="/fintronics-icon.png" alt="FintronicsAI" /><span><b>FintronicsAI</b><small>DAMTS · Fleet intelligence</small></span></div>
        <div className="auth-hero">
          <span className="auth-eyebrow">DRIVER ASSISTANCE MONITORING</span>
          <h1>Know your fleet.<br/><em>Every mile matters.</em></h1>
          <p>Secure access to live dashcam, vehicle location, trip history and telemetry.</p>
          <div className="auth-feature-grid"><span>Live camera monitoring</span><span>GPS &amp; route tracking</span><span>Trip &amp; video playback</span><span>Vehicle diagnostics</span></div>
        </div>
        <small className="auth-footer">FintronicsAI · Driver Assistance Monitoring &amp; Tracking System</small>
      </section>
      <section className="auth-panel">
        <form className="auth-card" onSubmit={e => { e.preventDefault(); step === 'phone' ? postLogin('send', { phone_number: phone }) : postLogin('verify', { otp }) }}>
          <div className="auth-card-brand"><img src="/fintronics-icon.png" alt=""/><span><b>DAMTS</b><small>Secure fleet access</small></span></div>
          <h2>{step === 'phone' ? 'Sign in to DAMTS' : 'Enter verification code'}</h2>
          <p className="auth-sub">{step === 'phone' ? 'Enter your registered mobile number. We will send a one-time code.' : <>We sent a 6-digit code to <b>{sentTo}</b></>}</p>
          {error && <div className="auth-message error">{error}</div>}
          {notice && <div className="auth-message success">{notice}</div>}
          {step === 'phone' ? <>
            <label htmlFor="auth-phone">Mobile number</label>
            <div className="auth-phone"><span>🇮🇳 +91</span><input id="auth-phone" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0,10))} inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" required /></div>
            <button className="auth-submit" disabled={busy || phone.length !== 10}>{busy ? 'Please wait…' : 'Send OTP'}</button>
          </> : <>
            <label htmlFor="auth-otp">One-time password</label>
            <input className="auth-otp" id="auth-otp" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" placeholder="Enter 6-digit OTP" required />
            <button className="auth-submit" disabled={busy || otp.length !== 6}>{busy ? 'Verifying…' : 'Verify & sign in'}</button>
            <div className="auth-links"><button type="button" onClick={() => postLogin('reset')}>← Change number</button><button type="button" onClick={() => postLogin('send', { phone_number: phone })}>Resend code</button></div>
          </>}
          <div className="auth-secure">🔒 Secure sign-in. Access is limited to authorised fleet staff.</div>
          <div className="auth-help">Need help? support@fintronicsai.com · +91-7494924822</div>
        </form>
      </section>
    </main>
  )
}

export default function App() {
  return <AuthGate />
}
