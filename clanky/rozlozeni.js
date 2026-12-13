export function createLayoutEditor(root, status, changed, selected) {
  let rows = [];
  let picked = null;
  const dropPositions = new WeakMap();
  let ghost = null;

  function clearSelection(feedback = '') {
    picked?.classList.remove('editor-node-grabbed');
    picked = null;
    showGhost(null);
    root.classList.remove('editor-layout-moving');
    status.textContent = feedback;
  }

  function choose(card) {
    clearSelection();
    picked = card;
    card.classList.add('editor-node-grabbed');
    root.classList.add('editor-layout-moving');
    status.textContent = 'Pusť blok na zvýrazněné místo.';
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

  function placement(card, destination) {
    if (destination.before === card) return null;
    const draft = rows.map(row => row.map(column => column.filter(item => item !== card)));
    if (destination.columnIndex === undefined) {
      draft.splice(destination.rowIndex, 0, [[card]]);
    } else {
      const row = draft[destination.rowIndex];
      if (destination.newColumn) row.splice(destination.columnIndex, 0, [card]);
      else {
        const column = row[destination.columnIndex];
        column.splice(destination.before ? column.indexOf(destination.before) : column.length, 0, card);
      }
    }
    return draft.map(row => row.filter(column => column.length)).filter(row => row.length);
  }

  function showGhost(destination) {
    ghost?.remove();
    ghost = null;
    const draft = destination && picked && placement(picked, destination);
    if (!draft) return;
    ghost = document.createElement('div');
    ghost.className = 'editor-layout-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    for (const row of draft) {
      const columns = rowElement(row.length);
      for (const entries of row) {
        const column = document.createElement('div');
        column.className = 'editor-layout-cell';
        for (const card of entries) {
          const copy = card.cloneNode(true);
          copy.classList.toggle('editor-layout-ghost-picked', card === picked);
          column.append(copy);
        }
        columns.append(column);
      }
      ghost.append(columns);
    }
    root.append(ghost);
  }

  function target(label, destination, className, preview) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-drop ' + className;
    button.setAttribute('aria-label', label);
    if (preview) button.dataset.preview = preview;
    dropPositions.set(button, destination);
    button.addEventListener('click', () => {
      if (!picked) return;
      const card = picked;
      const draft = placement(card, destination);
      if (!draft) return;
      rows = draft;
      clearSelection('Blok byl přesunut.');
      render();
      changed();
      card.focus({ preventScroll: true });
    });
    return button;
  }

  function rowElement(count) {
    const element = document.createElement('div');
    element.className = 'editor-layout-cells';
    element.style.setProperty('--layout-column-count', count);
    if (count === 2) element.classList.add('editor-layout-pair');
    return element;
  }

  function render() {
    const fragment = document.createDocumentFragment();
    rows.forEach((row, rowIndex) => {
      fragment.append(target('Vložit do nového řádku ' + (rowIndex + 1), { rowIndex }, 'editor-drop-row', 'Nový řádek'));
      const columns = rowElement(row.length);
      row.forEach((entries, columnIndex) => {
        const column = document.createElement('div');
        column.className = 'editor-layout-cell';
        column.append(target('Vložit do nového sloupce ' + (columnIndex + 1), { rowIndex, columnIndex, newColumn: true }, 'editor-drop-column', 'Nový sloupec'));
        for (const card of entries) column.append(
          target('Vložit před blok', { rowIndex, columnIndex, before: card }, 'editor-drop-block', 'Ve stejném sloupci'),
          card
        );
        column.append(target('Vložit na konec sloupce', { rowIndex, columnIndex }, 'editor-drop-block', 'Ve stejném sloupci'));
        if (columnIndex === row.length - 1) column.append(target(
          'Vložit do nového sloupce ' + (columnIndex + 2),
          { rowIndex, columnIndex: columnIndex + 1, newColumn: true },
          'editor-drop-column editor-drop-after', 'Nový sloupec'
        ));
        columns.append(column);
      });
      fragment.append(columns);
    });
    fragment.append(target('Vložit do nového řádku na konci', { rowIndex: rows.length }, 'editor-drop-row', 'Nový řádek'));
    root.replaceChildren(fragment);
  }

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !picked) return;
    const card = picked;
    clearSelection('Přesun byl zrušen.');
    card.focus();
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
      selected(card);
      card.focus({ preventScroll: true });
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
    bind(card) {
      let pointer = null;
      let suppressClick = false;
      let hovered = null;
      let animation = 0;

      function targetAt(x, y) {
        const candidate = document.elementFromPoint(x, y)?.closest('.editor-drop');
        return candidate && root.contains(candidate) ? candidate : null;
      }

      function highlight(target) {
        if (hovered === target) return;
        hovered?.classList.remove('editor-drop-active');
        hovered = target;
        hovered?.classList.add('editor-drop-active');
        showGhost(hovered && dropPositions.get(hovered));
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

      card.addEventListener('click', () => {
        if (!suppressClick) selected(card);
      });
      card.addEventListener('keydown', event => {
        if (event.key !== ' ' || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        if (picked === card) clearSelection();
        else {
          choose(card);
          status.textContent = 'Klávesou Tab vyber místo, Enter blok vloží.';
        }
      });
      card.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false };
        card.setPointerCapture(event.pointerId);
      });
      card.addEventListener('pointermove', event => {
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
      card.addEventListener('pointerup', end);
      card.addEventListener('pointercancel', end);
    }
  };
}
