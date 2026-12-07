(() => {
  const h = v => Bench.html(v);
  const allGates = ['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR'];
  const inNames = ['A', 'B', 'C', 'D'];
  const outNames = n => n === 1 ? ['Y'] : Array.from({ length: n }, (_, i) => 'Y' + i);

  const circuitPresets = {
    blank: { name: '空白画布', inputs: ['A', 'B'], outputs: ['Y'], nodes: [], out: [''] },
    'half-adder': {
      name: '半加器', inputs: ['A', 'B'], outputs: ['Sum', 'Cout'],
      nodes: [
        { id: 'G1', gate: 'XOR', pins: ['A', 'B'], position: { x: .5, y: .27 } },
        { id: 'G2', gate: 'AND', pins: ['A', 'B'], position: { x: .5, y: .73 } }
      ],
      out: ['G1', 'G2'], expected: ['00', '10', '10', '01']
    },
    'full-adder': {
      name: '全加器', inputs: ['A', 'B', 'Cin'], outputs: ['Sum', 'Cout'],
      nodes: [
        { id: 'G1', gate: 'XOR', pins: ['A', 'B'], position: { x: .22, y: .12 } },
        { id: 'G2', gate: 'AND', pins: ['A', 'B'], position: { x: .54, y: .86 } },
        { id: 'G3', gate: 'XOR', pins: ['G1', 'Cin'], position: { x: .54, y: .18 } },
        { id: 'G4', gate: 'AND', pins: ['G1', 'Cin'], position: { x: .54, y: .52 } },
        { id: 'G5', gate: 'OR', pins: ['G2', 'G4'], position: { x: .86, y: .70 } }
      ],
      out: ['G3', 'G5'], expected: ['00', '10', '10', '01', '10', '01', '01', '11']
    },
    mux: {
      name: '二选一 MUX', inputs: ['A', 'B', 'S'], outputs: ['Y'],
      nodes: [
        { id: 'G1', gate: 'NOT', pins: ['S'], position: { x: .20, y: .35 } },
        { id: 'G2', gate: 'AND', pins: ['A', 'G1'], position: { x: .54, y: .18 } },
        { id: 'G3', gate: 'AND', pins: ['B', 'S'], position: { x: .54, y: .78 } },
        { id: 'G4', gate: 'OR', pins: ['G2', 'G3'], position: { x: .86, y: .50 } }
      ],
      out: ['G4'], expected: ['0', '0', '0', '1', '1', '0', '1', '1']
    },
    decoder: {
      name: '2-4 译码器', inputs: ['A', 'B'], outputs: ['Y0', 'Y1', 'Y2', 'Y3'],
      nodes: [
        { id: 'G1', gate: 'NOT', pins: ['A'], position: { x: .14, y: .11 } },
        { id: 'G2', gate: 'NOT', pins: ['B'], position: { x: .14, y: .91 } },
        { id: 'G3', gate: 'AND', pins: ['G1', 'G2'], position: { x: .80, y: .13 } },
        { id: 'G4', gate: 'AND', pins: ['G1', 'B'], position: { x: .80, y: .38 } },
        { id: 'G5', gate: 'AND', pins: ['A', 'G2'], position: { x: .80, y: .62 } },
        { id: 'G6', gate: 'AND', pins: ['A', 'B'], position: { x: .80, y: .87 } }
      ],
      out: ['G3', 'G4', 'G5', 'G6'], expected: ['1000', '0100', '0010', '0001']
    },
    eq2: {
      name: '2位相等比较 (XNOR)', inputs: ['A', 'B'], outputs: ['Y'],
      nodes: [{ id: 'G1', gate: 'XNOR', pins: ['A', 'B'], position: { x: .5, y: .5 } }],
      out: ['G1'], expected: ['1', '0', '0', '1']
    }
  };

  const rvPresets = {
    sum: {
      name: '数组求和（遍历内存）',
      regs: { a0: 256, a1: 4, a2: 0, sp: 512 },
      mem: { 256: 5, 260: -2, 264: 9, 268: 3 },
      code: `# a0: 数组首地址(256), a1: 元素个数(4)\n  addi t0, zero, 0\nloop:\n  beq a1, zero, done\n  lw t1, 0(a0)\n  add t0, t0, t1\n  addi a0, a0, 4\n  addi a1, a1, -1\n  jal zero, loop\ndone:\n  mv a0, t0\n  ebreak`
    },
    fib: {
      name: '斐波那契 F(n)',
      regs: { a0: 7, a1: 0, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `# 计算 F(a0)，F(0)=0, F(1)=1\n  addi t0, zero, 0\n  addi t1, zero, 1\n  beqz a0, done\nloop:\n  add t2, t0, t1\n  mv t0, t1\n  mv t1, t2\n  addi a0, a0, -1\n  bnez a0, loop\ndone:\n  mv a0, t0\n  ebreak`
    },
    hazard: {
      name: 'Load-Use 冒险示例',
      regs: { a0: 256, a1: 10, a2: 3, sp: 512 },
      mem: { 256: 12, 260: 8, 264: 0, 268: 0 },
      code: `# 运行后看下方流水线：lw 后紧跟 add 会停 1 拍\n# 试着把第 3 行移到第 1、2 行之间再运行！\n  lw t0, 0(a0)\n  add a1, a1, t0\n  addi a2, a2, 5\n  sw a1, 4(a0)\n  ebreak`
    },
    nested: {
      name: '函数调用与栈保存',
      regs: { a0: 5, a1: 2, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `  jal ra, calc\n  ebreak\n\ncalc:\n  addi sp, sp, -16\n  sw ra, 12(sp)\n  jal ra, twice\n  add a0, a0, a1\n  lw ra, 12(sp)\n  addi sp, sp, 16\n  ret\n\ntwice:\n  add a0, a0, a0\n  ret`
    },
    blank: {
      name: '自定义程序',
      regs: { a0: 0, a1: 0, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `# 支持 RV32I 与 32 位 li/mv/neg/not/beqz/bnez/ret/j\nli a0, 0x12345\naddi a1, a0, 1\nebreak`
    }
  };

  let machine = null, lastError = '', pipeCycle = 999;

  function defaultState() {
    const c = circuitPresets['half-adder'], r = rvPresets.sum;
    return {
      tab: 'circuit',
      layoutVersion: 2,
      circuitPreset: 'half-adder',
      inputs: [...c.inputs],
      outputs: [...c.outputs],
      expected: [...c.expected],
      circuit: { nodes: structuredClone(c.nodes), outputs: [...c.out], input: c.inputs.map(() => 0) },
      rvPreset: 'sum',
      code: r.code,
      regs: { ...r.regs },
      mem: { ...r.mem },
      forwarding: true,
      compareFwd: false
    };
  }

  function getState() {
    const raw = window.sandboxStorage?.get() || {};
    const def = defaultState();
    const state = {
      ...def, ...raw,
      circuit: { ...def.circuit, ...(raw.circuit || {}) },
      regs: { ...def.regs, ...(raw.regs || {}) },
      mem: { ...def.mem, ...(raw.mem || {}) }
    };
    const preset = circuitPresets[raw.circuitPreset];
    if (raw.circuitPreset && raw.layoutVersion !== 2 && preset && state.circuit.nodes?.length) {
      const byId = new Map(preset.nodes.map(n => [n.id, n.position]));
      state.circuit = {
        ...state.circuit,
        nodes: state.circuit.nodes.map(n => byId.has(n.id) ? { ...n, position: { ...byId.get(n.id) } } : n)
      };
      state.layoutVersion = 2;
      window.sandboxStorage?.set(state);
    }
    return state;
  }

  function saveState(patch, refresh = true) {
    const next = { ...getState(), ...patch };
    window.sandboxStorage?.set(next);
    if (refresh) render();
  }

  function virtualLesson(s) {
    const expected = s.expected?.length === 2 ** s.inputs.length
      ? s.expected
      : Array.from({ length: 2 ** s.inputs.length }, () => s.outputs.map(() => '·').join(''));
    return { id: 'sandbox-circuit', type: 'circuit', inputs: s.inputs, outputs: s.outputs, gates: allGates, expected };
  }

  function loadCircuitPreset(key) {
    const parts = window.sandboxStorage?.parts?.() || {};
    if (key === 'my-adder' && parts['full-adder']) {
      const p = parts['full-adder'], inputs = ['A', 'B', 'Cin'], outputs = ['Sum', 'Cout'];
      saveState({
        circuitPreset: 'full-adder', inputs, outputs, expected: circuitPresets['full-adder'].expected,
        circuit: { nodes: structuredClone(p.nodes), outputs: [...p.outputs], input: [0, 0, 0] }
      });
      return;
    }
    if (key === 'my-mux' && parts.mux) {
      const p = parts.mux, inputs = ['A', 'B', 'S'], outputs = ['Y'];
      saveState({
        circuitPreset: 'mux', inputs, outputs, expected: circuitPresets.mux.expected,
        circuit: { nodes: structuredClone(p.nodes), outputs: [...p.outputs], input: [0, 0, 0] }
      });
      return;
    }
    const p = circuitPresets[key] || circuitPresets.blank;
    saveState({
      circuitPreset: key,
      inputs: [...p.inputs],
      outputs: [...p.outputs],
      expected: p.expected ? [...p.expected] : null,
      circuit: { nodes: structuredClone(p.nodes), outputs: [...p.out], input: p.inputs.map(() => 0) }
    });
  }

  function setIO(kind, count) {
    const s = getState(), n = Math.max(1, Math.min(4, Number(count)));
    if (kind === 'in') {
      const inputs = inNames.slice(0, n);
      const valid = new Set([...inputs, ...(s.circuit.nodes || []).map(x => x.id)]);
      const nodes = (s.circuit.nodes || []).map(x => ({ ...x, pins: x.pins.map(p => valid.has(p) ? p : '') }));
      const outputs = (s.circuit.outputs || []).map(p => valid.has(p) ? p : '');
      const input = inputs.map((_, i) => s.circuit.input?.[i] ?? 0);
      saveState({ circuitPreset: 'custom', expected: null, inputs, circuit: { ...s.circuit, nodes, outputs, input } });
    } else {
      const outputs = outNames(n);
      const out = Array.from({ length: n }, (_, i) => s.circuit.outputs?.[i] ?? '');
      saveState({ circuitPreset: 'custom', expected: null, outputs, circuit: { ...s.circuit, outputs: out } });
    }
  }

  function loadRvPreset(key) {
    const p = rvPresets[key] || rvPresets.sum;
    machine = null; lastError = ''; pipeCycle = 999;
    saveState({ rvPreset: key, code: p.code, regs: { ...p.regs }, mem: { ...p.mem } });
  }

  function boot(s) {
    const prog = RV.assemble(s.code);
    if (!prog.length) throw Error('先输入至少一条 RISC-V 指令。');
    const hw = window.sandboxStorage?.hardware?.() || RV.defaultHardware;
    return RV.machine(prog, { regs: s.regs, mem: s.mem }, hw);
  }

  function exec(all) {
    const s = getState();
    try {
      if (!machine || machine.done) machine = boot(s);
      lastError = '';
      if (all) RV.run(machine); else RV.step(machine);
      pipeCycle = 999;
    } catch (e) { lastError = e.message; }
    render();
  }

  function resetRv() { machine = null; lastError = ''; pipeCycle = 999; render(); }

  function editCode(value) {
    machine = null; lastError = '';
    saveState({ code: value }, false);
    const editor = document.getElementById('code');
    const host = document.getElementById('rv-live');
    if (editor && host) host.innerHTML = rvLiveHtml(getState());
  }

  function editorKey(e) {
    const el = e.target;
    if (e.key === 'Tab') {
      e.preventDefault();
      el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end');
      editCode(el.value);
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); exec(true); }
    else if (e.shiftKey && e.key === 'Enter') { e.preventDefault(); exec(false); }
  }

  function updateInit(kind, key, val) {
    const s = getState(), n = Number(val);
    if (!Number.isSafeInteger(n)) return;
    machine = null; lastError = '';
    if (kind === 'reg') saveState({ regs: { ...s.regs, [key]: n | 0 } });
    else saveState({ mem: { ...s.mem, [key]: n | 0 } });
  }

  function rvLiveHtml(s) {
    const m = machine, trace = m?.trace || [], last = trace.at(-1);
    const parts = window.sandboxStorage?.parts?.() || {};
    const hwBadge = (parts['full-adder'] ? '全加器: 你的电路' : '全加器: 内置') + ' · ' + (parts.mux ? '选择器: 你的电路' : '选择器: 内置');
    const activeRegs = new Set([0, 1, 2, 5, 6, 7, 10, 11, 12, ...trace.map(t => t.rd).filter(v => v !== null)]);
    if (m) for (let i = 0; i < 32; i++) if (m.regs[i] !== 0) activeRegs.add(i);

    const regsHtml = [...activeRegs].sort((a, b) => a - b).map(i => {
      const val = m ? m.regs[i] : (s.regs[RV.aliases[i]] ?? 0);
      const changed = last && last.rd === i && i !== 0;
      return '<span class="' + (changed ? 'reg-hit' : '') + '">x' + i + ' <small>' + RV.aliases[i] + '</small><b>' + val + '</b></span>';
    }).join('');

    const memAddrs = Object.keys(s.mem).sort((a, b) => +a - +b);
    const memHtml = memAddrs.map(k => {
      const w = m ? m.mem.getInt32(+k, true) : (s.mem[k] ?? 0);
      return '<span>[' + k + '] = ' + w + ' <small>(' + RV.hex(w) + ')</small></span>';
    }).join('');

    const listHtml = m ? '<div class="inslist">' + m.program.map(e =>
      '<div class="' + (e.pc === m.pc ? 'here' : '') + '"><span>' + RV.hex(e.pc) + '</span> <span>' + RV.hex(e.word) + '</span> <b>' + h(e.text) + '</b></div>'
    ).join('') + '</div>' : '';

    let pipeHtml = '';
    if (trace.length) {
      const conv = pipelineModel.traceToInstructions(trace, 16, true);
      if (conv.message) {
        pipeHtml = '<p class="sim-caption">' + h(conv.message) + '</p>';
      } else {
        const fwdRes = pipelineModel.schedule(conv.instructions, { forwarding: true });
        const rawRes = pipelineModel.schedule(conv.instructions, { forwarding: false });
        const main = s.forwarding ? fwdRes : rawRes;
        const limit = Math.max(main.cycles, s.compareFwd ? rawRes.cycles : 0);
        const shown = Math.min(Math.max(1, pipeCycle), limit);
        const controls = '<div class="sim-buttons">' +
          '<button type="button" class="btn" onclick="Sandbox.pipeStep(' + (shown - 1) + ')"' + (shown <= 1 ? ' disabled' : '') + '>上一拍</button>' +
          '<button type="button" class="btn primary" onclick="Sandbox.pipeStep(' + (shown + 1) + ')"' + (shown >= limit ? ' disabled' : '') + '>下一拍</button>' +
          '<button type="button" class="btn" onclick="Sandbox.pipeStep(' + (shown >= limit ? 1 : 999) + ')">' + (shown >= limit ? '回到开头' : '显示全部') + '</button>' +
          '<button type="button" class="btn" aria-pressed="' + s.forwarding + '" onclick="Sandbox.toggleFwd()">' + (s.forwarding ? '转发：开启' : '转发：关闭') + '</button>' +
          '<button type="button" class="btn" aria-pressed="' + s.compareFwd + '" onclick="Sandbox.toggleCompare()">对比有/无转发</button></div>';
        const diff = rawRes.cycles - fwdRes.cycles;
        const summary = s.compareFwd
          ? '<p class="sim-caption">开启转发：<strong>' + fwdRes.cycles + ' 拍</strong>（停顿 ' + fwdRes.stalls + '，CPI ' + fwdRes.cpi.toFixed(2) + '）｜关闭转发：<strong>' + rawRes.cycles + ' 拍</strong>（停顿 ' + rawRes.stalls + '，CPI ' + rawRes.cpi.toFixed(2) + '）｜转发节省 <strong>' + diff + ' 拍</strong></p>'
          : '<p class="sim-caption">统计已执行序列前 ' + conv.instructions.length + ' 条动态指令（共 ' + conv.length + ' 条）。分支冲刷 ' + main.flushes + ' 次，停顿 ' + main.stalls + ' 拍。</p>';
        pipeHtml = '<div class="sim-lab sandbox-pipe"><h3>实时五级流水线时间表</h3>' + controls + summary +
          pipelineModel.renderTimeline(main, s.forwarding ? '开启转发' : '关闭转发', shown) +
          (s.compareFwd ? pipelineModel.renderTimeline(rawRes, '对照：关闭转发', shown) : '') + '</div>';
      }
    }

    return (lastError ? '<p class="feedback error" role="alert">' + h(lastError) + '</p>' : '') +
      '<div class="regboard"><div class="bench-top"><span>处理器状态 · ' + hwBadge + '</span><span>' + (m ? (m.done ? '已停机' : '下一条 PC ' + RV.hex(m.pc)) : '等待执行') + '</span></div>' +
      '<div class="regs">' + regsHtml + '</div><div class="memory sandbox-mem">' + memHtml + '</div>' +
      '<div class="board-foot">' + (last ? '最近执行　' + h(last.text) + '　·　' + h(last.note) : '点击单步或运行，将在下方同步生成五级流水线分析。') + '</div></div>' +
      listHtml + (m ? '<details><summary>查看全部 32 个寄存器</summary><pre>' + Array.from(m.regs, (v, i) => 'x' + i + ' (' + RV.aliases[i] + ') = ' + v + '　' + RV.hex(v)).join('\n') + '</pre></details>' : '') +
      pipeHtml;
  }

  function renderCircuit(s) {
    const parts = window.sandboxStorage?.parts?.() || {};
    const vl = virtualLesson(s);
    const presetButtons = Object.entries(circuitPresets).map(([k, p]) =>
      '<button type="button" class="btn' + (s.circuitPreset === k ? ' primary' : '') + '" onclick="Sandbox.loadCircuit(\'' + k + '\')">' + h(p.name) + '</button>'
    ).join('') +
      (parts['full-adder'] ? '<button type="button" class="btn" onclick="Sandbox.loadCircuit(\'my-adder\')">载入我接的全加器</button>' : '') +
      (parts.mux ? '<button type="button" class="btn" onclick="Sandbox.loadCircuit(\'my-mux\')">载入我接的选择器</button>' : '');

    let matchPill = '';
    if (s.expected) {
      const ok = Logic.truth(vl, s.circuit).every((v, i) => v === s.expected[i]);
      matchPill = '<span class="sandbox-status ' + (ok ? 'ok' : '') + '">' + (ok ? '✓ 已匹配预设真值表' : '正在验证预设真值表') + '</span>';
    }

    const ioBar = '<div class="sandbox-controls"><div class="sandbox-group"><span>预设电路</span><div class="sim-buttons">' + presetButtons + '</div></div>' +
      '<div class="sandbox-group row"><div><label>输入开关 <select onchange="Sandbox.setIO(\'in\',this.value)">' + [1, 2, 3, 4].map(n => '<option value="' + n + '"' + (s.inputs.length === n ? ' selected' : '') + '>' + n + ' 路</option>').join('') + '</select></label> ' +
      '<label>输出指示灯 <select onchange="Sandbox.setIO(\'out\',this.value)">' + [1, 2, 3, 4].map(n => '<option value="' + n + '"' + (s.outputs.length === n ? ' selected' : '') + '>' + n + ' 盏</option>').join('') + '</select></label></div>' + matchPill + '</div></div>';

    return ioBar + '<section class="work"><div class="workbar"><span class="instrument"></span><h2>数字电路自由画布</h2><span class="labtype">7 种逻辑门 · 实时真值表</span></div><div id="bench">' +
      Wiring.circuit(vl, s.circuit) + '</div></section>';
  }

  function renderRv(s) {
    const presets = Object.entries(rvPresets).map(([k, p]) =>
      '<button type="button" class="btn' + (s.rvPreset === k ? ' primary' : '') + '" onclick="Sandbox.loadRv(\'' + k + '\')">' + h(p.name) + '</button>'
    ).join('');
    const initInputs = ['a0', 'a1', 'a2', 'sp'].map(r =>
      '<label>' + r + '<input type="number" step="1" value="' + (s.regs[r] ?? 0) + '" onchange="Sandbox.setInit(\'reg\',\'' + r + '\',this.value)"></label>'
    ).join('') + Object.keys(s.mem).sort((a, b) => +a - +b).map(addr =>
      '<label>内存[' + addr + ']<input type="number" step="1" value="' + (s.mem[addr] ?? 0) + '" onchange="Sandbox.setInit(\'mem\',\'' + addr + '\',this.value)"></label>'
    ).join('');

    return '<div class="sandbox-controls"><div class="sandbox-group"><span>示例程序</span><div class="sim-buttons">' + presets + '</div></div>' +
      '<div class="sandbox-group"><span>初始寄存器与数据内存</span><div class="sandbox-init">' + initInputs + '</div></div></div>' +
      '<section class="work"><div class="workbar"><span class="instrument"></span><h2>RV32I 汇编与五级流水线联动</h2><span class="labtype">程序与微架构实时联动</span></div><div id="bench">' +
      '<label class="editorlabel" for="code">汇编编辑器 <span>RV32I · Ctrl+Enter 运行 · Shift+Enter 单步</span></label>' +
      '<textarea id="code" spellcheck="false" autocapitalize="off" onkeydown="Sandbox.editorKey(event)" oninput="Sandbox.editCode(this.value)">' + h(s.code) + '</textarea>' +
      '<div class="tools"><button type="button" class="btn" onclick="Sandbox.exec(false)">单步执行</button>' +
      '<button type="button" class="btn primary" onclick="Sandbox.exec(true)">运行并分析流水线</button>' +
      '<button type="button" class="btn" onclick="Sandbox.resetRv()">回到开头</button></div>' +
      '<div id="rv-live">' + rvLiveHtml(s) + '</div></div></section>';
  }

  function render() {
    const app = document.getElementById('app');
    if (!app) return;
    const s = getState();
    Wiring.unmount();
    app.innerHTML = '<div class="wrap sandbox-page"><div class="sandbox-head"><div><a class="back" href="#map">← 学习地图</a><h1>自由实验沙盒</h1><p>不受关卡限制，自由搭建多路组合电路或编写 RV32I 程序并实时观察五级流水线冒险与转发效果。</p></div>' +
      '<div class="sandbox-tabs" role="tablist"><button type="button" class="btn' + (s.tab === 'circuit' ? ' primary' : '') + '" role="tab" aria-selected="' + (s.tab === 'circuit') + '" onclick="Sandbox.setTab(\'circuit\')">数字电路画布</button>' +
      '<button type="button" class="btn' + (s.tab === 'rv' ? ' primary' : '') + '" role="tab" aria-selected="' + (s.tab === 'rv') + '" onclick="Sandbox.setTab(\'rv\')">RISC-V + 流水线</button></div></div>' +
      (s.tab === 'circuit' ? renderCircuit(s) : renderRv(s)) + '</div>';

    if (s.tab === 'circuit') {
      const vl = virtualLesson(s);
      Wiring.mount(vl, s.circuit, {
        save: patch => saveState({ circuit: { ...getState().circuit, ...patch } })
      });
    }
  }

  window.Sandbox = {
    render,
    setTab: tab => saveState({ tab }),
    loadCircuit: loadCircuitPreset,
    setIO,
    loadRv: loadRvPreset,
    setInit: updateInit,
    editCode,
    editorKey,
    exec,
    resetRv,
    pipeStep: c => { pipeCycle = Math.max(1, c); render(); },
    toggleFwd: () => saveState({ forwarding: !getState().forwarding }),
    toggleCompare: () => saveState({ compareFwd: !getState().compareFwd }),
    presets: { circuit: circuitPresets, rv: rvPresets }
  };
})();
