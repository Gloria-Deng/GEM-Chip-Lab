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

const algebra = [
  instruction("add", "add x3, x1, x2", 3, 1, 2),
  instruction("sub", "sub x4, x3, x2", 4, 3, 2),
  instruction("addi", "addi x7, x0, 1", 7, 0),
];
const displayRegister = reg => typeof reg === "number" ? "x" + reg : reg;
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

const timingDesigns = [
  { name: "关闭转发", delays: [0.8, 0.7, 1, 0.9, 0.6], forwarding: false },
  { name: "开启转发", delays: [0.8, 0.7, 1.5, 0.9, 0.6], forwarding: true },
];

function timing(design) {
  const result = schedule(algebra, { forwarding: design.forwarding });
  const period = Math.max(...design.delays) + 0.1;
  return { ...result, period, time: period * result.cycles };
}


export { stages, algebra, instruction, schedule, cacheAccesses, timingDesigns, timing, traceToInstructions };
