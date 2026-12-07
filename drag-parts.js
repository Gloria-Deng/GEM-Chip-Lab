(() => {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function switchThumb() {
    return '<span class="lever" aria-hidden="true"></span>';
  }
  function bindSwitches(bench, onSet) {
    for (const button of bench.querySelectorAll('[data-switch]')) {
      const initial = Number(button.getAttribute('aria-pressed') === 'true');
      const track = button.querySelector('.lever');
      let hold = null;
      const set = value => {
        if (value !== initial) onSet(Number(button.dataset.switch), value, button);
      };
      const preview = x => clamp(initial + (x - hold.x) / (track.offsetWidth - 19), 0, 1);
      function follow(e) {
        if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) >= 6) hold.dragged = true;
        if (hold.dragged) track.style.setProperty('--slide', preview(e.clientX));
      }
      function cancel() {
        hold = null;
        track.style.removeProperty('--slide');
      }
      button.addEventListener('pointerdown', e => {
        if (e.button !== 0 || hold) return;
        e.preventDefault();
        hold = {id:e.pointerId, x:e.clientX, y:e.clientY, dragged:false};
        button.setPointerCapture(e.pointerId);
      });
      button.addEventListener('pointermove', e => {
        if (hold?.id === e.pointerId) follow(e);
      });
      button.addEventListener('pointerup', e => {
        if (hold?.id !== e.pointerId) return;
        follow(e);
        const value = hold.dragged ? Math.round(preview(e.clientX)) : 1 - initial;
        cancel();
        set(value);
      });
      button.addEventListener('lostpointercapture', cancel);
      button.addEventListener('pointercancel', cancel);
      button.addEventListener('click', e => { if (e.detail === 0) set(1 - initial); });
      button.addEventListener('keydown', e => {
        if (e.key === 'Escape') cancel();
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          set(Number(e.key === 'ArrowRight'));
        }
      });
    }
  }

  // 旧电路只保存接法。首次打开时把门按两行排好，移动后记住实际位置。
  function position(node, index, total) {
    if (node.position) return node.position;
    const columns = Math.ceil(total / 2);
    return {
      x: columns === 1 ? .5 : Math.floor(index / 2) / (columns - 1),
      y: index % 2 ? .76 : index === total - 1 ? .5 : .24
    };
  }
  const onElement = (el, x, y) => {
    const r = el?.getBoundingClientRect();
    return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  function place(card, p) {
    card.style.left = (p.x * 100) + '%';
    card.style.top = (p.y * 100) + '%';
  }

  function bindGates(root, draft, draw, commit) {
    const field = root.querySelector('.gate-field');
    if (!field) return () => {};
    const nodes = draft.nodes || [];
    const board = root.querySelector('.wire-scroll'), bin = root.querySelector('.part-bin');
    const arranged = nodes.map((n, i) => ({...n, position:position(n, i, nodes.length)}));
    let drag = null, ghost = null, autoFrame = 0;

    function add(gate, p) {
      const id = 'G' + (Math.max(0, ...nodes.map(n => Number(n.id.slice(1)) || 0)) + 1);
      const node = {id, gate, pins:gate === 'NOT' ? [''] : ['', ''], position:p};
      commit({nodes:[...arranged, node]}, null, '已放入 ' + id + '。拖两端的圆点或点击两端圆点即可连线。');
    }
    function autoPlace(gate) {
      const available = [.5,.2,.8,.05,.95].flatMap(x => [.5,.15,.85].map(y => ({x,y})));
      const p = available.find(p => arranged.every(n => Math.abs(n.position.x - p.x) > .1 || Math.abs(n.position.y - p.y) > .25));
      add(gate, p || {x:.5,y:.5});
    }
    function remove(id) {
      const rest = arranged.filter(n => n.id !== id).map(n => ({...n, pins:n.pins.map(s => s === id ? '' : s)}));
      commit({nodes:rest, outputs:(draft.outputs || []).map(s => s === id ? '' : s)}, null, '已移除 ' + id + ' 和接在它上面的线。');
    }
    function relative(x, y) {
      const r = field.getBoundingClientRect();
      return {x:clamp((x - drag.offsetX - r.left) / r.width, 0, 1), y:clamp((y - drag.offsetY - r.top) / r.height, 0, 1)};
    }
    function update(x, y) {
      const inside = onElement(board, x, y);
      bin?.classList.toggle('over', !!drag.card && onElement(bin, x, y));
      if (drag.card) {
        if (inside) { place(drag.card, relative(x, y)); draw(); }
      } else {
        ghost.style.left = x + 'px';
        ghost.style.top = y + 'px';
        if (inside) {
          const p = relative(x, y), r = field.getBoundingClientRect();
          ghost.style.left = (r.left + p.x * r.width) + 'px';
          ghost.style.top = (r.top + p.y * r.height) + 'px';
        }
      }
      board.classList.toggle('drop-ready', inside);
    }
    function autoPan() {
      if (!drag?.moving) return;
      const {x, y} = drag, r = board.getBoundingClientRect();
      if (onElement(board, x, y)) {
        const before = board.scrollLeft;
        if (x > r.right - 24) board.scrollLeft += 8;
        else if (x < r.left + 24) board.scrollLeft -= 8;
        if (before !== board.scrollLeft) update(x, y);
      }
      autoFrame = requestAnimationFrame(autoPan);
    }
    function clear() {
      if (!drag) return;
      if (drag.card) {
        place(drag.card, drag.original);
        drag.card.classList.remove('moving');
        draw();
      }
      ghost?.remove(); ghost = null;
      root.classList.remove('moving-part');
      board.classList.remove('drop-ready'); bin?.classList.remove('over');
      cancelAnimationFrame(autoFrame);
      drag = null;
    }
    root.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || drag || e.target.closest('.wire-jack')) return;
      const tool = e.target.closest('[data-add]'), card = e.target.closest('[data-node]');
      if (!tool && !card) return;
      e.preventDefault();
      const r = card?.getBoundingClientRect();
      drag = {id:e.pointerId, tool, card, original:card && arranged.find(n => n.id === card.dataset.node).position,
        ox:e.clientX, oy:e.clientY, x:e.clientX, y:e.clientY,
        offsetX:r ? e.clientX - r.left - r.width / 2 : 0, offsetY:r ? e.clientY - r.top - r.height / 2 : 0};
      (tool || card).setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', e => {
      if (drag?.id !== e.pointerId) return;
      drag.x = e.clientX; drag.y = e.clientY;
      if (!drag.moving) {
        if (Math.hypot(drag.x - drag.ox, drag.y - drag.oy) < 4) return;
        drag.moving = true;
        if (drag.card) {
          drag.card.classList.add('moving');
          root.classList.add('moving-part');
        } else {
          ghost = document.createElement('div');
          ghost.className = 'part-ghost';
          ghost.textContent = drag.tool.textContent.trim();
          root.append(ghost);
        }
        autoFrame = requestAnimationFrame(autoPan);
      }
      update(drag.x, drag.y);
    });
    root.addEventListener('pointerup', e => {
      if (drag?.id !== e.pointerId) return;
      const {tool, card, moving} = drag, p = relative(e.clientX, e.clientY);
      const inBin = card && onElement(bin, e.clientX, e.clientY), inside = onElement(board, e.clientX, e.clientY);
      clear();
      if (!moving) {
        if (tool) autoPlace(tool.dataset.add);
        else if (card) {
          card.focus({preventScroll:true});
          const msg = root.querySelector('.wire-message');
          if (msg) msg.textContent = '已选中 ' + card.dataset.node + '：拖动可移动位置，' + (bin ? '按 Delete 键或拖到「拖到这里移除」可删除。' : '可通过圆点接线。');
        }
        return;
      }
      if (inBin) remove(card.dataset.node);
      else if (inside && tool) add(tool.dataset.add, p);
      else if (inside && card) {
        commit({nodes:arranged.map(n => n.id === card.dataset.node ? {...n, position:p} : n)}, null, '已移动 ' + card.dataset.node + '，导线已跟随元件。');
      }
    });
    root.addEventListener('pointercancel', e => { if (drag?.id === e.pointerId) clear(); });
    root.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) clear(); });
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') clear();
      const card = e.target.closest('[data-node]');
      if (bin && card && card === e.target && ['Delete','Backspace'].includes(e.key)) {
        e.preventDefault(); remove(card.dataset.node);
      }
    });
    // 元件栏按钮也可通过键盘激活；鼠标/触控点击也会自动放置到画布空位。
    root.addEventListener('click', e => {
      const tool = e.target.closest('[data-add]');
      if (e.detail !== 0 || !tool) return;
      autoPlace(tool.dataset.add);
      document.querySelector('#bench [data-node]:last-child')?.focus({preventScroll:true});
    });
    return clear;
  }
  window.DragParts = {position, bindGates, switchThumb, bindSwitches};
})();
