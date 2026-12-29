import type { Scene } from '../engine/types'
import type { InputEvent } from '../ui/inputMapper'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { StartMenuScene } from './startMenuScene'
import { menuBackdrop } from '../render/pixel/menuBackdrop'

/**
 * "Contact me" screen. The content is plain HTML (#contact-panel in index.html) rather than
 * canvas so the email and GitHub links are real links; this scene shows it and maps the
 * game's keys and touch buttons onto it.
 */
export class ContactScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _cleanup: () => void = () => {}

  constructor(sm: SceneManager, app: AppContext) {
    this._sm = sm
    this._app = app
  }

  enter() {
    menuBackdrop.setWorld('tibet')
    const panel = document.getElementById('contact-panel')!
    const copyBtn = document.getElementById('contact-copy')!
    const backBtn = document.getElementById('contact-back')!
    const status = document.getElementById('contact-status')!
    const email = document.getElementById('contact-email')!.textContent!.trim()
    const items = Array.from(panel.querySelectorAll<HTMLElement>('[data-contact-item]'))

    const back = () => this._sm.replace(new StartMenuScene(this._sm, this._app))
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(email)
        status.textContent = 'EMAIL COPIED'
      } catch {
        status.textContent = 'COULD NOT COPY. SELECT THE ADDRESS ABOVE INSTEAD.'
      }
    }
    const onInput = (evt: InputEvent) => {
      const at = items.indexOf(document.activeElement as HTMLElement)
      if (evt.kind === 'menu') back()
      else if (evt.kind === 'move') {
        const d = evt.dir === 'up' || evt.dir === 'left' ? -1 : 1
        items[Math.max(0, Math.min(items.length - 1, at + d))].focus()
      } else if (evt.kind === 'action' && at >= 0) this._activate(items[at])
    }

    status.textContent = ''
    panel.hidden = false
    panel.scrollTop = 0
    items[0].focus({ preventScroll: true })
    copyBtn.addEventListener('click', copy)
    backBtn.addEventListener('click', back)
    this._app.input.on(onInput)

    this._cleanup = () => {
      panel.hidden = true
      copyBtn.removeEventListener('click', copy)
      backBtn.removeEventListener('click', back)
      this._app.input.off(onInput)
    }
  }

  exit() { this._cleanup() }

  private _activate(el: HTMLElement) {
    // The on-screen OK button fires on touchstart, which browsers do not count as a user
    // gesture, so a new tab would be blocked: open the link in this tab instead.
    if (el instanceof HTMLAnchorElement && el.target === '_blank' && navigator.userActivation?.isActive === false) {
      location.assign(el.href)
    } else {
      el.click()
    }
  }

  update() {}
  render() {}   // only the animated tunnel shows behind the panel
}
