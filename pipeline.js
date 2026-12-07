(() => {
  "use strict";

  const stages = ["IF", "ID", "EX", "MEM", "WB"];
  const loads = new Set(["lb", "lbu", "lh", "lhu", "lw"]);
  const branches = new Set(["beq", "bne", "blt", "bge", "bltu", "bgeu"]);
  const jumps = new Set(["j", "jal", "jalr", "ret"]);
  const simpleOps = new Set([
    "add", "sub", "and", "or", "xor", "sll", "srl", "sra", "slt", "sltu",
    "addi", "andi", "ori", "xori", "slli", "srli", "srai", "slti", "sltiu",
    "sb", "sh", "sw", "lui", "auipc", "li", "mv", "nop", "neg", "not",
  ]);

  function instruction(op, text, rd = null, rs1 = null, rs2 = null, taken = false) {
    return { op, text, rd, rs1, rs2, taken };
  }

  function schedule(instructions, { forwarding = true, branchPenalty = true } = {}) {
    const rows = instructions.map((inst, index) => ({ ...inst, index, marks: [] }));
    const events = [];
    let slots = Array(stages.length).fill(null);
    let next = 0;
    let wrongPath = false;
    let stalls = 0;
    let flushes = 0;
    let cycle = 0;

    function fetch() {
      if (wrongPath) {
        const ghost = { text: "顺序路候选", ghost: true, marks: [] };
        rows.push(ghost);
        return ghost;
      }
      if (next >= instructions.length) return null;
      const inst = rows[next++];
      wrongPath = branchPenalty && (inst.taken === true || jumps.has(inst.op));
      return inst;
    }

    slots[0] = fetch();
    while (slots.some(Boolean)) {
      cycle += 1;
      const [currentIF, currentID, currentEX, currentMEM, currentWB] = slots;
      const resolveBranch = currentEX && !currentEX.ghost &&
        branchPenalty && (currentEX.taken === true || jumps.has(currentEX.op));
      const sources = [currentID?.rs1, currentID?.rs2].filter(reg =>
        reg != null && reg !== 0 && reg !== "x0" && reg !== "zero");
      const dependencies = [...new Set(sources)].flatMap(reg => {
        const writer = [currentEX, currentMEM, currentWB].find(candidate => candidate?.rd === reg);
        return writer ? [{ reg, writer }] : [];
      });
      const waiting = resolveBranch ? [] : dependencies.filter(({ writer }) => {
        if (!forwarding) return writer !== currentWB;
        return writer === currentEX && loads.has(writer.op);
      });

      slots.forEach((inst, stage) => {
        if (!inst) return;
        let label = stages[stage];
        if (resolveBranch && stage < 2) label += "×";
        else if (waiting.length && stage < 2) label += "停";
        inst.marks[cycle - 1] = label;
      });

      if (resolveBranch) {
        events.push("第 " + cycle + " 拍 · EX 确认跳转，清除 IF、ID 中的顺序路径。");
        flushes += 1;
        wrongPath = false;
        slots = [fetch(), null, null, currentEX, currentMEM];
      } else if (waiting.length) {
        const names = waiting.map(({ reg }) => displayRegister(reg)).join("、");
        events.push("第 " + cycle + " 拍 · ID 等待 " + names + "，IF 保持，EX 下一拍空出。");
        stalls += 1;
        slots = [currentIF, currentID, null, currentEX, currentMEM];
      } else {
        const bypassed = dependencies.filter(({ writer }) => forwarding && writer !== currentWB);
        if (bypassed.length) {
          const paths = bypassed.map(({ reg, writer }) =>
            (writer === currentEX ? "EX" : "MEM") + " → 下一拍 EX 的 " + displayRegister(reg));
          events.push("第 " + cycle + " 拍 · 安排转发 " + paths.join("、") + "。");
        }
        slots = [fetch(), currentIF, currentID, currentEX, currentMEM];
      }
    }

    return {
      rows: rows.filter(row => row.marks.length).sort((a, b) =>
        a.marks.findIndex(Boolean) - b.marks.findIndex(Boolean)),
      events, cycles: cycle, stalls, flushes,
      cpi: instructions.length ? cycle / instructions.length : 0,
    };
  }

  function cacheAccesses(addresses, { blockSize = 8, sets = 2, hitTime = 1, penalty = 5 } = {}) {
    const lines = Array(sets).fill(null);
    let cycles = 0;
    const steps = addresses.map(address => {
      const block = Math.floor(address / blockSize);
      const set = block % sets;
      const tag = Math.floor(block / sets);
      const offset = address % blockSize;
      const previousTag = lines[set];
      const hit = previousTag === tag;
      lines[set] = tag;
      const cost = hitTime + (hit ? 0 : penalty);
      cycles += cost;
      return { address, block, set, tag, offset, previousTag, hit, cost, cycles, lines: [...lines] };
    });
    const hits = steps.filter(step => step.hit).length;
    return { steps, hits, misses: steps.length - hits, cycles, amat: steps.length ? cycles / steps.length : 0 };
  }

  const independent = [
    instruction("addi", "addi x1, x0, 3", 1, 0),
    instruction("addi", "addi x2, x0, 5", 2, 0),
    instruction("xor", "xor x5, x3, x4", 5, 3, 4),
  ];
  const algebra = [
    instruction("add", "add x3, x1, x2", 3, 1, 2),
    instruction("sub", "sub x4, x3, x2", 4, 3, 2),
    instruction("addi", "addi x7, x0, 1", 7, 0),
  ];
  const readAndUse = [
    instruction("lw", "lw x3, 0(x1)", 3, 1),
    instruction("add", "add x4, x3, x2", 4, 3, 2),
    instruction("addi", "addi x7, x0, 1", 7, 0),
  ];
  const rescheduled = [readAndUse[0], readAndUse[2], readAndUse[1]];
  const takenBranch = [
    instruction("beq", "beq x1, x1, target", null, 1, 1, true),
    instruction("addi", "target: addi x2, x0, 7", 2, 0),
    instruction("addi", "addi x4, x0, 1", 4, 0),
  ];

  const lessons = [
    {
      id: "pipe-stages", chapter: "pipeline", type: "pipeline-lab", title: "谁和谁在同一拍",
      goal: "逐拍观察三条独立指令，找出第三拍正在 EX 的指令。",
      lesson: "五级分别是取指 IF、译码 ID、执行 EX、访存 MEM、写回 WB。第一条指令要五拍才走完，从第二拍起就可以重叠处理下一条。",
      bridge: "对应 B4「指令流水线」。本关使用同拍写回可读的顺序单发模型。",
      hints: ["先点两次下一拍。", "第三拍时前三段都有指令。", "第一条第 1 拍取指、第 2 拍译码、第 3 拍执行。"],
      code: independent, question: "第 3 拍，哪条指令位于 EX？", choices: ["第 1 条", "第 2 条", "第 3 条"], metric: "ex",
    },
    {
      id: "pipe-raw", chapter: "pipeline", type: "pipeline-lab", title: "等寄存器写回",
      goal: "关闭转发，逐拍统计 RAW 数据依赖造成的停顿。",
      lesson: "第二条要读第一条刚算的 x3，这种先写后读依赖称为 RAW。关闭转发时，ID 最早只能在生产者 WB 的同一拍取到新值。",
      bridge: "对应 B4「数据冒险」。观察被挡住的 ID，以及 EX 下一拍的空位。",
      hints: ["观察第 3 至第 5 拍。", "找第二行的 ID停，IF停表示前端跟着等待。", "第 3、4 拍等待 x3，第 5 拍可以从寄存器读。"],
      code: algebra, forwarding: false, question: "出现了几个数据停顿周期？", metric: "stalls",
    },
    {
      id: "pipe-forward", chapter: "pipeline", type: "pipeline-lab", title: "提前把结果递过去",
      goal: "打开转发，比较同一程序节省的周期数。",
      lesson: "ALU 在 EX 末尾已经得到结果。开启转发后，下一条指令在下一拍进入 EX 时可直接使用这个值。",
      bridge: "对应 B4「减少数据冒险的阻塞」。本实验把可用结果直接接到下一拍的 EX。",
      hints: ["两张时间表使用同一组指令。", "先找关闭转发时的 ID停，再看开启转发时的同一位置。", "用关闭转发的总周期减去打开转发的总周期。"],
      code: algebra, compare: algebra, forwarding: false, compareForwarding: true,
      labels: ["关闭转发", "开启转发"], question: "开启转发节省几个周期？", metric: "saved",
    },
    {
      id: "pipe-load", chapter: "pipeline", type: "pipeline-lab", title: "取数据还来不及",
      goal: "开启转发，查看 lw 紧挨使用者时还要等几拍。",
      lesson: "lw 的 EX 只算地址。数据要等到 MEM 末尾才可转发，紧随其后的使用者可能提前到达 ID。",
      bridge: "对应 B4 的 load-use 冒险。本实验假定 MEM 访问固定用一拍。",
      hints: ["第 3 拍观察 lw 和 add 各在哪个阶段。", "就算开启转发，lw 在 EX 阶段还没有拿到数据。", "第 4 拍的 MEM 结束后，add 可以在第 5 拍进入 EX。"],
      code: readAndUse, question: "开启转发后还停顿几个周期？", metric: "stalls",
    },
    {
      id: "pipe-branch", chapter: "pipeline", type: "pipeline-lab", title: "分支走错怎么办",
      goal: "观察跳转指令决定改变 PC 时，被冲刷的阶段。",
      lesson: "默认沿顺序路径取指，分支到 EX 末尾才确认是否跳转。确认跳转时，丢掉错误路径中的候选指令，下一拍从目标地址重新取指。",
      bridge: "对应 B4「控制冒险」。表中顺序路候选只演示占用位置，冲刷后没有写回。",
      hints: ["第 3 拍分支到了 EX。", "× 代表这条顺序路径指令的效果被取消。", "分支比两条顺序路候选更早进入流水线，它们已分别到达 ID 和 IF。"],
      code: takenBranch, question: "分支确认跳转时，清除哪两个阶段中的候选指令？",
      choices: ["IF 与 ID", "ID 与 EX", "MEM 与 WB"], metric: "flushed",
    },
    {
      id: "pipe-reorder", chapter: "pipeline", type: "pipeline-lab", title: "同样的结果，更少的等待",
      goal: "比较两种等价指令顺序，选出停顿更少、CPI 更低的版本，并填写该版本的总周期。",
      lesson: "用一条与 lw、add 都无依赖的 addi 填进空档。程序使用它们的最终寄存器值，假定内存访问成功且片段没有外界介入。",
      bridge: "对应 B4「指令之间的顺序关系」和 B3 性能公式。可用同一个模型分析汇编实验中成功运行的指令。",
      hints: ["可以移动的指令写 x7，两条其他指令都不用 x7。", "把它放在 lw 与 add 之间，观察第 4 拍。", "先数 ID停，再把最后一条 WB 的拍数除以 3。"],
      code: readAndUse, compare: rescheduled, labels: ["原顺序", "重排后"], metric: "reorder",
      question: "哪种顺序的 CPI 更低？", followUp: "填写所选顺序的总周期数",
    },
    {
      id: "cache-local", chapter: "perf", type: "cache-lab", title: "一次装入一整块",
      goal: "逐次访问四个地址，观察同一块内的重复利用，统计访问总周期。",
      lesson: "直接映射缓存每组只有一个位置。首次请求装入整个块，因此同一块内另一个地址也可能随后命中。",
      bridge: "对应 B3「简易指令缓存」的地址拆分和空间局部性。",
      hints: ["先访问一项，观察这一项的块号和组号。", "0x00 与 0x04 属于同一个块。", "把每行的访问耗时相加；命中 1 拍，缺失 6 拍。"],
      addresses: [0x00, 0x04, 0x08, 0x0c], question: "这四次访问总共用几拍？", metric: "cycles",
    },
    {
      id: "cache-conflict", chapter: "perf", type: "cache-lab", title: "两个块抢同一组",
      goal: "先访问每个地址，再切换组数，选出此序列命中率更高的设计。",
      lesson: "两个不同块如果映射进同一组，后访问者会把先访问者替换掉。增加组数会改变组索引，也可能提高存储开销。",
      bridge: "对应 B3「降低 Conflict miss」与平均访问时间 AMAT。",
      hints: ["先观察两组时块 0、块 2 的组号。", "将组数改为四，重新访问全部地址。", "四组时前两次各装入一块，后两次可以命中。"],
      addresses: [0x00, 0x10, 0x00, 0x14], setOptions: [2, 4],
      question: "哪种设计在这个访问序列中命中率更高？", metric: "bestSet",
    },
    {
      id: "perf-period", chapter: "perf", type: "clock-lab", title: "周期少就一定快吗",
      goal: "比较两种电路在相同程序上的完成时间，选择更快的设计。",
      lesson: "总时间等于动态指令数乘 CPI 再乘时钟周期。这里的周期取各段组合延迟中的最大值，再加 0.1 ns 段间寄存器开销。",
      bridge: "对应 B2 的时序主题与 B3「性能公式和优化方向」。段延迟是练习用参数。",
      hints: ["两种电路执行的是同一组三条指令。", "观察两种电路各自最慢的一段，再加 0.1 ns。", "打开转发虽然节省两拍，但它的 EX 路径变长。"],
      question: "哪种设计运行完这三条指令的用时更短？",
    },
  ];
  const escape = value => String(value).replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  const displayRegister = reg => typeof reg === "number" ? "x" + reg : reg;
  const hex = number => "0x" + number.toString(16).padStart(2, "0");
  const decimal = number => number.toFixed(2);
  const normalization = value => {
    if (typeof value === "string" && /^x\d+$/.test(value)) return Number(value.slice(1));
    return value ?? null;
  };

  function traceToInstructions(trace, maxCount = 12, stopOnDone = true) {
    if (!Array.isArray(trace) || !trace.length) {
      return { message: "请先运行程序生成执行轨迹，再查看流水线排程。" };
    }
    const hasStop = stopOnDone ? (trace.at(-1)?.op?.toLowerCase() === "ebreak") : false;
    const length = trace.length - Number(hasStop);
    if (!length) return { message: "这次程序直接停止，没有可安排进流水线的指令。" };
    const prefix = trace.slice(0, Math.min(maxCount, length));
    const instructions = [];
    for (const entry of prefix) {
      const op = String(entry.op).toLowerCase();
      if (![simpleOps, loads, branches, jumps].some(group => group.has(op))) {
        return { message: "第 " + (instructions.length + 1) + " 条 " + op +
          " 超出单拍模型范围。可分析整数运算、普通访存、分支及跳转。" };
      }
      const nextPC = trace[instructions.length + 1]?.pc;
      const knownPCs = Number.isFinite(entry.pc) && Number.isFinite(nextPC);
      const taken = branches.has(op) && (typeof entry.taken === "boolean" ? entry.taken : knownPCs && nextPC !== entry.pc + 4);
      instructions.push(instruction(
        op, entry.text || op, normalization(entry.rd), normalization(entry.rs1),
        normalization(entry.rs2), taken,
      ));
    }
    return { instructions, length, hasStop };
  }

  function traceExample() {
    const trace = window.lastRVTrace;
    if (!Array.isArray(trace) || !trace.length) {
      return { message: "请先去汇编实验，成功运行一次程序，然后回来分析。" };
    }
    const hasStop = window.lastRVTraceInfo?.hasStop ?? (trace.at(-1).op.toLowerCase() === "ebreak");
    const length = window.lastRVTraceInfo?.length ?? (trace.length - Number(hasStop));
    const converted = traceToInstructions(trace, 12, true);
    return converted.message ? converted : { ...converted, length, hasStop };
  }

  function lessonSchedules(lesson) {
    const main = schedule(lesson.code, { forwarding: lesson.forwarding ?? true });
    const other = lesson.compare
      ? schedule(lesson.compare, { forwarding: lesson.compareForwarding ?? true })
      : null;
    return [main, other];
  }

  function button(label, patch, { selected, disabled = false, primary = false } = {}) {
    const state = selected == null ? "" : ' aria-pressed="' + selected + '"';
    return '<button type="button" class="btn' + (primary || selected ? " primary" : "") +
      '"' + state + (disabled ? " disabled" : "") +
      ' onclick="window.setLabDraft(' + escape(JSON.stringify(patch)) + ')">' +
      escape(label) + '</button>';
  }

  function choiceButtons(options, selected, key = "answer") {
    return '<div class="sim-buttons" role="group">' +
      options.map(option =>
        button(option, { [key]: option }, { selected: option === selected }),
      ).join("") + '</div>';
  }

  function timeline(result, title, shown) {
    return '<div class="sim-panel"><div class="sim-title"><strong>' + escape(title) +
      '</strong><span class="sim-caption">' + (shown >= result.cycles
        ? result.cycles + ' 拍　·　停顿 ' + result.stalls + ' 拍　·　CPI ' + decimal(result.cpi)
        : '第 ' + shown + ' / ' + result.cycles + ' 拍') +
      '</span></div><div class="sim-scroll" tabindex="0" aria-label="流水线时间表，可横向滚动">' +
      '<table class="sim-timeline"><thead><tr><th scope="col">指令</th>' +
      Array.from({ length: result.cycles }, (_, index) =>
        '<th scope="col"' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' +
        (index + 1) + '</th>',
      ).join("") + '</tr></thead><tbody>' +
      result.rows.filter(row => !row.ghost || row.marks.findIndex(Boolean) < shown).map(row =>
        '<tr><th scope="row"><code>' + escape(row.text) + '</code></th>' +
        Array.from({ length: result.cycles }, (_, index) => {
          const mark = index < shown ? row.marks[index] : "";
          const color = mark?.includes("停") ? "hold" : mark?.includes("×") ? "flush" : mark;
          return '<td' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' +
            (mark ? '<span class="sim-stage ' + color + '">' + mark + '</span>' : '·') + '</td>';
        }).join("") + '</tr>',
      ).join("") + '</tbody></table></div>' +
      '<p class="sim-caption">' + escape(result.events.find(event =>
        event.startsWith("第 " + shown + " 拍"),
      ) || (shown > result.cycles ? "此序列已完成。" : "本拍没有停顿或冲刷。")) + '</p></div>';
  }

  function cycleControls(shown, limit, key) {
    return '<div class="sim-buttons">' +
      button("上一拍", { [key]: shown - 1 }, { disabled: shown <= 1 }) +
      button("下一拍", { [key]: shown + 1 }, { disabled: shown >= limit, primary: true }) +
      button(shown === limit ? "回到开头" : "显示全部", { [key]: shown === limit ? 1 : limit }) + '</div>';
  }

  function renderPipeline(lesson, draft) {
    const [main, other] = lessonSchedules(lesson);
    const limit = Math.max(main.cycles, other?.cycles ?? 0);
    const shown = Math.min(draft.cycle ?? 1, limit);
    let html = '<details class="sim-model"><summary>本实验的流水线规则</summary>' +
      '<p>顺序单发，每级一拍，取指与数据访存可同时进行。WB 写寄存器的同一拍 ID 可读新值。' +
      '开启转发时，EX 末得到计算结果，MEM 末得到加载值，下一拍 EX 可用。' +
      '为方便比较，每条指令都走完五级，只有需要更新寄存器的指令在 WB 写回。' +
      '停表示阶段保持，× 表示冲刷。CPI 用片段总周期数除以已完成指令数，包含流水线的填充与排空。</p></details>' +
      cycleControls(shown, limit, "cycle") + timeline(main, lesson.labels?.[0] ||
        (lesson.forwarding === false ? "关闭转发" : "开启转发"), shown);
    if (other) html += timeline(other, lesson.labels[1], shown);

    const answers = lesson.choices ?? (lesson.metric === "reorder" ? lesson.labels : [0, 1, 2, 3, 4]);
    html += '<p class="sim-question">' + escape(lesson.question) + '</p>' +
      choiceButtons(answers, draft.answer);
    if (lesson.followUp) {
      html += '<p class="sim-question">' + escape(lesson.followUp) + '</p>' +
        choiceButtons([6, 7, 8, 9, 10], draft.extra, "extra");
    }
    if (lesson.metric === "reorder") {
      html += '<div class="sim-analysis">' + button("分析我运行的程序", { analyze: true, traceCycle: 1 }) + '</div>';
      if (draft.analyze) {
        const example = traceExample();
        if (example.message) {
          html += '<p class="sim-caption">' + escape(example.message) + '</p>';
        } else {
          const result = schedule(example.instructions);
          const traceShown = Math.min(draft.traceCycle ?? 1, result.cycles);
          html += '<p class="sim-caption">取最近一次成功运行的前 ' +
            example.instructions.length + ' 条动态指令，全程 ' + example.length +
            ' 条。下方指标统计这段样本，按开启转发、顺序取指模拟。' +
            (example.hasStop ? '结尾的 ebreak 是停止标记，样本在此之前结束。' : '') + '</p>' +
            cycleControls(traceShown, result.cycles, "traceCycle") +
            timeline(result, "我的汇编程序", traceShown);
        }
      }
    }
    return html;
  }

  function renderCache(lesson, draft) {
    const sets = draft.sets ?? 2;
    const result = cacheAccesses(lesson.addresses, { sets });
    const shown = draft.access ?? 0;
    const steps = result.steps.slice(0, shown);
    const current = steps.at(-1);
    const lines = current?.lines ?? Array(sets).fill(null);
    const heading = ["地址", "块号", "组", "标记", "偏移", "结果", "耗时", "累计"];
    const accessCards = lesson.addresses.map((addr, index) =>
      '<code' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' + hex(addr) + '</code>',
    ).join("");
    const cacheControls = lesson.setOptions?.map(option => button(option + " 组", {
      sets: option, access: 0,
    }, { selected: option === sets })).join("") ?? "";
    return '<p class="sim-caption">初始缓存为空，每块 8 字节，每组一个位置。命中用 1 拍，缺失另加 5 拍。' +
      '块号 = 地址整除 8，组号 = 块号对组数取余，标记 = 块号整除组数。</p>' +
      '<div class="sim-buttons">' + cacheControls + '</div>' +
      '<div class="sim-title"><strong>访问顺序</strong><div class="sim-addresses">' + accessCards + '</div></div>' +
      '<div class="sim-buttons">' + button("下一次访问", { access: shown + 1 }, {
        disabled: shown >= result.steps.length, primary: true,
      }) + button("清空并重来", { access: 0 }, { disabled: !shown }) + '</div>' +
      '<div class="sim-cache">' + lines.map((tag, index) =>
        '<div class="sim-slot"><strong>组 ' + index + '</strong><span>' +
        (tag === null ? "空" : "标记 " + tag) + '</span></div>',
      ).join("") + '</div>' +
      '<div class="sim-scroll" tabindex="0" aria-label="缓存访问记录，可横向滚动"><table class="sim-table"><thead><tr>' +
      heading.map(label => '<th scope="col">' + label + '</th>').join("") + '</tr></thead><tbody>' +
      (steps.length ? steps.map(item =>
        '<tr>' + [
          hex(item.address), item.block, item.set, item.tag, item.offset,
          item.hit ? "命中" : item.previousTag === null ? "缺失 · 装入" : "缺失 · 替换",
          item.cost + " 拍", item.cycles + " 拍",
        ].map(value => '<td>' + value + '</td>').join("") + '</tr>',
      ).join("") : '<tr><td colspan="8">点「下一次访问」取第一个地址。</td></tr>') +
      '</tbody></table></div>' +
      (current ? '<p class="sim-caption">前 ' + shown + ' 次命中 ' + steps.filter(item => item.hit).length +
        ' 次，平均每次 ' + decimal(current.cycles / shown) + ' 拍。</p>' : "") +
      '<p class="sim-question">' + escape(lesson.question) + '</p>' +
      choiceButtons(lesson.metric === "bestSet" ? ["2 组", "4 组"] : [8, 12, 14, 18, 24], draft.answer);
  }

  const timingDesigns = [
    { name: "关闭转发", delays: [0.8, 0.7, 1, 0.9, 0.6], forwarding: false },
    { name: "开启转发", delays: [0.8, 0.7, 1.5, 0.9, 0.6], forwarding: true },
  ];

  function timing(design) {
    const result = schedule(algebra, { forwarding: design.forwarding });
    const period = Math.max(...design.delays) + 0.1;
    return { ...result, period, time: period * result.cycles };
  }

  function renderClock(lesson, draft) {
    return '<p class="sim-caption">两种设计都执行以下三条指令。段延迟单位为 ns。</p>' +
      '<div class="sim-code">' + algebra.map(inst => '<code>' + escape(inst.text) + '</code>').join("") + '</div>' +
      '<div class="sim-scroll" tabindex="0" aria-label="电路时序对比，可横向滚动"><table class="sim-table"><thead><tr>' +
      ["设计", ...stages, "周期数", "CPI", "时钟周期", "总时间"].map(name => '<th scope="col">' + name + '</th>').join("") +
      '</tr></thead><tbody>' + timingDesigns.map((design, index) => {
        const result = timing(design);
        const measured = draft["measure" + index];
        return '<tr><th scope="row">' + design.name + '</th>' +
          design.delays.map(delay => '<td>' + delay.toFixed(1) + '</td>').join("") +
          [result.cycles, decimal(result.cpi), measured ? decimal(result.period) + " ns" : "—",
            measured ? decimal(result.time) + " ns" : "—",
          ].map(value => '<td>' + value + '</td>').join("") + '</tr>';
      }).join("") + '</tbody></table></div>' +
      '<div class="sim-buttons">' + timingDesigns.map((design, index) =>
        button("测量" + design.name, { ["measure" + index]: true }, { selected: !!draft["measure" + index] }),
      ).join("") + '</div>' +
      '<p class="sim-question">' + escape(lesson.question) + '</p>' +
      choiceButtons(timingDesigns.map(design => design.name), draft.answer);
  }

  function feedback(expected, answer, success, hint) {
    if (answer == null) return { ok: false, message: "请先在操作台选择答案。" };
    return answer === expected ? { ok: true, message: success } : { ok: false, message: hint };
  }

  function checkPipeline(lesson, draft) {
    const [main, other] = lessonSchedules(lesson);
    switch (lesson.metric) {
      case "ex": {
        const row = main.rows.find(item => item.marks[2] === "EX");
        return feedback(lesson.choices[row.index], draft.answer,
          "答对了。第 3 拍三条指令分别在 EX、ID、IF。",
          "切到第 3 拍，沿着这一列找 EX。");
      }
      case "stalls":
        return feedback(main.stalls, draft.answer, "数据停顿共 " + main.stalls + " 拍，总计 " +
          main.cycles + " 拍完成。每个 ID停格子对应一拍等待。", "逐拍找 ID停，每一列最多计一拍。");
      case "saved":
        return feedback(main.cycles - other.cycles, draft.answer, "关闭转发用 " + main.cycles +
          " 拍，开启用 " + other.cycles + " 拍。ALU 结果从 EX 送给下一拍的 EX。",
        "展开两张时间表，分别查看最后一条指令在哪一拍写回，再相减。");
      case "flushed": {
        const stagesCleared = stages.filter(stage =>
          main.rows.some(row => row.marks.includes(stage + "×")),
        ).join(" 与 ");
        return feedback(stagesCleared, draft.answer, "冲刷发生在 EX 确认跳转的一拍，IF 与 ID 的候选被清除，" +
          "目标地址下一拍开始取指。", "观察第 3 拍，读取两格 × 前面的阶段名称。");
      }
      case "reorder": {
        const best = main.cpi < other.cpi ? main : other;
        if (draft.answer !== lesson.labels[Number(best === other)]) {
          return {
            ok: false,
            message: draft.answer == null ? "请先选择 CPI 更低的顺序。" :
              "两个版本的指令数相同，比较停顿和总周期就能判断 CPI 高低。",
          };
        }
        return feedback(best.cycles, draft.extra, "原顺序 " + main.stalls + " 拍停顿，CPI " +
          decimal(main.cpi) + "。重排后 " + other.stalls + " 拍停顿，CPI " + decimal(other.cpi) +
          "。独立的 addi 填了 lw 等数据的那拍。", "展开重排后的时间表，找到最后一格 WB 的拍数。");
      }
    }
  }

  function checkCache(lesson, draft) {
    if (lesson.metric === "bestSet") {
      const results = lesson.setOptions.map(sets => ({ ...cacheAccesses(lesson.addresses, { sets }), sets }));
      const best = results.reduce((first, second) => first.hits >= second.hits ? first : second);
      return feedback(best.sets + " 组", draft.answer, results[0].sets + " 组命中 " +
        results[0].hits + " 次，" + results[1].sets + " 组命中 " + results[1].hits +
        " 次。增加组数后，块 0 和块 2 可以同时留在缓存。", "逐次比较两个块的组号与标记，看返回访问时旧块是否还在。");
    }
    const result = cacheAccesses(lesson.addresses);
    return feedback(result.cycles, draft.answer, result.hits + " 次命中加 " + result.misses +
      " 次缺失，一共 " + result.cycles + " 拍。命中只用一拍，每次缺失还要加五拍。", "逐次访问，查看最后一行的累计耗时。");
  }

  function checkClock(draft) {
    const [off, on] = timingDesigns.map(timing);
    const fastest = timingDesigns[Number(on.time < off.time)];
    return feedback(fastest.name, draft.answer, "关闭转发用 " + decimal(off.time) +
      " ns，开启转发用 " + decimal(on.time) + " ns。节省的两拍被更长的时钟周期抵消。",
    "点测量对比时钟周期，用周期数乘各自的时钟周期来比较总时间。");
  }
  window.pipelineLessons = lessons;
  window.pipelineModel = { schedule, cacheAccesses, timing, timingDesigns, traceToInstructions, renderTimeline: timeline };
  window.pipelineUI = {
    render(lesson, draft = {}) {
      let content;
      if (lesson.type === "cache-lab") content = renderCache(lesson, draft);
      else if (lesson.type === "clock-lab") content = renderClock(lesson, draft);
      else content = renderPipeline(lesson, draft);
      return '<div class="sim-lab">' + content + '</div>';
    },
    check(lesson, draft = {}) {
      if (lesson.type === "cache-lab") return checkCache(lesson, draft);
      if (lesson.type === "clock-lab") return checkClock(draft);
      return checkPipeline(lesson, draft);
    },
  };
})();
