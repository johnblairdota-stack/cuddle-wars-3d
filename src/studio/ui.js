import { CALM_TARGET } from './sessions.js';

/** DOM shopfront: studio card, calm hearts, session HUD, prompts, banners. */
export class StudioUI {
  constructor() {
    this.shopfront = document.getElementById('shopfront');
    this.shopName = document.getElementById('shop-name');
    this.shopStatus = document.getElementById('shop-status');
    this.shopGuest = document.getElementById('shop-guest');
    this.inviteBtn = document.getElementById('invite-btn');
    this.calmEl = document.getElementById('calm');
    this.hud = document.getElementById('session-hud');
    this.promptEl = document.getElementById('prompt');
    this.bannerEl = document.getElementById('banner');
    this.toastEl = document.getElementById('toast');
    this.rematchBtn = document.getElementById('rematch');
    this.controlsEl = document.getElementById('controls');
    this._toastTimer = 0;
  }

  show() {
    this.shopfront.style.display = 'block';
    this.calmEl.style.display = 'block';
    this.controlsEl.style.display = 'block';
    this.controlsEl.textContent =
      'Move  WASD / left stick\nCamera  drag (click canvas) / Q·E / right stick\nDo it  Space / Ⓐ      Prop  F / Ⓧ\nWalking away ends a session';
  }

  setStudioName(name) {
    this.shopName.textContent = name;
  }

  setStatus(text) {
    this.shopStatus.textContent = text;
  }

  setGuestLine(text) {
    this.shopGuest.textContent = text;
  }

  setInvite(url, toast) {
    this.inviteBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast('Invite copied — send it to a friend');
      } catch {
        toast(url); // clipboard blocked: at least show it
      }
    };
  }

  hearts(n) {
    return '\u2665'.repeat(n) + '\u2661'.repeat(Math.max(0, CALM_TARGET - n));
  }

  setCalm(names, calm, selfId) {
    const line = (id) =>
      `${id === selfId ? 'You' : names[id] || (id === 0 ? 'Host' : 'Guest')}  ` +
      `<span class="hearts">${this.hearts(calm[id] || 0)}</span>`;
    this.calmEl.innerHTML = `${line(0)}<br>${line(1)}`;
  }

  /** session: null | {title, count, hint, frac} */
  setSession(session) {
    if (!session) {
      this.hud.style.display = 'none';
      return;
    }
    this.hud.style.display = 'block';
    this.hud.innerHTML =
      `<span class="count">${session.count}</span><br><b>${session.title}</b>` +
      `<div class="bar"><i style="width:${Math.round((session.frac ?? 0) * 100)}%"></i></div>` +
      `<em>${session.hint}</em>`;
  }

  setPrompt(text) {
    if (!text) {
      this.promptEl.style.display = 'none';
      return;
    }
    this.promptEl.style.display = 'block';
    this.promptEl.textContent = text;
  }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth; // restart animation
    this.toastEl.classList.add('show');
  }

  banner(text, showRematch = false) {
    if (!text) {
      this.bannerEl.classList.remove('show');
      this.rematchBtn.style.display = 'none';
      return;
    }
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    this.rematchBtn.style.display = showRematch ? 'block' : 'none';
  }

  onRematch(fn) {
    this.rematchBtn.onclick = fn;
  }
}
