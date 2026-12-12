import { $, $$, api, e, icon, options, params, state } from './ui.js';

// Both public search forms share the same keyboard-accessible combobox.
export function initSearch() {
  const form = $('#job-search');
  if (!form) return;
  form.elements.category.innerHTML = options(state.categories, params.get('category'), 'All Categories');
  for (const input of $$('input', form)) {
    const list = input.nextElementSibling;
    input.value = params.get(input.name) || '';
    let timer,
      request,
      active = -1;
    function close() {
      clearTimeout(timer);
      request?.abort();
      active = -1;
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function choose(index) {
      input.value = list.children[index].textContent.trim();
      close();
      input.focus();
    }
    function suggest() {
      close();
      const q = input.value.trim();
      if (!q) return;
      timer = setTimeout(async () => {
        request = new AbortController();
        try {
          const { items } = await api(`/suggestions?field=${input.name}&q=${encodeURIComponent(q)}`, {
            signal: request.signal,
          });
          if (!items.length || document.activeElement !== input) return;
          list.innerHTML = items
            .map(
              (s, i) =>
                `<button id="${list.id}-${i}" role="option" type="button" tabindex="-1">${icon(input.name === 'location' ? 'location-dot' : 'magnifying-glass')} ${e(s)}</button>`
            )
            .join('');
          list.hidden = false;
          input.setAttribute('aria-expanded', 'true');
          [...list.children].forEach((el, i) => {
            el.onmousedown = (ev) => ev.preventDefault();
            el.onclick = () => choose(i);
          });
        } catch {
          /* Normal search still works if suggestions are unavailable. */
        }
      }, 180);
    }
    input.addEventListener('input', suggest);
    input.addEventListener('focus', suggest);
    input.addEventListener('blur', () => setTimeout(close, 140));
    input.addEventListener('keydown', (ev) => {
      if (list.hidden) return;
      if (ev.key === 'Escape') close();
      if (ev.key === 'Enter' && active !== -1) {
        ev.preventDefault();
        choose(active);
      }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const len = list.children.length;
        active = (active + (ev.key === 'ArrowDown' ? 1 : active === -1 ? 0 : -1) + len) % len;
        [...list.children].forEach((el, i) => {
          el.classList.toggle('selected', i === active);
          el.setAttribute('aria-selected', String(i === active));
        });
        input.setAttribute('aria-activedescendant', list.children[active].id);
        list.children[active].scrollIntoView({ block: 'nearest' });
      }
    });
  }
}
