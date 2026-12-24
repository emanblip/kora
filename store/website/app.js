/* Kora showcase site — header state, scroll reveals, film player. */
(() => {
  'use strict';

  const header = document.getElementById('siteHeader');
  const onScroll = () => {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll ---------- */
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = Array.from(document.querySelectorAll('.reveal'));
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    items.forEach((el) => io.observe(el));
  }

  /* ---------- film player ---------- */
  const film = document.getElementById('film');
  if (!film) return;

  // The markup keeps native controls for no-JS readers; with JS the play
  // overlay covers the video first and controls appear once playback starts.
  film.controls = false;

  const overlay = document.getElementById('filmPlay');
  const overlayLabel = document.getElementById('filmPlayLabel');
  const fill = document.getElementById('filmFill');
  const timeEl = document.getElementById('filmTime');
  const beats = Array.from(document.querySelectorAll('#beats button'));
  const DUR = 30;
  let engaged = false;
  // The video can fail before this script runs (for example a blocked request).
  let failed = Boolean(film.error) || film.networkState === 3;

  const pad = (n) => String(n).padStart(2, '0');
  const clock = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
  const beatAt = (t) => {
    let idx = 0;
    beats.forEach((b, i) => {
      if (t + 0.001 >= Number(b.dataset.t)) idx = i;
    });
    return idx;
  };
  const OVERLAY_LABEL = {
    'Play with sound': 'Play the film with sound',
    'Play again': 'Play the film again',
    'Video unavailable': 'Video unavailable',
  };
  const showOverlay = (label) => {
    if (!overlay) return;
    if (overlayLabel) overlayLabel.textContent = label;
    overlay.setAttribute('aria-label', OVERLAY_LABEL[label] || label);
    overlay.classList.remove('is-hidden');
  };
  const hideOverlay = () => {
    if (overlay) overlay.classList.add('is-hidden');
  };

  function update() {
    if (failed) {
      showOverlay('Video unavailable');
      return;
    }
    const t = film.currentTime || 0;
    const dur = Number.isFinite(film.duration) && film.duration > 1 ? film.duration : DUR;
    if (fill) fill.style.width = `${Math.min(100, Math.max(0, (t / dur) * 100))}%`;
    if (timeEl) timeEl.textContent = `${clock(t)} / ${clock(dur)}`;
    const idx = beatAt(Math.min(t, dur - 0.01));
    const live = engaged && t > 0.05;
    beats.forEach((b, i) => {
      if (i === idx && live) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    if (!engaged) {
      showOverlay('Play with sound');
    } else if (film.ended || (film.paused && t >= dur - 0.12)) {
      showOverlay('Play again');
    } else {
      hideOverlay();
    }
  }

  function playFrom(t) {
    if (failed) return;
    if (typeof t === 'number') film.currentTime = Math.min(Math.max(0, t), DUR - 0.05);
    film.muted = false;
    film.controls = true;
    engaged = true;
    const started = film.play();
    if (started && started.catch) started.catch(() => {});
    update();
  }

  if (overlay) {
    overlay.addEventListener('click', () => {
      if (failed) return;
      if (film.ended || film.currentTime >= DUR - 0.25) film.currentTime = 0;
      playFrom();
    });
  }
  film.addEventListener('play', () => {
    engaged = true;
    hideOverlay();
    update();
  });
  film.addEventListener('pause', update);
  film.addEventListener('ended', () => {
    showOverlay('Play again');
    update();
  });
  film.addEventListener('timeupdate', update);
  film.addEventListener('seeked', update);
  film.addEventListener('loadedmetadata', update);
  film.addEventListener('error', () => {
    failed = true;
    showOverlay('Video unavailable');
  });
  beats.forEach((b) => {
    b.addEventListener('click', () => {
      playFrom(Number(b.dataset.t));
      const rect = film.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        film.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      }
    });
  });
  update();

  /* "Watch the film" links: scroll to the player and start it (a click counts as a user gesture).
     A link with data-t="10" starts at that beat. */
  document.querySelectorAll('[data-play-film]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      const at = btn.dataset.t;
      film.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      if (at !== undefined && at !== '') {
        playFrom(Number(at));
      } else {
        if (film.ended || film.currentTime >= DUR - 0.25) film.currentTime = 0;
        playFrom();
      }
    });
  });
})();
