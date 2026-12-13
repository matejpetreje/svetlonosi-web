export function createLayoutEditor(root, status, changed) {
  let rows = [];
  let picked = null;

  function clearSelection(feedback = '') {
    picked?.querySelector('.editor-drag-handle')?.setAttribute('aria-pressed', 'false');
    picked = null;
    root.classList.remove('editor-layout-moving');
    status.textContent = feedback;
  }

  function choose(card) {
    clearSelection();
    picked = card;
    picked.querySelector('.editor-drag-handle').setAttribute('aria-pressed', 'true');
    root.classList.add('editor-layout-moving');
    status.textContent = 'Vyber místo pro přesun bloku.';
  }

  function removeFromLayout(card) {
    for (const row of rows) {
      for (const column of row) {
        const index = column.indexOf(card);
        if (index !== -1) {
          column.splice(index, 1);
          return;
        }
      }
    }
  }

  function compact() {
    rows = rows.map(row => row.filter(column => column.length)).filter(row => row.length);
  }

  function target(label, onMove, className = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-drop ' + className;
    button.textContent = label;
    function move() {
      if (!picked) return;
      const card = picked;
      if (!onMove(card)) return;
      compact();
      clearSelection('Blok byl přesunut.');
      render();
      changed();
      card.querySelector('.editor-drag-handle').focus();
    }
    button.addEventListener('click', move);
    return button;
  }

  function rowTarget(index, label) {
    return target(label, card => {
      removeFromLayout(card);
      rows.splice(index, 0, [[card]]);
      return true;
    });
  }

  function columnTarget(row, index) {
    return target('Nový sloupec ' + (index + 1), card => {
      removeFromLayout(card);
      row.splice(index, 0, [card]);
      return true;
    });
  }

  function blockTarget(column, before) {
    return target(before ? 'Vložit blok sem' : 'Přidat na konec sloupce', card => {
      if (card === before) return false;
      removeFromLayout(card);
      column.splice(before ? column.indexOf(before) : column.length, 0, card);
      return true;
    });
  }

  function render() {
    const fragment = document.createDocumentFragment();
    rows.forEach((row, index) => {
      fragment.append(rowTarget(index, 'Nový řádek sem'));
      const columns = document.createElement('div');
      columns.className = 'editor-layout-cells';
      columns.style.setProperty('--layout-column-count', row.length);
      const positions = document.createElement('div');
      positions.className = 'editor-column-positions';
      for (let i = 0; i <= row.length; i++) positions.append(columnTarget(row, i));
      fragment.append(positions);
      for (const entries of row) {
        const column = document.createElement('div');
        column.className = 'editor-layout-cell';
        for (const card of entries) column.append(blockTarget(entries, card), card);
        column.append(blockTarget(entries));
        columns.append(column);
      }
      fragment.append(columns);
    });
    fragment.append(rowTarget(rows.length, 'Nový řádek na konec'));
    root.replaceChildren(fragment);
  }

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !picked) return;
    const handle = picked.querySelector('.editor-drag-handle');
    clearSelection('Přesun byl zrušen.');
    handle?.focus();
  });

  return {
    load(layout) {
      clearSelection();
      rows = layout;
      render();
    },
    add(card) {
      clearSelection();
      rows.push([[card]]);
      render();
      card.querySelector('.editor-drag-handle').focus();
    },
    remove(card) {
      removeFromLayout(card);
      compact();
      clearSelection();
      render();
      changed();
    },
    read() {
      return rows;
    },
    bind(card, handle) {
      let pointer = null;
      let suppressClick = false;
      let hovered = null;
      let animation = 0;
      handle.classList.add('editor-drag-handle');
      handle.setAttribute('aria-pressed', 'false');

      function targetAt(x, y) {
        const candidate = document.elementFromPoint(x, y)?.closest('.editor-drop');
        return candidate && root.contains(candidate) ? candidate : null;
      }

      function highlight(target) {
        hovered?.classList.remove('editor-drop-active');
        hovered = target;
        hovered?.classList.add('editor-drop-active');
      }

      function scrollAtEdge() {
        if (!pointer?.moving) return;
        const edge = 64;
        const rate = pointer.y < edge ? -Math.min(18, (edge - pointer.y) / 3) :
          Math.max(0, Math.min(18, (pointer.y - window.innerHeight + edge) / 3));
        if (rate) {
          window.scrollBy(0, rate);
          highlight(targetAt(pointer.x, pointer.y));
        }
        animation = requestAnimationFrame(scrollAtEdge);
      }

      handle.addEventListener('click', () => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        if (picked === card) clearSelection();
        else choose(card);
      });
      handle.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', event => {
        if (pointer?.id !== event.pointerId) return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        if (!pointer.moving && Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) < 7) return;
        if (!pointer.moving) {
          pointer.moving = true;
          choose(card);
          animation = requestAnimationFrame(scrollAtEdge);
        }
        highlight(targetAt(pointer.x, pointer.y));
      });
      function end(event) {
        if (pointer?.id !== event.pointerId) return;
        const moving = pointer.moving;
        pointer = null;
        cancelAnimationFrame(animation);
        highlight(null);
        if (!moving) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        const drop = event.type === 'pointerup' && targetAt(event.clientX, event.clientY);
        if (drop) drop.click();
        if (picked === card) clearSelection('Přesun byl zrušen.');
      }
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    }
  };
}
