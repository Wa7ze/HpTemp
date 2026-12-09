// Pointer effects for desktop (mouse/trackpad) only. One set of window listeners drives everything:
//  • --mx/--my on <html>: the pointer in the viewport (background grid spotlight, row/input light)
//  • --px/--py on hovered cards and buttons: the pointer inside that element (glow border, button light)
//  • --rx/--ry on [data-tilt]: tilt toward the pointer
//  • --tx/--ty on buttons: a small magnetic pull toward the pointer
//  • a ripple on press for buttons, tabs, segmented choices and sidebar links
// Touch-only devices get none of this (the static grid still shows).

const BTN = '.btn, .btn-primary, .btn-secondary, .btn-danger, .btn-success'
const TRACK = `.card, ${BTN}, .icon-btn, .btn-ghost, .seg, .nav-item, [data-tilt]`
const MAGNET = `${BTN}, .icon-btn`
const RIPPLE = `${BTN}, .icon-btn, .btn-ghost, .seg, .tab, .nav-item`
const PREVIEW = '.demo-frame'
const TILT_DEG = 4
const PULL_PX = 4

export function installPointerFx() {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
  if (!fine.matches) return
  const root = document.documentElement
  root.classList.add('fx')

  let x = -999, y = -999, target: Element | null = null, raf = 0
  let active = new Set<HTMLElement>()

  const reset = (el: HTMLElement) => {
    for (const p of ['--rx', '--ry', '--tx', '--ty']) el.style.removeProperty(p)
  }

  const frame = () => {
    raf = 0
    root.style.setProperty('--mx', `${x}px`)
    root.style.setProperty('--my', `${y}px`)

    const next = new Set<HTMLElement>()
    // The login-page preview keeps only light effects: no per-element tracking inside it
    let el = target && !target.closest(PREVIEW) ? target.closest<HTMLElement>(TRACK) : null
    while (el) { next.add(el); el = el.parentElement?.closest<HTMLElement>(TRACK) ?? null }

    for (const node of next) {
      const r = node.getBoundingClientRect()
      const lx = x - r.left, ly = y - r.top
      node.style.setProperty('--px', `${lx}px`)
      node.style.setProperty('--py', `${ly}px`)
      const nx = r.width ? lx / r.width - 0.5 : 0    // -0.5 … 0.5
      const ny = r.height ? ly / r.height - 0.5 : 0
      if (node.hasAttribute('data-tilt')) {
        node.style.setProperty('--rx', `${(-ny * TILT_DEG * 2).toFixed(2)}deg`)
        node.style.setProperty('--ry', `${(nx * TILT_DEG * 2).toFixed(2)}deg`)
      }
      if (node.matches(MAGNET) && !(node as HTMLButtonElement).disabled) {
        node.style.setProperty('--tx', `${(nx * PULL_PX * 2).toFixed(1)}px`)
        node.style.setProperty('--ty', `${(ny * PULL_PX * 2).toFixed(1)}px`)
      }
    }
    for (const node of active) if (!next.has(node)) reset(node)
    active = next
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame) }

  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
    x = e.clientX; y = e.clientY; target = e.target as Element
    root.classList.add('fx-on')
    schedule()
  }, { passive: true })
  // Content scrolling under a still pointer changes what is hovered
  window.addEventListener('scroll', () => { if (target) { target = document.elementFromPoint(x, y); schedule() } }, { passive: true, capture: true })
  document.addEventListener('pointerleave', () => {
    root.classList.remove('fx-on'); target = null; schedule()
  })

  window.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
    const host = (e.target as Element).closest<HTMLElement>(RIPPLE)
    if (!host || (host as HTMLButtonElement).disabled || host.closest(PREVIEW)) return
    const r = host.getBoundingClientRect()
    const size = Math.max(r.width, r.height) * 2.2
    const dot = document.createElement('span')
    dot.className = 'fx-ripple'
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`
    host.appendChild(dot)
    dot.addEventListener('animationend', () => dot.remove(), { once: true })
  }, { passive: true })
}
