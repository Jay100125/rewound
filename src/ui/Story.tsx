import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Stats } from '../parser/types'
import { buildSlides, type Look } from './slides'
import { sfx, sound, startMusic, stopMusic } from '../lib/sound'

const initialLook = (): Look => {
  // a shared link opens in the sender's look; otherwise ?look=, then your last pick
  const h = location.hash.match(/[#&]l=(paper|term)/)?.[1]
  const q = h ?? new URLSearchParams(location.search).get('look')
  if (q === 'paper' || q === 'term') return q
  return (localStorage.getItem('rewound-look') as Look) || 'term'
}

export function Story({ stats, onExit, shared }: { stats: Stats; onExit: () => void; shared: boolean }) {
  const [look, setLook] = useState<Look>(initialLook)
  const slides = buildSlides(stats, shared, look)
  const flip = (l: Look) => {
    setLook(l)
    localStorage.setItem('rewound-look', l)
  }
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [t, setT] = useState(0) // 0..1 progress of current slide
  const holdRef = useRef<number | null>(null)
  const heldRef = useRef(false)
  const s = slides[i]
  const last = i === slides.length - 1
  const soundOn = useSyncExternalStore(sound.subscribe, () => sound.on)

  // background loop follows the look; it rests while you hold to pause
  useEffect(() => {
    if (soundOn && !paused) startMusic(look)
    else stopMusic()
  }, [soundOn, paused, look])
  useEffect(() => stopMusic, [])
  const firstSlide = useRef(true)
  useEffect(() => {
    if (firstSlide.current) firstSlide.current = false
    else sfx.swipe(look)
  }, [i, look])

  const go = useCallback(
    (d: number) => {
      setT(0)
      setI((x) => Math.max(0, Math.min(slides.length - 1, x + d)))
    },
    [slides.length],
  )

  useEffect(() => {
    if (paused || last) return
    let raf = 0
    let prev = performance.now()
    const tick = (now: number) => {
      const dt = now - prev
      prev = now
      setT((v) => {
        const nv = v + dt / s.ms
        if (nv >= 1) {
          queueMicrotask(() => go(1))
          return 1
        }
        return nv
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [i, paused, last, s.ms, go])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [go, onExit])

  const down = () => {
    heldRef.current = false
    holdRef.current = window.setTimeout(() => {
      heldRef.current = true
      setPaused(true)
    }, 220)
  }
  const up = (e: React.PointerEvent) => {
    if (holdRef.current) clearTimeout(holdRef.current)
    if (heldRef.current) {
      setPaused(false)
      return
    }
    if ((e.target as HTMLElement).closest('button, a, input, label, .no-tap')) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    go(e.clientX - r.left < r.width * 0.3 ? -1 : 1)
  }

  return (
    <div className="stage">
      <div
        className={`frame ${look}`}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={() => holdRef.current && clearTimeout(holdRef.current)}
      >
        <div className="fx" />
        <div className="bars">
          {slides.map((_, j) => (
            <div key={j} className="bar">
              <div style={{ transform: `scaleX(${j < i ? 1 : j === i ? (last ? 1 : t) : 0})` }} />
            </div>
          ))}
        </div>
        <div className="chrome">
          <div className="looks no-tap">
            <button className={look === 'paper' ? 'on' : ''} onClick={() => flip('paper')}>
              paper
            </button>
            <button className={look === 'term' ? 'on' : ''} onClick={() => flip('term')}>
              terminal
            </button>
          </div>
          <button
            className={`snd no-tap ${soundOn ? 'on' : ''}`}
            onClick={() => sound.set(!soundOn)}
            aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
            title={soundOn ? 'Sound on' : 'Sound off'}
          >
            {soundOn ? '♪ on' : '♪ off'}
          </button>
          <button className="x" onClick={onExit} aria-label="Close">
            ✕
          </button>
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={`${look}-${i}`}
            className="slide"
            initial={look === 'paper' ? { y: '5%', opacity: 0 } : { opacity: 0 }}
            animate={{ y: 0, opacity: 1, transition: { duration: 0.45, ease: [0.2, 0.9, 0.1, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            {s.render(i + 1)}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="hint">tap right to go on · left to go back · hold to pause</div>
    </div>
  )
}
