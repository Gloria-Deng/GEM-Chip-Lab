(() => {
  // engine/rv32.js
  var spec = {};
  function family(format, opcode, names4) {
    names4.forEach(([name, f3 = 0, f7 = 0]) => {
      spec[name] = { name, format, opcode, f3, f7 };
    });
  }
  family("R", 51, [["add"], ["sub", 0, 32], ["sll", 1], ["slt", 2], ["sltu", 3], ["xor", 4], ["srl", 5], ["sra", 5, 32], ["or", 6], ["and", 7]]);
  family("I", 19, [["addi"], ["slti", 2], ["sltiu", 3], ["xori", 4], ["ori", 6], ["andi", 7]]);
  family("shift", 19, [["slli", 1], ["srli", 5], ["srai", 5, 32]]);
  family("load", 3, [["lb"], ["lh", 1], ["lw", 2], ["lbu", 4], ["lhu", 5]]);
  family("store", 35, [["sb"], ["sh", 1], ["sw", 2]]);
  family("branch", 99, [["beq"], ["bne", 1], ["blt", 4], ["bge", 5], ["bltu", 6], ["bgeu", 7]]);
  family("J", 111, [["jal"]]);
  family("jalr", 103, [["jalr"]]);
  family("U", 55, [["lui"]]);
  family("U", 23, [["auipc"]]);
  family("fence", 15, [["fence"]]);
  family("system", 115, [["ecall"], ["ebreak"]]);
  var aliases = "zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6".split(" ");
  function reg(name) {
    const t = (name || "").toLowerCase();
    if (/^x([0-9]|[12][0-9]|3[01])$/.test(t)) return +t.slice(1);
    if (t === "fp") return 8;
    const i = aliases.indexOf(t);
    if (i < 0) throw Error("无法识别寄存器「" + (name || "空") + "」。请用 x0 到 x31 或 a0、sp 等名字。");
    return i;
  }
  function numeric(s) {
    if (!/^[+-]?(?:0x[\da-f]+|0b[01]+|\d+)$/i.test(s || "")) throw Error("请填写整数，当前为「" + (s || "空") + "」。");
    return (String(s).startsWith("-") ? -1 : 1) * Number(String(s).replace(/^[+-]/, ""));
  }
  function bounded(value, min, max, what) {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw Error(what + "应在 " + min + " 到 " + max + " 之间。");
    return value;
  }
  var sign = (v, n) => v << 32 - n >> 32 - n;
  var hex = (n) => "0x" + (n >>> 0).toString(16).padStart(8, "0");
  function assemble(source) {
    let pc = 0;
    const labels = /* @__PURE__ */ new Map(), entries = [];
    function expandLine(text) {
      const parts = text.toLowerCase().match(/^[\w.]+/);
      if (!parts) return [text];
      const op = parts[0], rest = text.slice(op.length).trim().replace(/\s+\(/g, "(");
      const a = rest ? rest.split(/[\s,]+/) : [];
      if (op === "li" && a.length === 2) {
        try {
          const imm = numeric(a[1]);
          if (Number.isSafeInteger(imm) && (imm < -2048 || imm > 2047) && imm >= -2147483648 && imm <= 4294967295) {
            const s32 = imm | 0, lo = sign(s32 & 4095, 12), hi = s32 - lo >>> 12 & 1048575;
            const out = ["lui " + a[0] + ", 0x" + hi.toString(16)];
            if (lo !== 0) out.push("addi " + a[0] + ", " + a[0] + ", " + lo);
            return out;
          }
        } catch {
        }
      }
      return [text];
    }
    source.split(/\r?\n/).forEach((raw, line) => {
      let s = raw.replace(/[#;].*$/, "").trim();
      while (/^[\w.$\u4e00-\u9fff]+:/.test(s)) {
        const end = s.indexOf(":"), label = s.slice(0, end);
        if (labels.has(label)) throw Error("第 " + (line + 1) + " 行标签重复：" + label);
        labels.set(label, pc);
        s = s.slice(end + 1).trim();
      }
      if (!s) return;
      for (const expanded of expandLine(s)) {
        entries.push({ pc, line: line + 1, text: expanded });
        pc += 4;
      }
    });
    for (const e of entries) {
      try {
        e.word = encode(e.text, e.pc, labels);
      } catch (err) {
        throw Error("第 " + e.line + " 行 · " + err.message);
      }
    }
    return entries;
  }
  function encode(text, pc, labels) {
    const parts = text.toLowerCase().match(/^[\w.]+/);
    if (!parts) throw Error("缺少指令名。");
    let op = parts[0], rest = text.slice(op.length).trim().replace(/\s+\(/g, "("), a = rest ? rest.split(/[\s,]+/) : [];
    if (op === "ret" && !a.length) {
      op = "jalr";
      a = ["x0", "0(ra)"];
    } else if (op === "nop" && !a.length) {
      op = "addi";
      a = ["x0", "x0", "0"];
    } else if (op === "mv" && a.length === 2) {
      op = "addi";
      a.push("0");
    } else if (op === "neg" && a.length === 2) {
      op = "sub";
      a.splice(1, 0, "x0");
    } else if (op === "not" && a.length === 2) {
      op = "xori";
      a.push("-1");
    } else if (op === "j" && a.length === 1) {
      op = "jal";
      a.unshift("x0");
    } else if (op === "li" && a.length === 2) {
      op = "addi";
      a.splice(1, 0, "x0");
    } else if ((op === "beqz" || op === "bnez") && a.length === 2) {
      op = op === "beqz" ? "beq" : "bne";
      a.splice(1, 0, "x0");
    }
    const s = spec[op];
    if (!s) throw Error("没有指令「" + op + "」。可打开学习手册查助记符。");
    let { format, opcode, f3, f7 } = s, rd = 0, r1 = 0, r2 = 0, imm = 0;
    function count(n) {
      if (a.length !== n) throw Error(op + " 需要 " + n + " 个操作数，当前有 " + a.length + " 个。");
    }
    function offset(v, bits3) {
      let n = labels.has(v) ? labels.get(v) - pc : numeric(v);
      bounded(n, -(2 ** (bits3 - 1)), 2 ** (bits3 - 1) - 1, "跳转偏移");
      if (n % 2) throw Error("跳转偏移必须是偶数。");
      return n;
    }
    function addr(t) {
      const m = /^([^()]*)\(([^()]+)\)$/.exec(t);
      if (!m) throw Error("地址应写成 偏移(基址)，例如 4(x1)。");
      r1 = reg(m[2]);
      imm = bounded(numeric(m[1] || "0"), -2048, 2047, "地址偏移");
    }
    if (format === "system") {
      count(0);
      return op === "ebreak" ? 1048691 : 115;
    }
    if (format === "fence") {
      if (!a.length) return 267386895;
      count(2);
      const mask = (w) => {
        if (!/^[iorw]+$/.test(w)) throw Error("fence 访问类别可用 i、o、r、w。");
        return [...w].reduce((v, c) => v | { i: 8, o: 4, r: 2, w: 1 }[c], 0);
      };
      return (mask(a[0]) << 24 | mask(a[1]) << 20 | opcode) >>> 0;
    }
    if (format === "R") {
      count(3);
      rd = reg(a[0]);
      r1 = reg(a[1]);
      r2 = reg(a[2]);
      return (f7 << 25 | r2 << 20 | r1 << 15 | f3 << 12 | rd << 7 | opcode) >>> 0;
    }
    if (format === "I" || format === "shift") {
      count(3);
      rd = reg(a[0]);
      r1 = reg(a[1]);
      imm = numeric(a[2]);
      if (format === "shift") imm = bounded(imm, 0, 31, "移位量") | f7 << 5;
      else bounded(imm, -2048, 2047, "立即数");
    }
    if (format === "load" || format === "jalr") {
      if (format === "jalr" && a.length === 3) {
        rd = reg(a[0]);
        r1 = reg(a[1]);
        imm = bounded(numeric(a[2]), -2048, 2047, "地址偏移");
      } else {
        count(2);
        rd = reg(a[0]);
        addr(a[1]);
      }
    }
    if (["I", "shift", "load", "jalr"].includes(format)) return (imm << 20 | r1 << 15 | f3 << 12 | rd << 7 | opcode) >>> 0;
    if (format === "store") {
      count(2);
      r2 = reg(a[0]);
      addr(a[1]);
      return (imm >> 5 << 25 | r2 << 20 | r1 << 15 | f3 << 12 | (imm & 31) << 7 | opcode) >>> 0;
    }
    if (format === "branch") {
      count(3);
      r1 = reg(a[0]);
      r2 = reg(a[1]);
      imm = offset(a[2], 13);
      return ((imm & 4096) << 19 | (imm & 2016) << 20 | r2 << 20 | r1 << 15 | f3 << 12 | (imm & 30) << 7 | (imm & 2048) >> 4 | opcode) >>> 0;
    }
    if (format === "J") {
      if (a.length === 1) a.unshift("ra");
      count(2);
      rd = reg(a[0]);
      imm = offset(a[1], 21);
      return ((imm & 1048576) << 11 | (imm & 2046) << 20 | (imm & 2048) << 9 | imm & 1044480 | rd << 7 | opcode) >>> 0;
    }
    count(2);
    rd = reg(a[0]);
    imm = bounded(numeric(a[1]), -524288, 1048575, "高 20 位立即数");
    return (imm << 12 | rd << 7 | opcode) >>> 0;
  }
  function decode(w) {
    const opcode = w & 127, f3 = w >>> 12 & 7, f7 = w >>> 25;
    const s = Object.values(spec).find((s2) => {
      if (s2.opcode !== opcode) return false;
      if (s2.format === "system") return w === (s2.name === "ebreak" ? 1048691 : 115);
      if (s2.format === "U" || s2.format === "J") return true;
      if (s2.f3 !== f3) return false;
      return !["R", "shift"].includes(s2.format) || s2.f7 === f7;
    });
    if (!s) throw Error("无法译码 " + hex(w));
    const f = s.format;
    const rd = ["R", "I", "shift", "load", "jalr", "J", "U"].includes(f) ? w >>> 7 & 31 : null;
    const rs1 = ["R", "I", "shift", "load", "store", "branch", "jalr"].includes(f) ? w >>> 15 & 31 : null;
    const rs2 = ["R", "store", "branch"].includes(f) ? w >>> 20 & 31 : null;
    let imm = w >> 20;
    if (f === "shift") imm = w >>> 20 & 31;
    if (f === "store") imm = sign(w >>> 25 << 5 | w >>> 7 & 31, 12);
    if (f === "branch") imm = sign(w >>> 31 << 12 | (w >>> 7 & 1) << 11 | (w >>> 25 & 63) << 5 | (w >>> 8 & 15) << 1, 13);
    if (f === "J") imm = sign(w >>> 31 << 20 | (w >>> 12 & 255) << 12 | (w >>> 20 & 1) << 11 | (w >>> 21 & 1023) << 1, 21);
    if (f === "U") imm = w & 4294963200;
    return { op: s.name, format: f, rd, rs1, rs2, imm };
  }
  var defaultHardware = { add: (a, b) => a + b | 0, mux: (a, b, s) => s ? b : a };
  function machine(program, initial = {}, hardware3 = defaultHardware) {
    const m = { program, regs: new Int32Array(32), mem: new DataView(new ArrayBuffer(65536)), pc: 0, steps: 0, trace: [], done: program.length === 0, hardware: hardware3 };
    for (const [key2, val] of Object.entries(initial.regs || {})) {
      const i = reg(key2);
      if (i) m.regs[i] = val;
    }
    for (const [key2, val] of Object.entries(initial.mem || {})) m.mem.setInt32(+key2, val, true);
    return m;
  }
  var controls = {
    addi: ["imm", "add", "alu", "off"],
    lw: ["imm", "add", "mem", "off"],
    sw: ["imm", "add", "none", "on"],
    beq: ["rs2", "sub", "none", "off"]
  };
  function step(m, overrides = {}) {
    if (m.done) return;
    const e = m.program[m.pc / 4];
    if (!e) throw Error("取指地址 " + hex(m.pc) + " 没有指令。");
    const d = decode(e.word), { op, format, rd, rs1, rs2, imm } = d;
    const a = m.regs[rs1] || 0, b = m.regs[rs2] || 0, hw = m.hardware;
    let value = 0, write = rd !== null, next4 = m.pc + 4 >>> 0, taken = false, note = "";
    function access(address, size) {
      const addr = address >>> 0;
      if (addr % size) throw Error("地址 " + hex(addr) + " 未按 " + size + " 字节对齐。");
      if (addr + size > m.mem.byteLength) throw Error("地址 " + hex(addr) + " 超过实验数据内存（64 KiB）。");
      return addr;
    }
    if (controls[op]) {
      const [src, alu, wb, store] = overrides[op] || controls[op];
      const y = hw.mux(b, imm, src === "imm");
      const result2 = alu === "add" ? hw.add(a, y) : hw.add(a, ~y + 1 | 0);
      let loaded = 0;
      if (wb === "mem") {
        const addr = access(result2, 4);
        loaded = m.mem.getInt32(addr, true);
        note = "读取 " + hex(addr) + " → " + loaded;
      }
      if (store === "on") {
        const addr = access(result2, 4);
        m.mem.setInt32(addr, b, true);
        note = "写入 " + hex(addr) + " ← " + b;
      }
      write = wb !== "none" && rd !== null;
      value = hw.mux(result2, loaded, wb === "mem");
      if (op === "beq") taken = result2 === 0;
    } else if (format === "R" || format === "I" || format === "shift") {
      const v = format === "R" ? b : imm;
      switch (op) {
        case "add":
          value = hw.add(a, v);
          break;
        case "sub":
          value = hw.add(a, ~v + 1 | 0);
          break;
        case "xor":
        case "xori":
          value = a ^ v;
          break;
        case "or":
        case "ori":
          value = a | v;
          break;
        case "and":
        case "andi":
          value = a & v;
          break;
        case "sll":
        case "slli":
          value = a << (v & 31);
          break;
        case "srl":
        case "srli":
          value = a >>> (v & 31);
          break;
        case "sra":
        case "srai":
          value = a >> (v & 31);
          break;
        case "slt":
        case "slti":
          value = +(a < v);
          break;
        case "sltu":
        case "sltiu":
          value = +(a >>> 0 < v >>> 0);
          break;
      }
    } else if (format === "load" || format === "store") {
      const width = op.includes("b") ? 1 : 2, addr = access(hw.add(a, imm), width);
      if (format === "store") {
        if (width === 1) m.mem.setInt8(addr, b);
        else m.mem.setInt16(addr, b, true);
        note = "写入 " + hex(addr);
      } else {
        if (width === 1) value = op === "lbu" ? m.mem.getUint8(addr) : m.mem.getInt8(addr);
        else value = op === "lhu" ? m.mem.getUint16(addr, true) : m.mem.getInt16(addr, true);
        note = "读取 " + hex(addr) + " → " + value;
      }
    } else if (format === "branch") {
      taken = { bne: a !== b, blt: a < b, bge: a >= b, bltu: a >>> 0 < b >>> 0, bgeu: a >>> 0 >= b >>> 0 }[op];
    } else if (format === "U") {
      value = op === "lui" ? imm : hw.add(m.pc, imm);
    } else if (format === "J" || format === "jalr") {
      value = next4;
      taken = true;
      next4 = format === "J" ? hw.add(m.pc, imm) >>> 0 : (hw.add(a, imm) & ~1) >>> 0;
    } else if (op === "ecall") throw Error("ECALL 请求执行环境服务。实验机尚未安装系统调用处理程序。");
    else if (op === "ebreak") {
      m.done = true;
      next4 = m.pc;
      note = "断点停机";
    }
    if (format === "branch" && taken) next4 = hw.add(m.pc, imm) >>> 0;
    if (next4 % 4) throw Error("下一条指令地址 " + hex(next4) + " 未按 4 字节对齐。");
    if (write && rd !== 0) m.regs[rd] = value;
    const record = { ...d, pc: m.pc, text: e.text, word: e.word, taken, note: note || (write && rd !== 0 ? "x" + rd + " ← " + (value | 0) : "PC → " + hex(next4)) };
    m.trace.push(record);
    m.pc = next4;
    m.steps++;
    if (next4 === m.program.length * 4) m.done = true;
    return record;
  }
  function run(m, overrides = {}, limit = 1e4) {
    let count = 0;
    while (!m.done && count < limit) {
      step(m, overrides);
      count++;
    }
    if (!m.done) throw Error("已执行 " + limit + " 条指令。请逐条检查分支条件和循环变量。");
    return m;
  }
  var RV = { assemble, decode, machine, step, run, hex, reg, spec, aliases, controls, defaultHardware };

  // lessons/foundations.js
  var foundationLessons = [
    {
      id: "first-bit",
      title: "点亮第一盏灯",
      chapter: "bits",
      goal: "拨动开关，让指示灯亮起。",
      lesson: "一位二进制数字叫比特，只有 0 和 1 两种取值。这里用灯灭表示 0，灯亮表示 1。",
      bridge: "数字电路可用低、高两个电压范围表示 0 和 1。接下来用多盏灯表示更大的数。",
      hints: ["先观察开关现在显示几。", "灯亮对应开关值 1。", "把唯一的开关拨到 1。"],
      type: "bits",
      weights: [1],
      target: 1
    },
    {
      id: "place-values",
      title: "用四盏灯写出 13",
      chapter: "bits",
      goal: "选择几盏灯，让它们的位权相加等于十进制 13。",
      lesson: "位权是一位数字所占的位置给它带来的数值。四个位置从左到右分别代表 8、4、2、1。哪一位为 1，就把对应的位权加进总和。",
      bridge: "四位无符号二进制数可以表示 0 到 15。位置相同、解释不同的二进制数也可以表示负数。",
      hints: ["从最大位权开始，看看点亮它会不会超过目标。", "先取 8 和 4，离 13 还差 1。", "从左到右拨成 1、1、0、1。"],
      type: "bits",
      weights: [8, 4, 2, 1],
      target: 13
    },
    {
      id: "twos-complement",
      title: "读懂补码",
      chapter: "bits",
      goal: "把给出的 4 位补码读成一个带正负号的十进制数。",
      lesson: "补码是一种用固定数量的二进制位表示整数的方式。4 位补码最左一位的位权为 −8，其余三位仍是 4、2、1。相同的 4 位，按无符号数和按补码读，结果可能不同。",
      bridge: "固定在 4 位时，补码的加法沿用相同的逐位进位规则，结果只保留低 4 位。比如 0011 加 1101 得到 0000。",
      hints: ["从左到右标出 −8、4、2、1。", "只把对应位是 1 的位权相加。", "−8 加 4 加 1 等于 −3，输入 -3。"],
      type: "number",
      example: "二进制位    1   1   0   1\n补码位权   −8   4   2   1",
      question: "4 位补码 1101 表示哪个十进制整数？",
      answer: -3
    },
    {
      id: "inverter",
      title: "让灯反着亮",
      chapter: "logic",
      goal: "让开关 A 为 0 时灯 Y 亮，为 1 时灯灭。",
      lesson: "逻辑门是按某个规则产生输出的电路。非门 NOT 有一个输入，把 0 变成 1，把 1 变成 0，这个操作叫取反。",
      bridge: "真实的反相器用晶体管实现。用逻辑门搭电路时，只需要知道它遵循什么输入输出规则。",
      hints: ["先试着想象 A 直接连到 Y 会发生什么。", "用一个 NOT 把 A 的值取反。", "把非门 NOT 拖到画布中间，左端接 A，右端接 Y。"],
      type: "circuit",
      inputs: ["A"],
      outputs: ["Y"],
      gates: ["NOT"],
      expected: ["1", "0"]
    },
    {
      id: "both-switches",
      title: "两把钥匙",
      chapter: "logic",
      goal: "A、B 两把钥匙都打开时，允许信号 Y 才为 1。",
      lesson: "与门 AND 只有在两个输入都是 1 时才输出 1。列出每组输入以及对应输出，就得到真值表。",
      bridge: "与门可以让一个信号有条件地通过。第二个输入为 1 时，第一个输入会原样传到输出。",
      hints: ["分别试想 00、01、10 和 11 四种情况。", "只在 11 这一行需要输出 1。", "拖入与门 AND，把 A 和 B 各接到一个入口，再把门的输出接到 Y。"],
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Y"],
      gates: ["NOT", "AND"],
      expected: ["0", "0", "0", "1"]
    },
    {
      id: "either-switch",
      title: "任一按钮都能开灯",
      chapter: "logic",
      goal: "A、B 只要有一个为 1，就让灯 Y 亮。",
      lesson: "把或门 OR 拖到工作台。接好线后，先只向右拨开关 A，再把 B 也向右拨。两次灯都会亮，只有把两个开关都拨回 0，灯才会灭。",
      bridge: "或门可以将两个来源并到一个输出。当其中一路的值为 0 时，它会原样送出另一路。",
      hints: ["先想两个开关都在 0 时的输出。", "01、10、11 三种情况都要亮。", "从元件栏拖入或门 OR，把 A 和 B 各接到一个入口，再从门的右端接线到 Y。"],
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Y"],
      gates: ["NOT", "AND", "OR"],
      expected: ["0", "1", "1", "1"]
    },
    {
      id: "different-inputs",
      title: "找出不同",
      chapter: "logic",
      goal: "两路输入 A、B 不同时让指示灯 Y 亮。",
      lesson: "异或门 XOR 在 01、10 时输出 1，在 00、11 时输出 0。它既能比较两个比特，也能计算一位加法结果的低位。",
      bridge: "在二进制里，1 加 1 得到 10。异或给出了右侧的 0，左侧进位还需要另一扇门来算。",
      hints: ["A、B 同为 1 时，Y 应为 0。", "找出一种门，它的输出可以告诉你两个输入是否不同。", "拖入异或门 XOR，把 A 和 B 各接到一个入口，再从门的右端接线到 Y。"],
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Y"],
      gates: ["AND", "OR", "XOR"],
      expected: ["0", "1", "1", "0"]
    },
    {
      id: "decoder",
      title: "用两位选一盏",
      chapter: "logic",
      goal: "把 A、B 读成地址，只点亮编号对应的指示灯。",
      lesson: "译码器把一种编码转换成另一种。这里 A 是高位，B 是低位，输入 00、01、10、11 分别选择 Y0、Y1、Y2、Y3，每次只有一盏灯亮。",
      bridge: "处理器可以用类似的电路选择存储器的一行，或识别当前指令的类别。",
      hints: ["Y0 只在 A、B 都是 0 时为 1。", "要检查某位等于 0，就把该位取反再送进与门。", "各用一个 AND。Y0 接非 A 与非 B，Y1 接非 A 与 B，Y2 接 A 与非 B，Y3 接 A 与 B。"],
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Y0", "Y1", "Y2", "Y3"],
      gates: ["NOT", "AND"],
      expected: ["1000", "0100", "0010", "0001"]
    },
    {
      id: "half-adder",
      title: "搭建半加器",
      chapter: "logic",
      goal: "将 A、B 相加，把和的低位送到 Sum，把进位送到 Cout。",
      lesson: "半加器加两个比特。Sum 是和的低位，Cout 是送往更高位的进位。例如 1 加 1 得到二进制 10，此时低位为 0，进位为 1。",
      bridge: "多位加法时，还需要考虑从右边传进来的进位，于是有了全加器。",
      hints: ["分别写下 0+0、0+1、1+0、1+1 的二进制结果。", "低位在 A、B 不同时为 1。进位在两者都为 1 时出现。", "把 A 和 B 接到 XOR 与 AND。XOR 的输出接 Sum，AND 的输出接 Cout。"],
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Sum", "Cout"],
      gates: ["AND", "OR", "XOR"],
      expected: ["00", "10", "10", "01"]
    },
    {
      id: "full-adder",
      title: "接住低位进位",
      chapter: "logic",
      goal: "搭建全加器，一起计算 A、B 和低位传来的 Cin。",
      lesson: "全加器计算三个比特相加，输出低位 Sum 和向高位传递的 Cout。可以先算 A 加 B，再将第一次得到的低位与 Cin 相加。",
      bridge: "将低位的 Cout 接到下一位的 Cin，多个全加器就能接力完成多位二进制加法。",
      hints: ["照着半加器先算 A 加 B，保留低位和进位。", "再用一个半加器将第一次得到的低位与 Cin 相加。两次加法中有一次产生进位，Cout 就为 1。", "用 XOR 与 AND 计算 A、B，得到 P 和 C1。再用 XOR 与 AND 计算 P、Cin，得到 Sum 和 C2。把 C1、C2 接到 OR，输出接 Cout。"],
      type: "circuit",
      inputs: ["A", "B", "Cin"],
      outputs: ["Sum", "Cout"],
      gates: ["AND", "OR", "XOR"],
      expected: ["00", "10", "10", "01", "10", "01", "01", "11"]
    },
    {
      id: "mux",
      title: "从两路中选一路",
      chapter: "logic",
      goal: "S 为 0 时让 Y 输出 A，S 为 1 时让 Y 输出 B。",
      lesson: "多路选择器简称 MUX，它由选择信号决定哪一路数据传到输出。这里有两路数据 A 和 B，S 就是选择信号。",
      bridge: "处理器可以让选择器为寄存器挑选写入值，也可以让它为下一条指令挑选地址。",
      hints: ["先分别考虑 S 固定为 0 和固定为 1 的情况。", "用两扇与门分别控制 A、B 通过，其中一路由 S 控制，另一路由非 S 控制。", "NOT 接 S。第一个 AND 接 A 与非 S，第二个 AND 接 B 与 S。用 OR 合并两个 AND 的输出并接 Y。"],
      type: "circuit",
      inputs: ["A", "B", "S"],
      outputs: ["Y"],
      gates: ["NOT", "AND", "OR"],
      expected: ["0", "0", "0", "1", "1", "0", "1", "1"]
    },
    {
      id: "mini-alu",
      title: "让开关选择运算",
      chapter: "logic",
      goal: "OP 为 0 时输出 A 加 B 的低位，OP 为 1 时输出 A 与 B 的结果。",
      lesson: "算术逻辑单元简称 ALU，负责按控制信号做加法、按位与等运算。这里用一位的例子练习先算出两个结果，再选择其中一个作为输出。",
      bridge: "实际处理器用更多比特一起运算。它会从指令中得到运算方式，再把选定的结果送往后续电路。",
      hints: ["一位加法的低位来自 XOR，按位与的结果来自 AND。", "照前一关的选择器，把前两道运算结果当作两路输入。", "用 XOR 和 AND 分别算 A、B。将 XOR 结果与非 OP 接到一个 AND，将 A、B 的 AND 结果与 OP 接到另一个 AND。最后用 OR 合并这两路并接 Y。"],
      type: "circuit",
      inputs: ["A", "B", "OP"],
      outputs: ["Y"],
      gates: ["NOT", "AND", "OR", "XOR"],
      expected: ["0", "0", "1", "0", "1", "0", "0", "1"]
    },
    {
      id: "d-flip-flop",
      title: "在上升沿记住一位",
      chapter: "state",
      goal: "按拍填写 D 触发器的输出 Q。",
      lesson: "D 触发器是一种能记住一个比特的电路。D 是准备写入的数据，Q 是已记住的值。时钟从 0 变成 1 的瞬间叫上升沿，这一刻写入 D，之后 Q 保持到下一次写入。",
      bridge: "同一个时钟可以控制许多触发器，让它们在同一拍存储各自的输入。",
      hints: ["每一行都表示一次时钟上升沿。", "读取该行的 D，作为这一拍之后的 Q。", "从第 1 拍开始依次填 1、0、1、1、0。"],
      type: "wave",
      columns: ["D"],
      rows: [[1], [0], [1], [1], [0]],
      initial: 0,
      expected: [1, 0, 1, 1, 0]
    },
    {
      id: "write-enable",
      title: "这一拍写入吗",
      chapter: "state",
      goal: "从 Q 初始为 0 开始，按拍填写带写入许可的触发器输出。",
      lesson: "写使能 EN 是写入许可。上升沿到来时，EN 为 1 才把 D 存进 Q。如果 EN 为 0，就留着上一拍的 Q。",
      bridge: "把当前的 Q 和新的 D 接到多路选择器，用 EN 决定下一拍写入谁，就可以实现这条保持规则。",
      hints: ["每一拍先看 EN，再决定是否看 D。", "第 1 拍的 EN 为 0，沿用初始的 0。第 2 拍允许写入 1。", "从第 1 拍开始依次填 0、1、1、0、0、1。"],
      type: "wave",
      columns: ["D", "EN"],
      rows: [[1, 0], [1, 1], [0, 0], [0, 1], [1, 0], [1, 1]],
      initial: 0,
      expected: [0, 1, 1, 0, 0, 1]
    },
    {
      id: "four-bit-register",
      title: "一次记下四位",
      chapter: "state",
      goal: "根据三拍的输入和写使能，读出寄存器最后存的数。",
      lesson: "寄存器把多个比特一起保存。这里四个 D 触发器共用时钟和写使能 EN。EN 为 1 时四位同时换成输入值，为 0 时四位一起保持。",
      bridge: "接上加法器，就能用当前保存的数算出下一拍要写入的数，例如每次给计数器加 1。",
      hints: ["找到最后一次 EN 为 1 的拍。", "第 3 拍禁止写入，所以它之后仍保存第 2 拍的 1001。", "1001 的无符号数值是 8 加 1，输入 9。"],
      type: "number",
      example: "初始 Q = 0000\n拍次    EN     D\n1       1      0011\n2       1      1001\n3       0      0110",
      question: "第 3 拍的上升沿之后，Q 表示的无符号十进制数是多少？",
      answer: 9
    },
    {
      id: "toggle-state",
      title: "让灯记住上一步",
      chapter: "state",
      goal: "模拟一个能保持或翻转的灯，填写每一拍之后的状态。",
      lesson: "状态机用当前状态和输入决定下一状态。这里当前状态是灯 Q，初始为 0。每个上升沿时，T 为 1 就翻转灯，T 为 0 就保持原样。",
      bridge: "可以把 Q 和 T 送进异或门，算出下一个 Q，再用触发器保存。处理器也常用这种方式先算出下一状态，再写入寄存器。",
      hints: ["从 Q 为 0 出发，每次算出的 Q 要带到下一拍。", "相同的 T 为 1，可能把 0 变成 1，也可能把 1 变成 0。", "从第 1 拍开始依次填 1、1、0、1、1、0。"],
      type: "wave",
      columns: ["T"],
      rows: [[1], [0], [1], [1], [0], [1]],
      initial: 0,
      expected: [1, 1, 0, 1, 1, 0]
    },
    {
      id: "program-counter",
      title: "下一条指令在哪",
      chapter: "state",
      goal: "根据比较结果，写出执行分支之后的新 PC。",
      lesson: "程序计数器简称 PC，它保存取指用的地址。对这台简易处理器，地址按指令编号，顺序执行时 PC 加 1。执行 bner0 时，如果指定寄存器和 R0 的值不同，PC 改为跳转目标。",
      bridge: "处理器可以用比较器判断两个值是否相等，再用多路选择器在 PC 加 1 与目标地址之间选择。",
      hints: ["先比较 R2 与 R0 里保存的值。", "2 与 5 不同，因此走跳转分支。", "把 PC 更新为目标地址 1，输入 1。"],
      type: "number",
      example: "当前 PC = 4\nR0 = 5，R2 = 2\n当前指令 bner0：若 R2 ≠ R0 则跳到地址 1",
      question: "这条 bner0 执行完后，PC 是多少？",
      answer: 1
    },
    {
      id: "first-program",
      title: "跟着程序走三步",
      chapter: "state",
      goal: "逐条读指令，算出处理器执行完三条指令后保存的结果。",
      lesson: "这台简易处理器先按 PC 取指，再读出指令的意思并执行，随后更新 PC。li 把指令给定的数字写入寄存器，add 将两个寄存器里的数相加，写入目标寄存器。这两类指令执行完都让 PC 加 1。",
      bridge: "存储器提供指令，选择器决定写回的来源，加法器计算结果，寄存器保存数据和地址。把这些部件连起来，就可以让程序逐条运行。",
      hints: ["从地址 0 开始，先问每条指令改动哪个寄存器。", "走完前两条后，R1 是 3，R2 是 4。第三条读这两个旧值。", "第三条将 3 加 4 写回 R2，输入 7。"],
      type: "number",
      example: "初始 PC = 0，R1 = 0，R2 = 0\n地址 0   li  r1, 3       R1 ← 3\n地址 1   li  r2, 4       R2 ← 4\n地址 2   add r2, r1, r2   R2 ← R1 + R2",
      question: "第三条指令执行完后，R2 保存的十进制数是多少？",
      answer: 7
    }
  ];

  // engine/logic.js
  var ops = {
    AND: (a, b) => a & b,
    OR: (a, b) => a | b,
    XOR: (a, b) => a ^ b,
    NOT: (a) => a ^ 1,
    NAND: (a, b) => a & b ^ 1,
    NOR: (a, b) => (a | b) ^ 1,
    XNOR: (a, b) => a ^ b ^ 1
  };
  function combinations(lesson2) {
    return lesson2.expected.map((_, i) => lesson2.inputs.map((v, j) => i >> lesson2.inputs.length - 1 - j & 1));
  }
  function simulate(lesson2, d, inputs) {
    const nodes = d.nodes || [], outputs = d.outputs || [], signals = {};
    lesson2.inputs.forEach((name, i) => signals[name] = inputs[i]);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    function value(id) {
      if (Object.hasOwn(signals, id)) return signals[id];
      const n = byId.get(id);
      if (!n) return null;
      signals[id] = null;
      const pins = n.pins.map(value);
      signals[id] = pins.includes(null) ? null : ops[n.gate](...pins);
      return signals[id];
    }
    nodes.forEach((n) => value(n.id));
    return { signals, result: lesson2.outputs.map((o, i) => signals[outputs[i]] ?? null) };
  }
  function truth(lesson2, d) {
    return combinations(lesson2).map((inputs) => simulate(lesson2, d, inputs).result.map((v) => v === null ? "·" : v).join(""));
  }
  function hardware(saved) {
    const tables = {};
    for (const id of ["full-adder", "mux"]) {
      const lesson2 = foundationLessons.find((l) => l.id === id);
      if (saved[id] && lesson2) tables[id] = truth(lesson2, saved[id]);
    }
    function add(a, b) {
      if (!tables["full-adder"]) return a + b | 0;
      let c = 0, out = 0;
      for (let i = 0; i < 32; i++) {
        const row = tables["full-adder"][(a >>> i & 1) << 2 | (b >>> i & 1) << 1 | c];
        out |= +row[0] << i;
        c = +row[1];
      }
      return out;
    }
    function mux(a, b, s) {
      if (!tables.mux) return s ? b : a;
      let out = 0;
      for (let i = 0; i < 32; i++) {
        const idx = (a >>> i & 1) << 2 | (b >>> i & 1) << 1 | Number(Boolean(s));
        out |= +tables.mux[idx] << i;
      }
      return out;
    }
    return { add, mux };
  }
  var Logic = { ops, simulate, combinations, truth, hardware };

  // engine/pipeline.js
  var stages = ["IF", "ID", "EX", "MEM", "WB"];
  var loads = /* @__PURE__ */ new Set(["lb", "lbu", "lh", "lhu", "lw"]);
  var branches = /* @__PURE__ */ new Set(["beq", "bne", "blt", "bge", "bltu", "bgeu"]);
  var jumps = /* @__PURE__ */ new Set(["j", "jal", "jalr", "ret"]);
  var simpleOps = /* @__PURE__ */ new Set([
    "add",
    "sub",
    "and",
    "or",
    "xor",
    "sll",
    "srl",
    "sra",
    "slt",
    "sltu",
    "addi",
    "andi",
    "ori",
    "xori",
    "slli",
    "srli",
    "srai",
    "slti",
    "sltiu",
    "sb",
    "sh",
    "sw",
    "lui",
    "auipc",
    "li",
    "mv",
    "nop",
    "neg",
    "not"
  ]);
  function instruction(op, text, rd = null, rs1 = null, rs2 = null, taken = false) {
    return { op, text, rd, rs1, rs2, taken };
  }
  function schedule(instructions, { forwarding = true, branchPenalty = true } = {}) {
    const rows = instructions.map((inst2, index) => ({ ...inst2, index, marks: [] }));
    const events = [];
    let slots = Array(stages.length).fill(null);
    let next4 = 0;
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
      if (next4 >= instructions.length) return null;
      const inst2 = rows[next4++];
      wrongPath = branchPenalty && (inst2.taken === true || jumps.has(inst2.op));
      return inst2;
    }
    slots[0] = fetch();
    while (slots.some(Boolean)) {
      cycle += 1;
      const [currentIF, currentID, currentEX, currentMEM, currentWB] = slots;
      const resolveBranch = currentEX && !currentEX.ghost && branchPenalty && (currentEX.taken === true || jumps.has(currentEX.op));
      const sources2 = [currentID?.rs1, currentID?.rs2].filter((reg2) => reg2 != null && reg2 !== 0 && reg2 !== "x0" && reg2 !== "zero");
      const dependencies = [...new Set(sources2)].flatMap((reg2) => {
        const writer = [currentEX, currentMEM, currentWB].find((candidate) => candidate?.rd === reg2);
        return writer ? [{ reg: reg2, writer }] : [];
      });
      const waiting = resolveBranch ? [] : dependencies.filter(({ writer }) => {
        if (!forwarding) return writer !== currentWB;
        return writer === currentEX && loads.has(writer.op);
      });
      slots.forEach((inst2, stage2) => {
        if (!inst2) return;
        let label = stages[stage2];
        if (resolveBranch && stage2 < 2) label += "×";
        else if (waiting.length && stage2 < 2) label += "停";
        inst2.marks[cycle - 1] = label;
      });
      if (resolveBranch) {
        events.push("第 " + cycle + " 拍 · EX 确认跳转，清除 IF、ID 中的顺序路径。");
        flushes += 1;
        wrongPath = false;
        slots = [fetch(), null, null, currentEX, currentMEM];
      } else if (waiting.length) {
        const names4 = waiting.map(({ reg: reg2 }) => displayRegister(reg2)).join("、");
        events.push("第 " + cycle + " 拍 · ID 等待 " + names4 + "，IF 保持，EX 下一拍空出。");
        stalls += 1;
        slots = [currentIF, currentID, null, currentEX, currentMEM];
      } else {
        const bypassed = dependencies.filter(({ writer }) => forwarding && writer !== currentWB);
        if (bypassed.length) {
          const paths = bypassed.map(({ reg: reg2, writer }) => (writer === currentEX ? "EX" : "MEM") + " → 下一拍 EX 的 " + displayRegister(reg2));
          events.push("第 " + cycle + " 拍 · 安排转发 " + paths.join("、") + "。");
        }
        slots = [fetch(), currentIF, currentID, currentEX, currentMEM];
      }
    }
    return {
      rows: rows.filter((row) => row.marks.length).sort((a, b) => a.marks.findIndex(Boolean) - b.marks.findIndex(Boolean)),
      events,
      cycles: cycle,
      stalls,
      flushes,
      cpi: instructions.length ? cycle / instructions.length : 0
    };
  }
  function cacheAccesses(addresses, { blockSize = 8, sets = 2, hitTime = 1, penalty = 5 } = {}) {
    const lines = Array(sets).fill(null);
    let cycles = 0;
    const steps4 = addresses.map((address) => {
      const block = Math.floor(address / blockSize);
      const set = block % sets;
      const tag = Math.floor(block / sets);
      const offset = address % blockSize;
      const previousTag = lines[set];
      const hit2 = previousTag === tag;
      lines[set] = tag;
      const cost = hitTime + (hit2 ? 0 : penalty);
      cycles += cost;
      return { address, block, set, tag, offset, previousTag, hit: hit2, cost, cycles, lines: [...lines] };
    });
    const hits = steps4.filter((step2) => step2.hit).length;
    return { steps: steps4, hits, misses: steps4.length - hits, cycles, amat: steps4.length ? cycles / steps4.length : 0 };
  }
  var algebra = [
    instruction("add", "add x3, x1, x2", 3, 1, 2),
    instruction("sub", "sub x4, x3, x2", 4, 3, 2),
    instruction("addi", "addi x7, x0, 1", 7, 0)
  ];
  var displayRegister = (reg2) => typeof reg2 === "number" ? "x" + reg2 : reg2;
  var normalization = (value) => {
    if (typeof value === "string" && /^x\d+$/.test(value)) return Number(value.slice(1));
    return value ?? null;
  };
  function traceToInstructions(trace, maxCount = 12, stopOnDone = true) {
    if (!Array.isArray(trace) || !trace.length) {
      return { message: "请先运行程序生成执行轨迹，再查看流水线排程。" };
    }
    const hasStop = stopOnDone ? trace.at(-1)?.op?.toLowerCase() === "ebreak" : false;
    const length = trace.length - Number(hasStop);
    if (!length) return { message: "这次程序直接停止，没有可安排进流水线的指令。" };
    const prefix = trace.slice(0, Math.min(maxCount, length));
    const instructions = [];
    for (const entry of prefix) {
      const op = String(entry.op).toLowerCase();
      if (![simpleOps, loads, branches, jumps].some((group) => group.has(op))) {
        return { message: "第 " + (instructions.length + 1) + " 条 " + op + " 超出单拍模型范围。可分析整数运算、普通访存、分支及跳转。" };
      }
      const nextPC = trace[instructions.length + 1]?.pc;
      const knownPCs = Number.isFinite(entry.pc) && Number.isFinite(nextPC);
      const taken = branches.has(op) && (typeof entry.taken === "boolean" ? entry.taken : knownPCs && nextPC !== entry.pc + 4);
      instructions.push(instruction(
        op,
        entry.text || op,
        normalization(entry.rd),
        normalization(entry.rs1),
        normalization(entry.rs2),
        taken
      ));
    }
    return { instructions, length, hasStop };
  }
  var timingDesigns = [
    { name: "关闭转发", delays: [0.8, 0.7, 1, 0.9, 0.6], forwarding: false },
    { name: "开启转发", delays: [0.8, 0.7, 1.5, 0.9, 0.6], forwarding: true }
  ];
  function timing(design) {
    const result2 = schedule(algebra, { forwarding: design.forwarding });
    const period = Math.max(...design.delays) + 0.1;
    return { ...result2, period, time: period * result2.cycles };
  }

  // ui/session.js
  var session = {};

  // ui/pipeline.js
  var escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  var hex2 = (number2) => "0x" + number2.toString(16).padStart(2, "0");
  var decimal = (number2) => number2.toFixed(2);
  function traceExample() {
    const trace = session.lastRVTrace;
    if (!Array.isArray(trace) || !trace.length) {
      return { message: "请先去汇编实验，成功运行一次程序，然后回来分析。" };
    }
    const hasStop = session.lastRVTraceInfo?.hasStop ?? trace.at(-1).op.toLowerCase() === "ebreak";
    const length = session.lastRVTraceInfo?.length ?? trace.length - Number(hasStop);
    const converted = traceToInstructions(trace, 12, true);
    return converted.message ? converted : { ...converted, length, hasStop };
  }
  function lessonSchedules(lesson2) {
    const main = schedule(lesson2.code, { forwarding: lesson2.forwarding ?? true });
    const other = lesson2.compare ? schedule(lesson2.compare, { forwarding: lesson2.compareForwarding ?? true }) : null;
    return [main, other];
  }
  function button(label, patch2, { selected: selected2, disabled = false, primary = false } = {}) {
    const state2 = selected2 == null ? "" : ' aria-pressed="' + selected2 + '"';
    return '<button type="button" class="btn' + (primary || selected2 ? " primary" : "") + '"' + state2 + (disabled ? " disabled" : "") + ' data-click="patch" data-arg="' + escape(JSON.stringify(patch2)) + '">' + escape(label) + "</button>";
  }
  function choiceButtons(options4, selected2, key2 = "answer") {
    return '<div class="sim-buttons" role="group">' + options4.map(
      (option) => button(option, { [key2]: option }, { selected: option === selected2 })
    ).join("") + "</div>";
  }
  function renderTimeline(result2, title, shown) {
    return '<div class="sim-panel"><div class="sim-title"><strong>' + escape(title) + '</strong><span class="sim-caption">' + (shown >= result2.cycles ? result2.cycles + " 拍　·　停顿 " + result2.stalls + " 拍　·　CPI " + decimal(result2.cpi) : "第 " + shown + " / " + result2.cycles + " 拍") + '</span></div><div class="sim-scroll" tabindex="0" aria-label="流水线时间表，可横向滚动"><table class="sim-timeline"><thead><tr><th scope="col">指令</th>' + Array.from(
      { length: result2.cycles },
      (_, index) => '<th scope="col"' + (shown === index + 1 ? ' class="sim-current"' : "") + ">" + (index + 1) + "</th>"
    ).join("") + "</tr></thead><tbody>" + result2.rows.filter((row) => !row.ghost || row.marks.findIndex(Boolean) < shown).map(
      (row) => '<tr><th scope="row"><code>' + escape(row.text) + "</code></th>" + Array.from({ length: result2.cycles }, (_, index) => {
        const mark = index < shown ? row.marks[index] : "";
        const color = mark?.includes("停") ? "hold" : mark?.includes("×") ? "flush" : mark;
        return "<td" + (shown === index + 1 ? ' class="sim-current"' : "") + ">" + (mark ? '<span class="sim-stage ' + color + '">' + mark + "</span>" : "·") + "</td>";
      }).join("") + "</tr>"
    ).join("") + '</tbody></table></div><p class="sim-caption">' + escape(result2.events.find(
      (event) => event.startsWith("第 " + shown + " 拍")
    ) || (shown > result2.cycles ? "此序列已完成。" : "本拍没有停顿或冲刷。")) + "</p></div>";
  }
  function cycleControls(shown, limit, key2) {
    return '<div class="sim-buttons">' + button("上一拍", { [key2]: shown - 1 }, { disabled: shown <= 1 }) + button("下一拍", { [key2]: shown + 1 }, { disabled: shown >= limit, primary: true }) + button(shown === limit ? "回到开头" : "显示全部", { [key2]: shown === limit ? 1 : limit }) + "</div>";
  }
  function renderPipeline(lesson2, draft) {
    const [main, other] = lessonSchedules(lesson2);
    const limit = Math.max(main.cycles, other?.cycles ?? 0);
    const shown = Math.min(draft.cycle ?? 1, limit);
    let html2 = '<details class="sim-model"><summary>本实验的流水线规则</summary><p>顺序单发，每级一拍，取指与数据访存可同时进行。WB 写寄存器的同一拍 ID 可读新值。开启转发时，EX 末得到计算结果，MEM 末得到加载值，下一拍 EX 可用。为方便比较，每条指令都走完五级，只有需要更新寄存器的指令在 WB 写回。停表示阶段保持，× 表示冲刷。CPI 用片段总周期数除以已完成指令数，包含流水线的填充与排空。</p></details>' + cycleControls(shown, limit, "cycle") + renderTimeline(main, lesson2.labels?.[0] || (lesson2.forwarding === false ? "关闭转发" : "开启转发"), shown);
    if (other) html2 += renderTimeline(other, lesson2.labels[1], shown);
    const answers = lesson2.choices ?? (lesson2.metric === "reorder" ? lesson2.labels : [0, 1, 2, 3, 4]);
    html2 += '<p class="sim-question">' + escape(lesson2.question) + "</p>" + choiceButtons(answers, draft.answer);
    if (lesson2.followUp) {
      html2 += '<p class="sim-question">' + escape(lesson2.followUp) + "</p>" + choiceButtons([6, 7, 8, 9, 10], draft.extra, "extra");
    }
    if (lesson2.metric === "reorder") {
      html2 += '<div class="sim-analysis">' + button("分析我运行的程序", { analyze: true, traceCycle: 1 }) + "</div>";
      if (draft.analyze) {
        const example = traceExample();
        if (example.message) {
          html2 += '<p class="sim-caption">' + escape(example.message) + "</p>";
        } else {
          const result2 = schedule(example.instructions);
          const traceShown = Math.min(draft.traceCycle ?? 1, result2.cycles);
          html2 += '<p class="sim-caption">取最近一次成功运行的前 ' + example.instructions.length + " 条动态指令，全程 " + example.length + " 条。下方指标统计这段样本，按开启转发、顺序取指模拟。" + (example.hasStop ? "结尾的 ebreak 是停止标记，样本在此之前结束。" : "") + "</p>" + cycleControls(traceShown, result2.cycles, "traceCycle") + renderTimeline(result2, "我的汇编程序", traceShown);
        }
      }
    }
    return html2;
  }
  function renderCache(lesson2, draft) {
    const sets = draft.sets ?? 2;
    const result2 = cacheAccesses(lesson2.addresses, { sets });
    const shown = draft.access ?? 0;
    const steps4 = result2.steps.slice(0, shown);
    const current = steps4.at(-1);
    const lines = current?.lines ?? Array(sets).fill(null);
    const heading = ["地址", "块号", "组", "标记", "偏移", "结果", "耗时", "累计"];
    const accessCards = lesson2.addresses.map(
      (addr, index) => "<code" + (shown === index + 1 ? ' class="sim-current"' : "") + ">" + hex2(addr) + "</code>"
    ).join("");
    const cacheControls = lesson2.setOptions?.map((option) => button(option + " 组", {
      sets: option,
      access: 0
    }, { selected: option === sets })).join("") ?? "";
    return '<p class="sim-caption">初始缓存为空，每块 8 字节，每组一个位置。命中用 1 拍，缺失另加 5 拍。块号 = 地址整除 8，组号 = 块号对组数取余，标记 = 块号整除组数。</p><div class="sim-buttons">' + cacheControls + '</div><div class="sim-title"><strong>访问顺序</strong><div class="sim-addresses">' + accessCards + '</div></div><div class="sim-buttons">' + button("下一次访问", { access: shown + 1 }, {
      disabled: shown >= result2.steps.length,
      primary: true
    }) + button("清空并重来", { access: 0 }, { disabled: !shown }) + '</div><div class="sim-cache">' + lines.map(
      (tag, index) => '<div class="sim-slot"><strong>组 ' + index + "</strong><span>" + (tag === null ? "空" : "标记 " + tag) + "</span></div>"
    ).join("") + '</div><div class="sim-scroll" tabindex="0" aria-label="缓存访问记录，可横向滚动"><table class="sim-table"><thead><tr>' + heading.map((label) => '<th scope="col">' + label + "</th>").join("") + "</tr></thead><tbody>" + (steps4.length ? steps4.map(
      (item) => "<tr>" + [
        hex2(item.address),
        item.block,
        item.set,
        item.tag,
        item.offset,
        item.hit ? "命中" : item.previousTag === null ? "缺失 · 装入" : "缺失 · 替换",
        item.cost + " 拍",
        item.cycles + " 拍"
      ].map((value) => "<td>" + value + "</td>").join("") + "</tr>"
    ).join("") : '<tr><td colspan="8">点「下一次访问」取第一个地址。</td></tr>') + "</tbody></table></div>" + (current ? '<p class="sim-caption">前 ' + shown + " 次命中 " + steps4.filter((item) => item.hit).length + " 次，平均每次 " + decimal(current.cycles / shown) + " 拍。</p>" : "") + '<p class="sim-question">' + escape(lesson2.question) + "</p>" + choiceButtons(lesson2.metric === "bestSet" ? ["2 组", "4 组"] : [8, 12, 14, 18, 24], draft.answer);
  }
  function renderClock(lesson2, draft) {
    return '<p class="sim-caption">两种设计都执行以下三条指令。段延迟单位为 ns。</p><div class="sim-code">' + algebra.map((inst2) => "<code>" + escape(inst2.text) + "</code>").join("") + '</div><div class="sim-scroll" tabindex="0" aria-label="电路时序对比，可横向滚动"><table class="sim-table"><thead><tr>' + ["设计", ...stages, "周期数", "CPI", "时钟周期", "总时间"].map((name) => '<th scope="col">' + name + "</th>").join("") + "</tr></thead><tbody>" + timingDesigns.map((design, index) => {
      const result2 = timing(design);
      const measured = draft["measure" + index];
      return '<tr><th scope="row">' + design.name + "</th>" + design.delays.map((delay) => "<td>" + delay.toFixed(1) + "</td>").join("") + [
        result2.cycles,
        decimal(result2.cpi),
        measured ? decimal(result2.period) + " ns" : "—",
        measured ? decimal(result2.time) + " ns" : "—"
      ].map((value) => "<td>" + value + "</td>").join("") + "</tr>";
    }).join("") + '</tbody></table></div><div class="sim-buttons">' + timingDesigns.map(
      (design, index) => button("测量" + design.name, { ["measure" + index]: true }, { selected: !!draft["measure" + index] })
    ).join("") + '</div><p class="sim-question">' + escape(lesson2.question) + "</p>" + choiceButtons(timingDesigns.map((design) => design.name), draft.answer);
  }
  function feedback(expected, answer, success, hint2) {
    if (answer == null) return { ok: false, message: "请先在操作台选择答案。" };
    return answer === expected ? { ok: true, message: success } : { ok: false, message: hint2 };
  }
  function checkPipeline(lesson2, draft) {
    const [main, other] = lessonSchedules(lesson2);
    switch (lesson2.metric) {
      case "ex": {
        const row = main.rows.find((item) => item.marks[2] === "EX");
        return feedback(
          lesson2.choices[row.index],
          draft.answer,
          "答对了。第 3 拍三条指令分别在 EX、ID、IF。",
          "切到第 3 拍，沿着这一列找 EX。"
        );
      }
      case "stalls":
        return feedback(main.stalls, draft.answer, "数据停顿共 " + main.stalls + " 拍，总计 " + main.cycles + " 拍完成。每个 ID停格子对应一拍等待。", "逐拍找 ID停，每一列最多计一拍。");
      case "saved":
        return feedback(
          main.cycles - other.cycles,
          draft.answer,
          "关闭转发用 " + main.cycles + " 拍，开启用 " + other.cycles + " 拍。ALU 结果从 EX 送给下一拍的 EX。",
          "展开两张时间表，分别查看最后一条指令在哪一拍写回，再相减。"
        );
      case "flushed": {
        const stagesCleared = stages.filter(
          (stage2) => main.rows.some((row) => row.marks.includes(stage2 + "×"))
        ).join(" 与 ");
        return feedback(stagesCleared, draft.answer, "冲刷发生在 EX 确认跳转的一拍，IF 与 ID 的候选被清除，目标地址下一拍开始取指。", "观察第 3 拍，读取两格 × 前面的阶段名称。");
      }
      case "reorder": {
        const best = main.cpi < other.cpi ? main : other;
        if (draft.answer !== lesson2.labels[Number(best === other)]) {
          return {
            ok: false,
            message: draft.answer == null ? "请先选择 CPI 更低的顺序。" : "两个版本的指令数相同，比较停顿和总周期就能判断 CPI 高低。"
          };
        }
        return feedback(best.cycles, draft.extra, "原顺序 " + main.stalls + " 拍停顿，CPI " + decimal(main.cpi) + "。重排后 " + other.stalls + " 拍停顿，CPI " + decimal(other.cpi) + "。独立的 addi 填了 lw 等数据的那拍。", "展开重排后的时间表，找到最后一格 WB 的拍数。");
      }
    }
  }
  function checkCache(lesson2, draft) {
    if (lesson2.metric === "bestSet") {
      const results = lesson2.setOptions.map((sets) => ({ ...cacheAccesses(lesson2.addresses, { sets }), sets }));
      const best = results.reduce((first, second) => first.hits >= second.hits ? first : second);
      return feedback(best.sets + " 组", draft.answer, results[0].sets + " 组命中 " + results[0].hits + " 次，" + results[1].sets + " 组命中 " + results[1].hits + " 次。增加组数后，块 0 和块 2 可以同时留在缓存。", "逐次比较两个块的组号与标记，看返回访问时旧块是否还在。");
    }
    const result2 = cacheAccesses(lesson2.addresses);
    return feedback(result2.cycles, draft.answer, result2.hits + " 次命中加 " + result2.misses + " 次缺失，一共 " + result2.cycles + " 拍。命中只用一拍，每次缺失还要加五拍。", "逐次访问，查看最后一行的累计耗时。");
  }
  function checkClock(draft) {
    const [off, on] = timingDesigns.map(timing);
    const fastest = timingDesigns[Number(on.time < off.time)];
    return feedback(
      fastest.name,
      draft.answer,
      "关闭转发用 " + decimal(off.time) + " ns，开启转发用 " + decimal(on.time) + " ns。节省的两拍被更长的时钟周期抵消。",
      "点测量对比时钟周期，用周期数乘各自的时钟周期来比较总时间。"
    );
  }
  var pipelineUI = {
    render(lesson2, draft = {}) {
      let content;
      if (lesson2.type === "cache-lab") content = renderCache(lesson2, draft);
      else if (lesson2.type === "clock-lab") content = renderClock(lesson2, draft);
      else content = renderPipeline(lesson2, draft);
      return '<div class="sim-lab">' + content + "</div>";
    },
    check(lesson2, draft = {}) {
      if (lesson2.type === "cache-lab") return checkCache(lesson2, draft);
      if (lesson2.type === "clock-lab") return checkClock(draft);
      return checkPipeline(lesson2, draft);
    }
  };

  // lessons/pipeline-lessons.js
  var independent = [
    instruction("addi", "addi x1, x0, 3", 1, 0),
    instruction("addi", "addi x2, x0, 5", 2, 0),
    instruction("xor", "xor x5, x3, x4", 5, 3, 4)
  ];
  var readAndUse = [
    instruction("lw", "lw x3, 0(x1)", 3, 1),
    instruction("add", "add x4, x3, x2", 4, 3, 2),
    instruction("addi", "addi x7, x0, 1", 7, 0)
  ];
  var rescheduled = [readAndUse[0], readAndUse[2], readAndUse[1]];
  var takenBranch = [
    instruction("beq", "beq x1, x1, target", null, 1, 1, true),
    instruction("addi", "target: addi x2, x0, 7", 2, 0),
    instruction("addi", "addi x4, x0, 1", 4, 0)
  ];
  var pipelineLessons = [
    {
      id: "pipe-stages",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "谁和谁在同一拍",
      goal: "逐拍观察三条独立指令，找出第三拍正在 EX 的指令。",
      lesson: "五级分别是取指 IF、译码 ID、执行 EX、访存 MEM、写回 WB。第一条指令要五拍才走完，从第二拍起就可以重叠处理下一条。",
      bridge: "对应 B4「指令流水线」。本关使用同拍写回可读的顺序单发模型。",
      hints: ["先点两次下一拍。", "第三拍时前三段都有指令。", "第一条第 1 拍取指、第 2 拍译码、第 3 拍执行。"],
      code: independent,
      question: "第 3 拍，哪条指令位于 EX？",
      choices: ["第 1 条", "第 2 条", "第 3 条"],
      metric: "ex"
    },
    {
      id: "pipe-raw",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "等寄存器写回",
      goal: "关闭转发，逐拍统计 RAW 数据依赖造成的停顿。",
      lesson: "第二条要读第一条刚算的 x3，这种先写后读依赖称为 RAW。关闭转发时，ID 最早只能在生产者 WB 的同一拍取到新值。",
      bridge: "对应 B4「数据冒险」。观察被挡住的 ID，以及 EX 下一拍的空位。",
      hints: ["观察第 3 至第 5 拍。", "找第二行的 ID停，IF停表示前端跟着等待。", "第 3、4 拍等待 x3，第 5 拍可以从寄存器读。"],
      code: algebra,
      forwarding: false,
      question: "出现了几个数据停顿周期？",
      metric: "stalls"
    },
    {
      id: "pipe-forward",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "提前把结果递过去",
      goal: "打开转发，比较同一程序节省的周期数。",
      lesson: "ALU 在 EX 末尾已经得到结果。开启转发后，下一条指令在下一拍进入 EX 时可直接使用这个值。",
      bridge: "对应 B4「减少数据冒险的阻塞」。本实验把可用结果直接接到下一拍的 EX。",
      hints: ["两张时间表使用同一组指令。", "先找关闭转发时的 ID停，再看开启转发时的同一位置。", "用关闭转发的总周期减去打开转发的总周期。"],
      code: algebra,
      compare: algebra,
      forwarding: false,
      compareForwarding: true,
      labels: ["关闭转发", "开启转发"],
      question: "开启转发节省几个周期？",
      metric: "saved"
    },
    {
      id: "pipe-load",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "取数据还来不及",
      goal: "开启转发，查看 lw 紧挨使用者时还要等几拍。",
      lesson: "lw 的 EX 只算地址。数据要等到 MEM 末尾才可转发，紧随其后的使用者可能提前到达 ID。",
      bridge: "对应 B4 的 load-use 冒险。本实验假定 MEM 访问固定用一拍。",
      hints: ["第 3 拍观察 lw 和 add 各在哪个阶段。", "就算开启转发，lw 在 EX 阶段还没有拿到数据。", "第 4 拍的 MEM 结束后，add 可以在第 5 拍进入 EX。"],
      code: readAndUse,
      question: "开启转发后还停顿几个周期？",
      metric: "stalls"
    },
    {
      id: "pipe-branch",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "分支走错怎么办",
      goal: "观察跳转指令决定改变 PC 时，被冲刷的阶段。",
      lesson: "默认沿顺序路径取指，分支到 EX 末尾才确认是否跳转。确认跳转时，丢掉错误路径中的候选指令，下一拍从目标地址重新取指。",
      bridge: "对应 B4「控制冒险」。表中顺序路候选只演示占用位置，冲刷后没有写回。",
      hints: ["第 3 拍分支到了 EX。", "× 代表这条顺序路径指令的效果被取消。", "分支比两条顺序路候选更早进入流水线，它们已分别到达 ID 和 IF。"],
      code: takenBranch,
      question: "分支确认跳转时，清除哪两个阶段中的候选指令？",
      choices: ["IF 与 ID", "ID 与 EX", "MEM 与 WB"],
      metric: "flushed"
    },
    {
      id: "pipe-reorder",
      chapter: "pipeline",
      type: "pipeline-lab",
      title: "同样的结果，更少的等待",
      goal: "比较两种等价指令顺序，选出停顿更少、CPI 更低的版本，并填写该版本的总周期。",
      lesson: "用一条与 lw、add 都无依赖的 addi 填进空档。程序使用它们的最终寄存器值，假定内存访问成功且片段没有外界介入。",
      bridge: "对应 B4「指令之间的顺序关系」和 B3 性能公式。可用同一个模型分析汇编实验中成功运行的指令。",
      hints: ["可以移动的指令写 x7，两条其他指令都不用 x7。", "把它放在 lw 与 add 之间，观察第 4 拍。", "先数 ID停，再把最后一条 WB 的拍数除以 3。"],
      code: readAndUse,
      compare: rescheduled,
      labels: ["原顺序", "重排后"],
      metric: "reorder",
      question: "哪种顺序的 CPI 更低？",
      followUp: "填写所选顺序的总周期数"
    },
    {
      id: "cache-local",
      chapter: "perf",
      type: "cache-lab",
      title: "一次装入一整块",
      goal: "逐次访问四个地址，观察同一块内的重复利用，统计访问总周期。",
      lesson: "直接映射缓存每组只有一个位置。首次请求装入整个块，因此同一块内另一个地址也可能随后命中。",
      bridge: "对应 B3「简易指令缓存」的地址拆分和空间局部性。",
      hints: ["先访问一项，观察这一项的块号和组号。", "0x00 与 0x04 属于同一个块。", "把每行的访问耗时相加；命中 1 拍，缺失 6 拍。"],
      addresses: [0, 4, 8, 12],
      question: "这四次访问总共用几拍？",
      metric: "cycles"
    },
    {
      id: "cache-conflict",
      chapter: "perf",
      type: "cache-lab",
      title: "两个块抢同一组",
      goal: "先访问每个地址，再切换组数，选出此序列命中率更高的设计。",
      lesson: "两个不同块如果映射进同一组，后访问者会把先访问者替换掉。增加组数会改变组索引，也可能提高存储开销。",
      bridge: "对应 B3「降低 Conflict miss」与平均访问时间 AMAT。",
      hints: ["先观察两组时块 0、块 2 的组号。", "将组数改为四，重新访问全部地址。", "四组时前两次各装入一块，后两次可以命中。"],
      addresses: [0, 16, 0, 20],
      setOptions: [2, 4],
      question: "哪种设计在这个访问序列中命中率更高？",
      metric: "bestSet"
    },
    {
      id: "perf-period",
      chapter: "perf",
      type: "clock-lab",
      title: "周期少就一定快吗",
      goal: "比较两种电路在相同程序上的完成时间，选择更快的设计。",
      lesson: "总时间等于动态指令数乘 CPI 再乘时钟周期。这里的周期取各段组合延迟中的最大值，再加 0.1 ns 段间寄存器开销。",
      bridge: "对应 B2 的时序主题与 B3「性能公式和优化方向」。段延迟是练习用参数。",
      hints: ["两种电路执行的是同一组三条指令。", "观察两种电路各自最慢的一段，再加 0.1 ns。", "打开转发虽然节省两拍，但它的 EX 路径变长。"],
      question: "哪种设计运行完这三条指令的用时更短？"
    }
  ];

  // lessons/assembly-lessons.js
  var assemblyLessons = [
    {
      id: "rv-read-addi",
      title: "读出第一条机器码",
      chapter: "cpu",
      goal: "从地址 0 处的 RV32I 指令中读出立即数。",
      lesson: "PC（程序计数器）保存要执行的指令的字节地址。取指是按 PC 读取指令，译码是根据指令的二进制位确定要做什么、读写哪里。RV32I 是 RISC-V 的 32 位基础整数指令集。本实验的每条指令占 4 字节，顺序执行时 PC 从 0 走到 4、8……",
      bridge: "取出的 32 位机器码送进译码器。addi 的第 31 至 20 位给出立即数，即直接写在指令里的常数。第 19 至 15 位给出源寄存器 rs1，第 11 至 7 位给出目标寄存器 rd。",
      hints: [
        "先找到 PC 指向的那一行，取出其中的八位十六进制数。",
        "每个十六进制数字占 4 位，最高 12 位就是最左边的三个数字。",
        "0x014 等于 1 × 16 + 4，填写十进制 20。"
      ],
      type: "number",
      example: "地址 0 → 0x01400513\n地址 4 → 0x00100073",
      question: "当前 PC 为 0。这条 addi 的立即数是多少？请用十进制填写。",
      answer: 20
    },
    {
      id: "rv-wire-addi",
      title: "接通加法和寄存器",
      chapter: "cpu",
      goal: "为 addi 配置运算、寄存器写入和内存写入。",
      lesson: "寄存器是处理器内部保存数值的单元。addi rd, rs1, imm 读取源寄存器 rs1，把它与立即数 imm 相加，写入目标寄存器 rd。ALU（算术逻辑单元）负责加减和按位运算。执行 addi x10, x5, 4 时，若 x5 为 9，x10 应成为 13。",
      bridge: "数据通路是数据在寄存器、运算电路和内存之间经过的路径。译码产生的控制信号选择数据走哪条路径。这里 ALU 的第一个输入来自 rs1，第二个输入需要你选择。",
      hints: [
        "加法的第二个数就写在指令里。",
        "把和送到目标寄存器。运行这条指令时内存写入应关闭。",
        "从上往下，把立即数、相加、运算结果、关闭这四个出线端分别接到同一行右侧的进线端。"
      ],
      type: "datapath",
      instruction: "addi",
      cases: [
        { label: "x5 = 9，加 4", regs: { x5: 9 }, imm: 4, expectRegs: { x10: 13 } },
        { label: "x5 = 3，加 −5", regs: { x5: 3 }, imm: -5, expectRegs: { x10: -2 } }
      ]
    },
    {
      id: "rv-first-addi",
      title: "写出第一条 addi",
      chapter: "cpu",
      goal: "写一条 addi，使 a0 变成 20。",
      lesson: "汇编用人能读懂的文字表达机器指令。每行先写指令名，再写操作数。x0 读出来永远是 0，也叫 zero。a0 是 x10 的惯用名，以后会用它传递函数参数和返回值。编辑器中 # 后的文字是注释，ebreak 在本实验中让模拟器停止。",
      bridge: "addi a0, zero, 20 对应第一关的机器码 0x01400513。译码器从指令中取出寄存器编号和 20，电路把 0 与 20 相加，再把结果写到 x10。",
      hints: [
        "从 zero 取 0，就能用加法写入一个常数。",
        "addi 依次写目标寄存器、源寄存器、立即数。",
        "在 ebreak 上面写 addi a0, zero, 20。"
      ],
      type: "asm",
      starter: `# 在这里写一条 addi
ebreak`,
      cases: [{ label: "装入 20", expectRegs: { x10: 20 } }],
      solution: `addi a0, zero, 20
ebreak`
    },
    {
      id: "rv-add-registers",
      title: "给寄存器里的数做运算",
      chapter: "asm",
      goal: "求 a0 和 a1 的和，再减 1，结果放回 a0。输入 6 和 4 时结果为 9。",
      lesson: "add rd, rs1, rs2 从两个寄存器取数做加法。a1 是 x11 的惯用名。addi 可以写负的立即数，例如 −1。目标也可以是源寄存器，CPU 先读取旧值，再写入新值。",
      bridge: "add 和 addi 共用加法电路。译码后，电路分别为它们选择第二个源寄存器或立即数。",
      hints: [
        "题目给的数已经放在 a0 和 a1，直接读它们。",
        "可以先把和写回 a0，再在 a0 上减 1。",
        "在 ebreak 前依次写 add a0, a0, a1 和 addi a0, a0, -1。"
      ],
      type: "asm",
      starter: `# a0 和 a1 已经装入输入值
# 先相加，再减 1
ebreak`,
      cases: [
        { label: "6 + 4 − 1", regs: { x10: 6, x11: 4 }, expectRegs: { x10: 9 } },
        { label: "2 + (−8) − 1", regs: { x10: 2, x11: -8 }, expectRegs: { x10: -7 } },
        { label: "0 + 1 − 1", regs: { x10: 0, x11: 1 }, expectRegs: { x10: 0 } }
      ],
      solution: `add a0, a0, a1
addi a0, a0, -1
ebreak`
    },
    {
      id: "rv-bit-operations",
      title: "留下低四位，再左移",
      chapter: "asm",
      goal: "取 a0 的最低四位，再把这四位向左移两位，将结果放回 a0。输入 0x3B 时应得到 0x2C。",
      lesson: "andi rd, rs1, imm 把寄存器的每一位和立即数的对应位做与运算。用二进制 1111（十进制 15）做掩码，即只保留最低四位。slli rd, rs1, 2 将数值向左移动两位，低两位补 0。",
      bridge: "运算电路根据译码结果选择按位与或移位。写回仍然使用前面 addi 用过的寄存器通路。",
      hints: [
        "先处理最低四位，再移动它们。",
        "0x3B 的最低四位是 0xB，十进制是 11。移两位后是 44。",
        "在 ebreak 前依次写 andi a0, a0, 15 和 slli a0, a0, 2。"
      ],
      type: "asm",
      starter: `# 第一步：只保留 a0 的最低四位
# 第二步：将结果向左移两位
ebreak`,
      cases: [
        { label: "0x3B → 0x2C", regs: { x10: 59 }, expectRegs: { x10: 44 } },
        { label: "0x90 → 0", regs: { x10: 144 }, expectRegs: { x10: 0 } },
        { label: "0x11F → 0x3C", regs: { x10: 287 }, expectRegs: { x10: 60 } }
      ],
      solution: `andi a0, a0, 15
slli a0, a0, 2
ebreak`
    },
    {
      id: "rv-memory-word",
      title: "读出一个字，存到旁边",
      chapter: "asm",
      goal: "从 a0 指向的地址读一个字，加 1，存到下一个字的位置。示例中地址 256 原值为 17，地址 260 应变成 18。",
      lesson: "内存按字节编址。RV32I 的一个字是 32 位，占 4 字节。lw rd, 偏移(基址寄存器) 从基址加偏移的地址读一个字。sw rs2, 偏移(基址寄存器) 把 rs2 的值写到对应地址。这里的字读写地址都是 4 的倍数。t0 即 x5，可暂存中间结果。",
      bridge: "lw 和 sw 都用 ALU 计算地址。lw 把内存读出的值写入寄存器。sw 让内存写入来自 rs2 的值。",
      hints: [
        "读的地址是 a0 加 0，写的地址是 a0 加 4。",
        "用 t0 暂存读出的数，在 t0 上加 1。",
        "在 ebreak 前依次写 lw t0, 0(a0)、addi t0, t0, 1、sw t0, 4(a0)。"
      ],
      type: "asm",
      starter: `# a0 中存的是起始地址
# 把下一个字写在起始地址之后 4 字节处
ebreak`,
      cases: [
        { label: "从 256 读 17，向 260 写 18", regs: { x10: 256 }, mem: { 256: 17, 260: 99 }, expectMem: { 256: 17, 260: 18 } },
        { label: "从 272 读 −8，向 276 写 −7", regs: { x10: 272 }, mem: { 272: -8, 276: 9 }, expectMem: { 272: -8, 276: -7 } },
        { label: "从 288 读 0，向 292 写 1", regs: { x10: 288 }, mem: { 288: 0, 292: 9 }, expectMem: { 288: 0, 292: 1 } }
      ],
      solution: `lw t0, 0(a0)
addi t0, t0, 1
sw t0, 4(a0)
ebreak`
    },
    {
      id: "rv-wire-lw",
      title: "把内存读出的值写回",
      chapter: "asm",
      goal: "为 lw 配置控制，使它算出地址并取回内存中的字。",
      lesson: "执行 lw x10, 4(x5) 时，若 x5 为 256，ALU 算出的值是地址 260。假设地址 260 的字为 37，真正写入 x10 的值是 37。",
      bridge: "寄存器写入端前的选择电路决定写入的数据来自哪里。addi 选择 ALU 的结果，lw 选择内存读出的数据。",
      hints: [
        "4 就是指令给出的地址偏移。",
        "沿着数据走一遍。ALU 计算地址，内存按地址取数，寄存器接收取出的数。",
        "从上往下，把立即数、相加、内存读数、关闭分别接到同一行右侧的进线端。"
      ],
      type: "datapath",
      instruction: "lw",
      cases: [
        { label: "256 + 4 → 地址 260 中的 37", regs: { x5: 256 }, imm: 4, mem: { 256: 99, 260: 37 }, expectRegs: { x10: 37 } },
        { label: "272 − 4 → 地址 268 中的 −9", regs: { x5: 272 }, imm: -4, mem: { 268: -9, 272: 88 }, expectRegs: { x10: -9 } }
      ]
    },
    {
      id: "rv-little-endian",
      title: "看见一个字里的四个字节",
      chapter: "asm",
      goal: "读出 a0 所指字的最低地址字节，写到同一个字的最高地址，再用 lw 将修改后的整字读入 a1。例 0x12345678 应变为 0x78345678。",
      lesson: "本实验按小端顺序存储，最低有效字节放在最低地址。0x12345678 从低地址到高地址排成 78、56、34、12。lbu 读一个字节，高 24 位补 0。sb 只把源寄存器最低 8 位写到指定字节。",
      bridge: "字节读写同样要先计算地址。内存接口根据地址取出目标字节，或只更新目标字节所在的位置。",
      hints: [
        "最低地址是 0(a0)，最高地址是 3(a0)。",
        "用 t0 暂存 lbu 读到的字节，再用 sb 写入偏移 3。",
        "在 ebreak 前依次写 lbu t0, 0(a0)、sb t0, 3(a0)、lw a1, 0(a0)。"
      ],
      type: "asm",
      starter: `# 读取最低地址字节
# 将它复制到同一个字的最高地址，再读回整字
ebreak`,
      cases: [
        { label: "0x12345678 → 0x78345678", regs: { x10: 256 }, mem: { 256: 305419896 }, expectRegs: { x11: 2016695928 }, expectMem: { 256: 2016695928 } },
        { label: "0x010203EF → 0xEF0203EF", regs: { x10: 272 }, mem: { 272: 16909295 }, expectRegs: { x11: 4009886703 }, expectMem: { 272: 4009886703 } },
        { label: "0xAAFF1100 → 0x00FF1100", regs: { x10: 288 }, mem: { 288: 2868842752 }, expectRegs: { x11: 16716032 }, expectMem: { 288: 16716032 } }
      ],
      solution: `lbu t0, 0(a0)
sb t0, 3(a0)
lw a1, 0(a0)
ebreak`
    },
    {
      id: "rv-wire-beq",
      title: "让比较结果决定下一条指令",
      chapter: "asm",
      goal: "为 beq 配置控制，使比较相等时跳转，比较不等时顺序执行。",
      lesson: "beq rs1, rs2, 目标 比较两个寄存器。相等时 PC 改为跳转目标，否则改为 PC + 4。这就是条件分支。这里用 ALU 相减，差为 0 表示相等。",
      bridge: "分支偏移表示目标相对当前 PC 的距离。计算目标地址的加法与 ALU 做的减法各有一条路径。差是否为 0 决定下一次取指使用哪个地址。",
      hints: [
        "放进 ALU 比较的是两个寄存器里的值。",
        "减法结果用于判断分支是否跳转，两个写入端都关闭。",
        "从上往下，把 rs2、相减、不写入、关闭分别接到同一行右侧的进线端。"
      ],
      type: "datapath",
      instruction: "beq",
      cases: [
        { label: "在 PC 8 比较 7 和 7，跳到 20", regs: { x5: 7, x6: 7 }, pc: 8, imm: 12, expectPc: 20 },
        { label: "在 PC 8 比较 7 和 9，顺序到 12", regs: { x5: 7, x6: 9 }, pc: 8, imm: 12, expectPc: 12 }
      ]
    },
    {
      id: "rv-branch",
      title: "写一个相等判断",
      chapter: "asm",
      goal: "比较 a0 和 a1，相等时在 a0 里返回 1，不等时返回 0。输入 7 和 7 时应返回 1，输入 7 和 9 时应返回 0。",
      lesson: "标签是代码里给地址起的名字，例如 same:。beq a0, a1, same 在两数相等时跳到 same。bne 则在两数不等时跳转。标签本身不占指令字节。",
      bridge: "汇编器把标签转成分支所需的相对距离。CPU 执行时根据比较结果，在顺序地址和目标地址中选一个。",
      hints: [
        "先比较原来的 a0 和 a1，再为 a0 写结果。",
        "先写跳往 same 的分支。顺序路径写 0 后执行 ebreak，same 路径写 1。",
        "用 beq a0, a1, same 进入相等路径。不等路径写 addi a0, zero, 0，相等路径写 addi a0, zero, 1，两条路径各用 ebreak 停止。"
      ],
      type: "asm",
      starter: `# 在这里比较 a0 和 a1
# 不等路径：设置结果
ebreak

same:
  # 相等路径：设置结果
  ebreak`,
      cases: [
        { label: "7 和 7", regs: { x10: 7, x11: 7 }, expectRegs: { x10: 1 } },
        { label: "7 和 9", regs: { x10: 7, x11: 9 }, expectRegs: { x10: 0 } },
        { label: "−3 和 −3", regs: { x10: -3, x11: -3 }, expectRegs: { x10: 1 } }
      ],
      solution: `  beq a0, a1, same
  addi a0, zero, 0
  ebreak

same:
  addi a0, zero, 1
  ebreak`
    },
    {
      id: "rv-countdown",
      title: "循环执行 n 次",
      chapter: "asm",
      goal: "a0 给出非负次数 n。把 a1 从 0 开始，每轮加 2，共执行 n 轮。输入 3 时 a1 应为 6，输入 0 时 a1 应为 0。",
      lesson: "循环要决定何时进入、每次做什么、如何接近结束。这里用 a0 记剩余次数，每轮减 1。jal zero, loop 会跳回 loop，返回地址写到 zero 后被丢弃。",
      bridge: "每次跳回同一条指令，寄存器里保存的却是上一轮更新后的结果。程序靠分支改变 PC，靠寄存器保存进度。",
      hints: [
        "进入循环前把 a1 设为 0，先判断 a0 是否已经为 0。",
        "每次给 a1 加 2，再给 a0 加 −1，最后回到判断位置。",
        "在 loop 依次写 beq a0, zero, done、addi a1, a1, 2、addi a0, a0, -1、jal zero, loop。"
      ],
      type: "asm",
      starter: `  addi a1, zero, 0
loop:
  # 检查次数，更新 a1 和 a0，再跳回 loop
done:
  ebreak`,
      cases: [
        { label: "3 次 → 6", regs: { x10: 3, x11: 99 }, expectRegs: { x11: 6 } },
        { label: "0 次 → 0", regs: { x10: 0, x11: 99 }, expectRegs: { x11: 0 } },
        { label: "8 次 → 16", regs: { x10: 8, x11: 99 }, expectRegs: { x11: 16 } }
      ],
      solution: `  addi a1, zero, 0
loop:
  beq a0, zero, done
  addi a1, a1, 2
  addi a0, a0, -1
  jal zero, loop
done:
  ebreak`
    },
    {
      id: "rv-array-sum",
      title: "沿着地址遍历数组",
      chapter: "program",
      goal: "a0 是数组起始地址，a1 是元素个数。把所有 32 位整数加起来，结果放入 a0。示例数组 [3, −2, 7] 的和为 8。",
      lesson: "数组把同类型的元素连续存放。一个元素占 4 字节，访问下一个元素就把当前地址加 4。用一个寄存器指向待处理的元素，另一个记下剩余个数。空数组的和为 0。",
      bridge: "计算数组和的每一轮都要读内存，再把读出的值加到累计值。后面学流水线时，可以观察紧随 lw 的 add 何时能拿到这个数。",
      hints: [
        "可以让 a0 在循环中保存地址，用 t0 保存累计值，t1（x6）保存刚读到的元素。",
        "先判断 a1 是否为 0，再读数、累加、把 a0 加 4、把 a1 减 1，然后跳回循环。",
        "从 0(a0) 用 lw 读取 t1，累加用 add t0, t0, t1。在 done 用 addi a0, t0, 0 把结果放回 a0。"
      ],
      type: "asm",
      starter: `  addi t0, zero, 0
loop:
  beq a1, zero, done
  # 读一个元素，累加，再走到下一项
  jal zero, loop
done:
  addi a0, t0, 0
  ebreak`,
      cases: [
        { label: "[3, −2, 7] → 8", regs: { x10: 256, x11: 3 }, mem: { 256: 3, 260: -2, 264: 7, 268: 99 }, expectRegs: { x10: 8 } },
        { label: "[−9, 2] → −7", regs: { x10: 296, x11: 2 }, mem: { 296: -9, 300: 2, 304: 99 }, expectRegs: { x10: -7 } },
        { label: "空数组 → 0", regs: { x10: 288, x11: 0 }, mem: { 288: 99 }, expectRegs: { x10: 0 } }
      ],
      solution: `  addi t0, zero, 0
loop:
  beq a1, zero, done
  lw t1, 0(a0)
  add t0, t0, t1
  addi a0, a0, 4
  addi a1, a1, -1
  jal zero, loop
done:
  addi a0, t0, 0
  ebreak`
    },
    {
      id: "rv-call-return",
      title: "调用函数，再回到调用处",
      chapter: "program",
      goal: "主程序调用 twice 函数。函数把传进 a0 的数翻倍，然后回主程序。主程序再给 a0 加 1。输入 5 时输出 11。",
      lesson: "调用约定规定参数、结果和返回地址放在哪里。整数的第一个参数和返回值常用 a0，ra（x1）保存返回地址。jal ra, twice 保存下一条指令的地址，再跳到 twice。jalr zero, 0(ra) 跳回 ra 所指的位置，作为函数返回。",
      bridge: "普通分支只选下一条地址。调用既更新 PC，又把 PC + 4 写进 ra。返回时，PC 取自 ra。",
      hints: [
        "先填写主程序的调用，再填写 twice 的翻倍和返回。",
        "用 add a0, a0, a0 将整数翻倍。",
        "主程序首行写 jal ra, twice。函数中依次写 add a0, a0, a0、jalr zero, 0(ra)。"
      ],
      type: "asm",
      starter: `  # 调用 twice
  addi a0, a0, 1
  ebreak

twice:
  # 把 a0 翻倍，然后返回`,
      cases: [
        { label: "5 → 11", regs: { x10: 5 }, expectRegs: { x10: 11 } },
        { label: "−4 → −7", regs: { x10: -4 }, expectRegs: { x10: -7 } },
        { label: "0 → 1", regs: { x10: 0 }, expectRegs: { x10: 1 } }
      ],
      solution: `  jal ra, twice
  addi a0, a0, 1
  ebreak

twice:
  add a0, a0, a0
  jalr zero, 0(ra)`
    },
    {
      id: "rv-save-return-address",
      title: "在栈里保存返回地址",
      chapter: "program",
      goal: "补全 add_two，使它调用 inc 两次，然后回到主程序。主程序再加 10。输入 4 时输出 16，返回后 sp 应恢复为 512。",
      lesson: "栈是一段临时内存，后申请的空间先释放。sp（x2）保存栈顶地址。RISC-V 的标准整数调用约定要求栈向低地址增长，并以 16 字节对齐。add_two 的两次调用都会改写 ra，因此它需要先保存返回主程序的地址。",
      bridge: "嵌套调用把 jal、jalr 和内存读写连起来。先用 sw 把返回地址保存到内存，执行完内层函数后，再用 lw 恢复。",
      hints: [
        "先让 sp 减 16，给 add_two 留出自己的栈空间。",
        "在第一次 jal 前把 ra 写入 12(sp)。两次调用之后，从同一位置读回 ra，再让 sp 加 16。",
        "在两次 jal 前写 addi sp, sp, -16、sw ra, 12(sp)，两次 jal 后写 lw ra, 12(sp)、addi sp, sp, 16。"
      ],
      type: "asm",
      starter: `  jal ra, add_two
  addi a0, a0, 10
  ebreak

add_two:
  # 申请栈空间并保存 ra
  jal ra, inc
  jal ra, inc
  # 恢复 ra 并释放栈空间
  jalr zero, 0(ra)

inc:
  addi a0, a0, 1
  jalr zero, 0(ra)`,
      cases: [
        { label: "4 → 16，sp 恢复为 512", regs: { x10: 4, x2: 512 }, expectRegs: { x10: 16, x2: 512 } },
        { label: "−12 → 0，sp 恢复为 512", regs: { x10: -12, x2: 512 }, expectRegs: { x10: 0, x2: 512 } },
        { label: "0 → 12，sp 恢复为 512", regs: { x10: 0, x2: 512 }, expectRegs: { x10: 12, x2: 512 } }
      ],
      solution: `  jal ra, add_two
  addi a0, a0, 10
  ebreak

add_two:
  addi sp, sp, -16
  sw ra, 12(sp)
  jal ra, inc
  jal ra, inc
  lw ra, 12(sp)
  addi sp, sp, 16
  jalr zero, 0(ra)

inc:
  addi a0, a0, 1
  jalr zero, 0(ra)`
    },
    {
      id: "rv-series-debug",
      title: "调通数列求和程序",
      chapter: "program",
      goal: "修复 sum_to，使它计算 1 + 2 + … + n。n 由 a0 提供且为非负整数，结果返回 a0，并由主程序写入 a1 指向的地址。n = 10 时得到 55，n = 0 时得到 0。",
      lesson: "先单步看 n = 1 时的 t0（当前要加的数）和 t1（到目前为止的和）。原程序在 t0 等于 n 时提前退出，漏掉了最后一项。n 为 0 时，应该在任何累加之前直接返回 0。",
      bridge: "单步执行时，每条分支都能从寄存器和 PC 的变化来解释。这段程序还可以用来观察流水线里 add 对前一条指令结果的依赖，以及分支跳转后取指地址如何改变。",
      hints: [
        "先用 n = 1 看循环第一条指令。为什么 t1 还为 0，程序就走到了 done？",
        "把 t0 等于 n 的判断放到累加之后。进入 loop 之前，把 n = 0 单独送到 done。",
        "初始化后加 beq a0, zero, done。loop 内先 add t1, t1, t0，再 beq t0, a0, done，之后递增 t0 并跳回 loop。"
      ],
      type: "asm",
      starter: `  jal ra, sum_to
  sw a0, 0(a1)
  ebreak

sum_to:
  addi t0, zero, 1
  addi t1, zero, 0
loop:
  beq t0, a0, done
  add t1, t1, t0
  addi t0, t0, 1
  jal zero, loop
done:
  addi a0, t1, 0
  jalr zero, 0(ra)`,
      cases: [
        { label: "n = 10 → 55，写入 256", regs: { x10: 10, x11: 256 }, mem: { 256: 100 }, expectRegs: { x10: 55 }, expectMem: { 256: 55 } },
        { label: "n = 0 → 0，写入 272", regs: { x10: 0, x11: 272 }, mem: { 272: 100 }, expectRegs: { x10: 0 }, expectMem: { 272: 0 } },
        { label: "n = 1 → 1，写入 288", regs: { x10: 1, x11: 288 }, mem: { 288: 100 }, expectRegs: { x10: 1 }, expectMem: { 288: 1 } },
        { label: "n = 4 → 10，写入 304", regs: { x10: 4, x11: 304 }, mem: { 304: 100 }, expectRegs: { x10: 10 }, expectMem: { 304: 10 } }
      ],
      solution: `  jal ra, sum_to
  sw a0, 0(a1)
  ebreak

sum_to:
  addi t0, zero, 1
  addi t1, zero, 0
  beq a0, zero, done
loop:
  add t1, t1, t0
  beq t0, a0, done
  addi t0, t0, 1
  jal zero, loop
done:
  addi a0, t1, 0
  jalr zero, 0(ra)`
    }
  ];

  // lessons/assembly-steps.js
  var assemblySteps = {
    "rv-read-addi": {
      prior: "你用程序计数器找过下一条指令，也用一排开关写过由 0 和 1 组成的数。",
      next: "把长串 0 和 1 换成更短的写法，再从取到的指令中找到一个指定的数。",
      example: "从 0x00800313 左侧取三位，得到 008。这个常数等于十进制 8。",
      review: "first-program",
      lesson: "PC 是程序计数器，告诉处理器这次去哪里取指令。一生一芯 F5 的简化处理器按指令所在的格子编号，顺着走是 0、1、2。本关用 RV32I，也就是 RISC-V 的 32 位基础整数指令集，地址按字节编号。一条指令占四个字节，顺着走的起始地址就是 0、4、8。取到的 32 位数字叫机器码。每四个二进制位可写成一个十六进制数字，所以屏幕显示八位十六进制数。addi 机器码最左侧的三个数字表示指令自带的数，叫立即数。",
      bridge: "从机器码里认出指令名、要读写的位置和立即数，叫译码。接下来会用到这些信息，决定去哪里取数、算完往哪里写。",
      question: "PC 为 0。地址 0 显示 0x01400513，地址 4 显示 0x00100073。当前这条 addi 的立即数是多少？用十进制填写。",
      before: [
        {
          id: "rv-byte-size",
          title: "数一数一个字节有几位",
          chapter: "cpu",
          type: "choice",
          goal: "把两个四位数认成一个字节。",
          prior: "你用四个开关写过四位二进制数。",
          next: "把一条长指令按字节分组，便于找地址。",
          lesson: "每个 0 或 1 叫一位。8 位组成 1 字节，内存里的每个地址对应一个字节的位置。下面这行从左到右写了两组，每组 4 位。",
          worked: "把 0011 1000 0110 1110 分成 00111000 和 01101110。两组各有八位，所以一共是两个字节。",
          bridge: "实验中一条指令有 32 位，占四个字节。因此上一条指令从地址 0 开始时，顺着执行的下一条从地址 4 开始。",
          prompt: "把 0101 0011 合在一起，一共有几个字节？",
          options: ["1 字节", "2 字节", "8 字节"],
          correct: 0,
          explanations: ["两组各 4 位，一共 8 位，刚好是一个字节。", "中间的空格只为了好数。要凑够 16 位才是两个字节。", "一共有 8 位，也就是一个字节。"],
          hints: ["从左向右一位一位数。", "空格左右各 4 位，一共 8 位。", "8 位组成 1 字节，选 1 字节。"]
        },
        {
          id: "rv-hex-prefix",
          title: "认出 0x 后面怎么数",
          chapter: "cpu",
          type: "number",
          goal: "读出一个两位十六进制数。",
          prior: "你知道四个二进制位可以表示从 0 到 15。",
          next: "用一个十六进制数字替代四个二进制位，缩短机器码。",
          lesson: "日常十进制的两位数，左位算几组 10。写成十六进制时，左位算几组 16。十六进制还用 A、B、C、D、E、F 分别表示 10 到 15。开头的 0x 只用来标明进制。",
          bridge: "调试画面常用十六进制写指令、地址和寄存器里的值。知道 0x 的作用，就能和题目中的十进制数对照。",
          worked: "0x12 = 1 × 16 + 2 = 18。",
          example: "待换算的数字：0x1A",
          question: "这个数等于十进制多少？",
          answer: 26,
          hints: ["先把 0x 当成记号，剩下 1 和 A。", "左边的 1 算一组 16，A 表示 10。", "16 + 10 = 26。"]
        },
        {
          id: "rv-find-high-digits",
          title: "从长数字里找出要读的部分",
          chapter: "cpu",
          type: "choice",
          goal: "从屏幕上显示的机器码里找出最高 12 位。",
          prior: "你刚读过由 0x 开头的十六进制数。",
          next: "按位数截取机器码的一部分。",
          lesson: "屏幕按从高位到低位显示机器码。每个十六进制数字对应 4 位二进制数，所以 12 位就是三个十六进制数字。",
          worked: "看 0x02900513 时，先略过 0x，再从左往右取三个数字，得到 029。开头的 0 也算一位。",
          bridge: "接下来会把找到的三位转回十进制，知道 CPU 要用的立即数。",
          prompt: "0x01700313 的最高 12 位对应哪三个十六进制数字？",
          options: ["313", "017", "170"],
          correct: 1,
          explanations: ["313 在最右边，对应最低 12 位。", "去掉开头的进制记号，从左边数三位，正好是 017。", "0x 后第一个 0 表示高位上的 0，截取时也要算上。"],
          hints: ["记号 0x 不占机器码的位。", "最高的三位，从写出来的数字最左侧开始数。", "从 01700313 的左边取三位，选 017。"]
        }
      ]
    },
    "rv-wire-addi": {
      prior: "刚才你只接了加法的第二个输入，在指令里找到了要加的数。",
      next: "让加法电路接到这个数，并把计算结果写回指定的寄存器。",
      example: "addi x10, x5, 2。若 x5 里放着 7，就让运算电路算 7 + 2，把 9 写进 x10。",
      review: "rv-one-control",
      lesson: "寄存器像处理器里的编号格子，x5、x10 是格子的名字。ALU 是做加法、减法等运算的电路。执行 addi 时，电路从源寄存器读出一个数，再取指令里的立即数作为第二个数。最后把和写入目标寄存器。实验台上的 rs2 指第二个源寄存器，后面的指令会用到。",
      bridge: "之前你用选择器挑过一路输入，现在用同样的方法控制哪个值进入运算电路，以及哪个结果写回寄存器。",
      before: [
        {
          id: "rv-read-one-line",
          title: "先读一行加法指令",
          chapter: "cpu",
          type: "choice",
          goal: "找出哪一格取数、加多少、结果放哪。",
          prior: "你知道立即数直接写在指令里。",
          next: "按文字读一条指令，再根据读法设置电路。",
          lesson: "汇编把机器码写成容易读的文字。addi 表示给寄存器里的数加一个立即数。指令名后有三部分，用逗号隔开，依次是结果放哪、从哪读、再加多少。",
          worked: "x6 原来装着 4。执行 addi x7, x6, 2，先从 x6 取 4，再加 2，把 6 存进 x7。",
          bridge: "加法需要两个输入，指令同时规定了结果该写回哪一个位置。",
          prompt: "x5 里是 6。执行 addi x10, x5, 3 后，哪个格子里会放新结果，结果是多少？",
          options: ["x5 里放 9", "x10 里放 3", "x10 里放 9"],
          correct: 2,
          explanations: ["x5 是第二个位置，提供旧值 6，x10 才接收结果。", "3 是要加的数。还要加上 x5 里的 6。", "从 x5 读到 6，加 3，写入排第一的 x10。"],
          hints: ["先分清格子的名字和格子里的数。", "第二个位置读出 6，最后一个位置给出 3。", "6 + 3 = 9，结果送到第一个位置 x10。"]
        },
        {
          id: "rv-one-control",
          title: "接入要加的那个数",
          chapter: "cpu",
          type: "datapath",
          instruction: "addi",
          presetControl: ["", "add", "alu", "off"],
          prior: "你刚读过一行加法，知道最后的 3 就是要加的数。",
          next: "让电路自己去这条指令里取 3。",
          goal: "补上通往“第二个操作数”的那根线，使 7 加 3 得到 10。",
          lesson: "操作数就是拿来计算的数。第一个已经取到了 7。看指令 addi x5, x1, 3，要加的 3 直接写在里面，这样的数叫立即数。",
          worked: "如果指令最后写 2，把“指令中的立即数”连到运算电路，第二个输入就会是 2。",
          bridge: "下一关四根控制线都由你来接。你可以回到本关看它们怎样配合。",
          hints: ["先找第一行右边尚未接线的“第二个操作数”。", "看加号右边的 3 从哪里来。", "从“指令中的立即数”右侧圆点拖到“第二个操作数”左端。结果会显示 x5 = 10。"],
          review: "rv-read-one-line"
        }
      ]
    },
    "rv-first-addi": {
      prior: "你读过 addi、改过它的最后一个数，并看过 x10 里的结果随之变化。",
      next: "自己从空行写出一条指令，让 x10 得到指定的数。",
      example: "先输入 addi a0, zero, 7，再点“单步执行”。你会看到 x10（a0）从 0 变成 7。",
      review: "rv-edit-addi",
      lesson: "a0 和 x10 是同一个寄存器的两个名字，zero 和 x0 则是同一个永远读出 0 的寄存器。写完指令后先单步执行一条，看结果是否进入 a0。行首的 # 表示注释，这行留给人看。ebreak 让本实验的模拟器停下来。",
      bridge: "你写的汇编会被翻译为机器码。CPU 再按机器码中指明的位置取数，计算并写回结果。",
      before: [
        {
          id: "rv-edit-addi",
          title: "只改一处，让结果从 5 变成 8",
          chapter: "cpu",
          type: "asm",
          goal: "试跑原程序，再只改第 1 行最后一个数，使 a0 变成 8。",
          prior: "你能读懂一行 addi 的三个位置，也设置过加法电路。",
          next: "先在现成代码中改一个数，再尝试自己写整行。",
          lesson: "a0 就是 x10。zero 就是 x0，永远读出 0。先点“单步执行”，看 a0 里得到几。然后把第 1 行最后一个数改掉，再点“运行到结束”。ebreak 是让实验停下来的指令。",
          worked: "想让 addi a0, zero, 2 写出 9，就把最后的 2 改成 9。新指令是 addi a0, zero, 9，执行后 a0 得到 0 + 9 = 9。",
          bridge: "只改最后一个数，就只改变加法的第二个输入。",
          starter: `addi a0, zero, 5
ebreak`,
          cases: [{ label: "运行后 a0 应等于 8", expectRegs: { x10: 8 } }],
          solution: `addi a0, zero, 8
ebreak`,
          hints: ["用起步程序点一次「单步执行」，在寄存器区找 x10 / a0 的数。", "只改第 1 行第二个逗号后面的数，把 5 换成 8。", "第 1 行应是 addi a0, zero, 8。再点「运行到结束」，看看 a0。"]
        }
      ]
    },
    "rv-add-registers": {
      starter: `add a0, a0, a1
# 在这里把刚得到的和减 1
ebreak`,
      hints: ["选第一组输入，单步一次。看 a0 从 6 变成多少。", "现在和已在 a0。要减 1，可以加上负数 −1。", "在 ebreak 上面新写一行 addi a0, a0, -1。"],
      prior: "你已经用 addi 把一个数存进 a0，也会读带负数的二进制写法。",
      next: "用两个寄存器里现成的数做一次加法，再用 addi 把结果减 1。",
      example: "a0 = 4，a1 = −6。先用 add a0, a0, a1 得到 −2，再用 addi a0, a0, -1 得到 −3。",
      review: "twos-complement",
      lesson: "a1 是 x11 的另一个名字。add a0, a0, a1 先读 a0 和 a1 的原值，再把它们的和写进排第一的 a0。接着，addi 可以用负数，例如加 −1 就是减 1。每组选项里的输入已经放进寄存器，可以直接读取。",
      bridge: "两条指令共用加法电路。add 的第二个输入来自寄存器，addi 的第二个输入来自指令。"
    },
    "rv-bit-operations": {
      starter: `andi a0, a0, 15
# 在这里把 a0 左移两位
ebreak`,
      hints: ["选 0x3B 这组，单步一次，看 a0 变成 11。", "11 的二进制是 1011。向左挪两格，末尾补 00，变成 101100。", "在 ebreak 上面加 slli a0, a0, 2，再「运行到结束」看 a0。"],
      prior: "你已经用两条指令接力，第一步写出的结果能被第二步使用。",
      next: "把前一步加法换成逐位保留，再把结果整体向左移动。",
      example: "0x2D 最右一个十六进制数字是 D，也就是 13。清掉其余位后，向左挪两格得到 13 × 4 = 52（0x34）。",
      review: "both-switches",
      lesson: "最低四位是二进制数最右边四位。按位与会把两个数对应位置两两相比，只有两位都是 1 时结果才亮。andi 里的 15 写成二进制是 1111，只让最右边四位原样通过。slli 最后写 2，就是把所有位向左挪两格，右侧补两个 0。",
      bridge: "与门可以逐位保留数据，移位电路可以移动整排数据。译码器根据指令名字选中对应的运算。",
      before: [
        {
          id: "rv-mask-by-hand",
          title: "用四个 1 留下右边四位",
          chapter: "asm",
          type: "choice",
          goal: "逐位比较，选出只保留右边四位的结果。",
          prior: "你用过两盏都亮才输出 1 的与门。",
          next: "重复同样的比较，把部分二进制位留下。",
          lesson: "把二进制数 1011 0110 和 0000 1111 对齐。对齐的两位都为 1 时，对应的一位才写 1。",
          worked: "将 1100 0011 与 0000 1111 对齐。左四位和 0 做与，清成 0000。右四位和 1 做与，保留 0011，结果为 0000 0011。",
          bridge: "andi 可以一次对寄存器里的所有位置做这种比较。",
          prompt: "1011 0110 与 0000 1111 的结果是哪一个？",
          options: ["1011 0000", "0000 0110", "1011 1111"],
          correct: 1,
          explanations: ["只有右边四位碰到 1，有机会留下，左边四位都要清掉。", "左边都和 0 做与，结果为 0，右边都和 1 做与，保留 0110。", "只要有一个 1 就写 1 是按位或，这里需要两个都是 1。"],
          hints: ["先看左半边，它们都和 0 比。", "右半边都和 1 做与，所以保留原来的数。", "选 0000 0110。"]
        }
      ]
    },
    "rv-memory-word": {
      starter: `lw t0, 0(a0)
addi t0, t0, 1
# 在这里把 t0 写到下一个整数的位置
ebreak`,
      hints: ["第一组单步两次，看 t0 从 17 变为 18，内存[260] 仍是 99。", "写入用 sw。源是 t0，目的地址是 a0 往后 4 字节。", "在 ebreak 前写 sw t0, 4(a0)。再运行，观察内存[260]。"],
      prior: "你刚从两种标法中分清地址与内容，也算过下一个四字节数值的位置。",
      next: "从内存取一个数到寄存器，加 1，并把结果存到紧挨着的下一个位置。",
      example: "a0 = 320，地址 320 里的数为 9。lw t0, 0(a0) 把 9 读进 t0，加 1 后用 sw t0, 4(a0) 把 10 存到地址 324。",
      review: "rv-next-word-address",
      lesson: "内存里的每个地址对应一个字节。题里要读写的整数占四个字节，也叫一个字。lw 把一个字从内存读到寄存器，sw 把一个字从寄存器写到内存。在 4(a0) 中，a0 里装着起始地址，4 说明往后再走四个字节。中间结果可以暂放在 t0，也就是 x5。",
      bridge: "加法电路先算出内存地址，再由内存按地址读或写。",
      before: [
        {
          id: "rv-address-or-value",
          title: "地址是位置，数据是里面的数",
          chapter: "asm",
          type: "choice",
          goal: "辨认一个数值究竟是内存位置，还是那里存放的内容。",
          prior: "你一直在按名字找寄存器，再读取里面的数。",
          next: "让寄存器里的一个数引你找到内存位置。",
          lesson: "一个内存地址就像一个书架格子的号码。寄存器 a0 可以先保存格子号码，再用读取指令去那个位置拿内容。",
          worked: "a0 里是 144，内存里从地址 144 开始存着整数 56。先从 a0 读到地址 144，再按这个地址找内容，读出的数是 56。",
          bridge: "处理器先读寄存器获得地址，再按地址去内存读数据，这是两个连续动作。",
          prompt: "a0 里装着 100，内存地址 100 起存放的整数是 37。到 a0 指的位置取数，读出来的是多少？",
          options: ["100", "37", "0"],
          correct: 1,
          explanations: ["100 是用来找位置的地址。到那里还要读出内容。", "通过寄存器找到地址 100，再从那个位置读出的数是 37。", "从 a0 指的地址起读数，题目已经给出了那里的内容 37。"],
          hints: ["先看 a0 指向哪里。", "已经找到地址 100，再看这个位置里存了什么。", "地址 100 起的整数是 37。"]
        },
        {
          id: "rv-next-word-address",
          title: "跨过四个字节找下一项",
          chapter: "asm",
          type: "number",
          goal: "根据一个整数占的空间，算出紧挨着的下一个整数地址。",
          prior: "地址是位置的编号，读数据要先找到位置。",
          next: "用基址加偏移描述内存里的位置。",
          lesson: "程序里每个地址对应 1 字节。如果一个四字节的整数从 100 开始，就占用地址 100、101、102、103。下一个整数从 104 开始。",
          bridge: "软件写下起始地址和要往后走的距离，硬件替它们做一次加法。",
          worked: "起始地址 240，接着往后 4 个字节，下一个整数地址是 244。",
          example: "当前整数的起始地址为 260，占 4 个字节。",
          question: "下一个紧挨着的整数从哪个地址开始？",
          answer: 264,
          hints: ["先从地址 260 算起。", "这一项占了 260、261、262、263。", "下一个地址是 260 + 4 = 264。"]
        }
      ]
    },
    "rv-wire-lw": {
      prior: "你已经用 lw 从内存取过数据，也算过起始地址加偏移。",
      next: "在电路里接出 lw：先算地址，然后把取回的内容送进目标寄存器。",
      example: "lw x10, 4(x5)。若 x5 里是 100、地址 104 里是 27，加法电路输出 104，x10 最后得到 27。",
      review: "rv-memory-word",
      lesson: "遇到 lw x10, 4(x5)，先从 x5 取起始地址，再加指令给出的 4。内存按算出的地址给出一个字。选择寄存器写入来源时，要送入内存交回的内容。",
      bridge: "从前接 addi 时，寄存器接收加法结果。现在加法结果先拿去找内存，寄存器得到从那里取回的值。"
    },
    "rv-little-endian": {
      starter: `lbu t0, 0(a0)
# 在这里把 t0 的最低字节写回最高地址的那一格
lw a1, 0(a0)
ebreak`,
      hints: ["单步执行 lbu，先看 t0 读出的字节。", "四格的偏移从 0 到 3。要改最后一格，用 sb 写偏移 3，随后已写好的 lw 会读回四格。", "在 lbu 与 lw 中间写 sb t0, 3(a0)，再运行。"],
      prior: "你已经按地址读过一个四字节整数，并弄清它在连续四个位置上怎样排列。",
      next: "只读取和改写其中一个字节，再用 lw 看整字发生什么变化。",
      example: "一个字是 0x11223344，内存从低地址到高地址依次放 44、33、22、11。把 44 复制到最后一个位置，整字变成 0x44223344。",
      review: "rv-byte-layout",
      lesson: "小端顺序把屏幕上最右边的两位十六进制数字放在最低地址。lbu 一次只读一个字节，结果剩余的高位补 0。sb 也只写一个字节，取源寄存器里最低的 8 位。lw 会把四个字节作为一个整字读回。",
      bridge: "运算电路仍然先算出地址。读写一个字节时，内存只需访问这个地址上的八位。",
      before: [
        {
          id: "rv-byte-layout",
          title: "给四个字节排座位",
          chapter: "asm",
          type: "choice",
          goal: "从四字节整数找出某个地址实际存放的字节。",
          prior: "你知道一个字节用两位十六进制数字表示，四个字节占四个连续地址。",
          next: "知晓排列顺序后，就能只改其中一格。",
          lesson: "小端顺序是本实验存放多字节数据的方式。若屏幕显示 0x12345678，从最低地址往后，四格里依次是 78、56、34、12。注意按两位一组搬动，每组里面的顺序不变。",
          worked: "把 0x10203040 从地址 400 开始存放，400、401、402、403 依次得到 40、30、20、10。读地址 402 得到 0x20。",
          bridge: "用基址加偏移可以单独取得四格里的任何一格。",
          prompt: "整数 0x89ABCDEF 从地址 300 开始按小端顺序存放。地址 301 是哪个字节？",
          options: ["AB", "EF", "CD"],
          correct: 2,
          explanations: ["AB 排在第三格，对应地址 302。", "EF 是最低有效字节，放在第一格地址 300。", "最低地址先放 EF，往后一格就是 CD，位于地址 301。"],
          hints: ["先把长数字分成 89、AB、CD、EF 四组。", "从地址 300 向后放 EF、CD、AB、89。", "第 2 格是地址 301，存的是 CD。"]
        }
      ]
    },
    "rv-wire-beq": {
      prior: "你会用加减电路处理两个数，也知道程序通常按每条四字节往下执行。",
      next: "让两个数的比较结果决定接下来按顺序走，还是跳到另一个地址。",
      example: "当前指令在地址 40，目标在地址 52。两数相等就从 52 取下一条，不等就从 44 取。",
      review: "program-counter",
      lesson: "beq 是比较两个寄存器是否相等的指令。实验电路把这两个数相减，结果为 0 就表示相等。相等时，下一个程序计数器地址是题目给出的跳转目标，否则继续向后走四字节。",
      bridge: "上一个接线题让计算结果进入寄存器。这次计算决定去哪个地址取下一条，数据寄存器和内存都不需要写入。"
    },
    "rv-branch": {
      starter: `# 在这里比较 a0 和 a1，相等就跳到 same
addi a0, zero, 0
ebreak
same:
  addi a0, zero, 1
  ebreak`,
      hints: ["两条路线已经写好。第一组是 7 和 7，请找让 a0 变为 1 的那一行。", "那行上方写着 same:。比较相等就该从这里继续。", "在程序开头写 beq a0, a1, same。分别用一组相等和一组不等的输入单步看下一条。"],
      prior: "你接过 beq 的比较电路，也跟着标签走过相等或不等的路线。",
      next: "两条路线已经分别写好了 0 和 1。这次补上决定走哪条路的比较指令。",
      example: "beq a0, zero, empty。若 a0 里是 3，继续读下一行。若 a0 里是 0，跳到 empty: 标签所在处。",
      review: "rv-follow-label",
      lesson: "标签是给一处程序位置起的名字，写成 same:。分支指令在同一行写要比较的两个寄存器，再写标签名。比较相等时，执行从标签后开始。不等时，执行紧接着的下一行。用 ebreak 可以让每条路线各自结束。",
      bridge: "程序可以用标签写出路线，不必亲自计算目的地址。汇编时会把标签换成机器码需要的地址距离。",
      before: [
        {
          id: "rv-follow-label",
          title: "标出下一行从哪儿执行",
          chapter: "asm",
          type: "choice",
          goal: "看 a0 的值，选出 beq 之后会执行的那行。",
          prior: "你知道 beq 在两个值相等时跳转。",
          next: "用标签给跳转的目的地起名字。",
          lesson: "这段程序先执行 beq a0, zero, empty。下一行是 addi a1, zero, 1。更下面的 empty: 后面是 addi a1, zero, 0。empty: 是位置名，占用的指令字节数为零。",
          worked: "对同一段程序，若 a0 为 4，a0 和 zero 不相等。比较完成后紧接着执行 addi a1, zero, 1。",
          bridge: "看一次下一行怎么选，再写自己的两条路线。",
          prompt: "当前 a0 为 0。刚执行完 beq，马上会执行哪一行？",
          options: ["addi a1, zero, 1", "addi a1, zero, 0", "还要执行一次 beq"],
          correct: 1,
          explanations: ["这是比较不相等时顺序执行的一行。当前 a0 和 zero 相等。", "比较相等会跳到 empty:，下一条指令给 a1 写 0。", "标签指向 empty: 后的指令。这里没有回到 beq 的跳转。"],
          hints: ["zero 读出来是 0。", "两边都是 0，所以去 empty:。", "选 empty: 后面的 addi a1, zero, 0。"]
        }
      ]
    },
    "rv-countdown": {
      starter: `  addi a1, zero, 0
loop:
  beq a0, zero, done
  # 在这里给累计值 a1 加 2
  addi a0, a0, -1
  jal zero, loop
done:
  ebreak`,
      hints: ["上一关一趟要更新两个数。当前程序已经给剩余次数 a0 减了 1，单步走一趟，看哪个数一直没有增加。", "在 beq 后、减次数之前，用 addi 把 2 加到累计值 a1。", "在注释下方写 addi a1, a1, 2，用第一组输入再走一趟，看 a1 从 0 变成 2。"],
      prior: "你会在分支前读寄存器并判断走哪条路线，也推过一次计数更新。",
      next: "把跳转目标设在前面，重复同一段代码，直到计数减为 0。",
      example: "从剩余 2 次、结果 0 开始。第一趟变成剩余 1 次、结果 2。第二趟变成剩余 0 次、结果 4。下一次检查就结束。",
      review: "rv-count-one-pass",
      lesson: "把剩余次数放在 a0，累计值放在 a1。每次先用 beq 检查剩余次数是否为 0。次数不为 0 时，给 a1 加 2、给 a0 减 1，再用 jal zero, loop 跳回 loop 标签。这里把 jal 的目标寄存器写成 zero，返回位置会被丢弃。",
      bridge: "每趟执行的指令一样，寄存器保存的剩余次数和累计值会不断变化。",
      before: [
        {
          id: "rv-count-one-pass",
          title: "用笔走一趟循环",
          chapter: "asm",
          type: "choice",
          goal: "同时跟住剩余次数和累计值。",
          prior: "你会判断什么时候跳到另一处程序位置。",
          next: "在跳回去之前更新两个寄存器。",
          lesson: "每趟开始前检查还剩几次。如果仍有次数，就给累计值加 2，并把剩余次数减 1，然后回到检查的位置。",
          worked: "还剩 4 次、累计 0 时，做完一趟就还剩 3 次、累计 2。回到开头，再检查还有没有次数。",
          bridge: "写循环前先列一行状态，可以一眼看出哪些数应当变化。",
          prompt: "当前还剩 2 次，累计值是 6。完成这一趟以后，两个数变成多少？",
          options: ["还剩 2 次，累计 8", "还剩 0 次，累计 10", "还剩 1 次，累计 8"],
          correct: 2,
          explanations: ["累计值加对了，但次数也要减 1，否则无法结束。", "这需要执行两趟，题目只问一趟后。", "先给 6 加 2 得到 8，再把 2 减 1 得到 1。"],
          hints: ["先从累计值 6 开始。", "累计加 2，次数减 1，只做一遍。", "还剩 1 次，累计值是 8。"]
        }
      ]
    },
    "rv-array-sum": {
      starter: `  addi t0, zero, 0
loop:
  beq a1, zero, done
  lw t1, 0(a0)
  # 在这里把刚读到的 t1 加进累计值 t0
  addi a0, a0, 4
  addi a1, a1, -1
  jal zero, loop
done:
  addi a0, t0, 0
  ebreak`,
      hints: ["用第一组输入单步三次，看 t1 从地址 256 读到了第一个元素 3。", "地址前移和次数减 1 已经写好。需要在读完 t1 之后更新累计值 t0。", "在 lw 后面写 add t0, t0, t1。单步看第一趟总和变为 3，再运行到结束。"],
      prior: "你已经推过数组的一趟循环，会同时更新地址、剩余项数和累计值。",
      next: "把一趟的动作写成汇编。每趟都用相同的代码处理下一项，直到没有剩余项。",
      example: "数组 [5, 7] 从地址 400 开始，先从 400 读 5，再从 404 读 7，剩余项变成 0 时得到 12。",
      review: "rv-array-one-pass",
      lesson: "数组就是在内存里挨着存放的一串同类型数据。本题每项占四字节。每趟先判断还有没有项，再读当前地址、把取到的值加进总和、把地址加 4、把剩余项数减 1。t1 是 x6，可以暂放刚读出的数。",
      bridge: "从内存取出的值马上会被后面的加法用到。学习流水线时，你会观察这两条指令如何接力。",
      before: [
        {
          id: "rv-array-one-pass",
          title: "把数组循环走一趟",
          chapter: "program",
          type: "choice",
          goal: "更新下一项的地址、剩余项数和累计值，再决定是否继续。",
          prior: "你会跨过四个字节找下一个整数，也会用剩余次数结束循环。",
          next: "把读内存和循环计数接起来，一趟处理一个整数。",
          lesson: "手里记三个数，分别是当前要读的地址、剩余项数、累计值。剩余项数为零就结束。还有项时，先从当前地址取数加进累计值，再把地址加 4、剩余项数减 1。",
          worked: "当前地址 240，还剩 2 项，累计 3。地址 240 存着 7。这趟读到 7，累计变成 10，地址走到 244，还剩 1 项，下一趟继续。",
          bridge: "接下来把这三项分别交给寄存器保存，再用读取指令和加法更新它们。",
          prompt: "当前地址 320，还剩 1 项，累计 6。地址 320 存着 5。处理完这一项回到开头检查时，三个数是什么？接下来怎么走？",
          options: ["地址 321，剩 0 项，累计 11，结束", "地址 324，剩 0 项，累计 11，结束", "地址 324，剩 1 项，累计 11，继续"],
          correct: 1,
          explanations: ["这一项占四个字节，地址应走到 324。", "从 320 读到 5 后，累计变成 11。地址前移四字节，项数减到零，所以下次检查时结束。", "读完一项后，剩余项数应从 1 减到 0。"],
          hints: ["先从地址 320 读数，给累计值 6 加上 5。", "一个整数占四字节，下一个位置是 324。处理了一项，剩余项数减 1。", "地址 324，剩 0 项，累计 11。回到开头时结束。"]
        }
      ]
    },
    "rv-call-return": {
      starter: `  jal ra, twice
  addi a0, a0, 1
  ebreak
twice:
  add a0, a0, a0
  ebreak  # 暂停在函数里，把这条停机指令换成返回指令`,
      hints: ["用第一组输入单步两次，a0 已翻倍。看 ra 保存了主程序中哪一行的地址。", "twice 末尾暂时停机。要回到主程序加 1，下一条从 ra 保存的地址继续。", "保留主程序的 ebreak，只把 twice 末尾的 ebreak 换成 jalr zero, 0(ra)。"],
      prior: "你用跳转重复过一段代码，也算出跳转指令后面的那条指令在什么位置。",
      next: "跳去执行一段可重复使用的代码，然后回到刚才约定的位置继续。",
      example: "在地址 12 调用 twice，ra 记下地址 16。若 a0 原来是 3，twice 把它变成 6，随后回到地址 16 继续。",
      review: "rv-next-after-call",
      lesson: "函数是一段可从不同位置跳去执行、做完还能回来的代码。jal ra, twice 跳到 twice 的同时，把下一条指令的位置写进 ra（x1）。用 jalr zero, 0(ra) 就能跳回刚才保存的位置。在本关，用同一个 a0 交给函数输入并取回结果。",
      bridge: "调用会改变下一次取指的位置，同时把调用者接下来该执行的地址记进 ra。函数返回时还能沿着这个地址回来。",
      before: [
        {
          id: "rv-next-after-call",
          title: "先记下回来接着做哪一步",
          chapter: "program",
          type: "number",
          goal: "计算一条函数调用会保存的返回地址。",
          prior: "你知道实验里的每条指令占四字节，也用跳转改变过下一条指令地址。",
          next: "跳转前把原来的下一步记在寄存器里。",
          lesson: "jal ra, work 把顺序执行时的下一条指令地址记在 ra，然后再去 work。这个保存下来的地址叫返回地址。",
          bridge: "函数结束时再读 ra，就知道从哪个地址接着执行。",
          worked: "位于地址 40 的 jal ra, work 会先把 44 存入 ra，随后跳到 work。",
          example: "地址 20：jal ra, work\n地址 68：work 标签的位置",
          question: "跳过去以后，ra 中保存的是哪个地址？",
          answer: 24,
          hints: ["先找跳转之前，原本顺序执行的下一条。", "当前地址为 20，一条指令占 4 字节。", "ra 写入 20 + 4 = 24。"]
        }
      ]
    },
    "rv-save-return-address": {
      starter: `  jal ra, add_two
  addi a0, a0, 10
  ebreak
add_two:
  addi sp, sp, -16
  sw ra, 12(sp)
  jal ra, inc
  jal ra, inc
  ebreak  # 暂停观察，把这一条换成取回旧 ra 的指令
  addi sp, sp, 16
  jalr zero, 0(ra)
inc:
  addi a0, a0, 1
  jalr zero, 0(ra)`,
      hints: ["保存旧 ra 的 sw 已写好。单步走过两次 inc，当前 ra 指向 add_two 内部。", "找到标有「暂停观察」的 ebreak。回主程序前，要从刚才存旧地址的 12(sp) 读回 ra。", "只把这条临时的 ebreak 换成 lw ra, 12(sp)。后面的两条会恢复 sp 并返回。"],
      prior: "你已经用 ra 返回过一次，也找到了把旧返回地址暂存在栈里的位置。",
      next: "让一个函数连续调用两个内层函数，在最后一次返回前找回自己的旧返回地址。",
      example: "sp 原为 384，先减 16 得到 368。把 ra 存到 12(sp)，实际地址是 380。调用结束后从 380 取回 ra，再把 sp 加 16 回到 384。",
      review: "rv-save-slot",
      lesson: "栈是程序使用的一段临时内存。sp（x2）记着栈顶地址。本关要使用 16 字节临时空间，先让 sp 减 16，再用 sw 把旧 ra 存到 12(sp)。两次调用结束后用 lw 从同一位置取回旧 ra，再把 sp 加 16。最后用恢复的 ra 回到主程序。",
      bridge: "每次调用都会写新的 ra。用过寄存器、地址加偏移、内存读写之后，可以把这些操作合起来保存旧值。",
      before: [
        {
          id: "rv-which-return-survives",
          title: "一次打了两张返回便条",
          chapter: "program",
          type: "choice",
          goal: "看出里层调用要写新的 ra，旧地址需要提前保管。",
          prior: "你知道 jal 会把下一条指令的地址写进 ra。",
          next: "当函数也要调用函数时，先找出哪个值会被更新。",
          lesson: "主程序调用外层函数时，ra 记下回主程序的位置。外层调用内层函数时，同一个 ra 会写上回外层的新位置。寄存器每次只能保存一个数。",
          worked: "外层一开始拿到的 ra 是 12，随后在地址 64 调用内层。新一次调用把 64 + 4 = 68 写入 ra，内层返回时就会回到 68。",
          bridge: "下一小关把旧地址放进内存，给它留一个临时位置。",
          prompt: "外层函数原先持有返回地址 24。它在地址 48 调用内层函数。调用完成跳转后，ra 里是什么？",
          options: ["24", "48", "52"],
          correct: 2,
          explanations: ["24 是回主程序的地址。这次新的 jal 会覆盖它。", "48 是这条调用指令本身的地址。回到这里会再次调用。", "这次应该回外层的下一条，地址是 48 + 4 = 52。"],
          hints: ["把注意力放到地址 48 的调用。", "每次 jal 都把自己后面一条指令的地址写进 ra。", "新的 ra 是 48 + 4 = 52。"]
        },
        {
          id: "rv-save-slot",
          title: "为旧返回地址找个格子",
          chapter: "program",
          type: "number",
          goal: "算出申请栈空间后，保存返回地址的实际内存地址。",
          prior: "你已经看到第二次调用会覆盖 ra，也会计算 12(sp) 一类的内存地址。",
          next: "先移动栈顶，再用新的栈顶作为起始地址。",
          lesson: "sp 里记着栈顶位置。申请 16 字节会把 sp 减 16，给本次函数腾出空间。指令 sw ra, 12(sp) 把 ra 保存到新 sp 向后 12 字节的位置。",
          bridge: "恢复时也要用同一个地址，取出旧返回地址之后再把 sp 加回去。",
          worked: "sp 原为 352，减 16 后是 336，偏移 12 的位置是 348。",
          example: "sp 原为 400。先减 16，再执行 sw ra, 12(sp)。",
          question: "旧 ra 被存到哪个地址？",
          answer: 396,
          hints: ["先算 400 减 16。", "偏移 12 以新栈顶的位置来算。", "新 sp 为 384，实际保存地址为 384 + 12 = 396。"]
        }
      ]
    },
    "rv-series-debug": {
      prior: "你会写循环、用函数交出结果，也推了一次先检查与先累加的差异。",
      next: "跟着程序运行，发现漏加最后一项的那一步，修好循环并把结果存入内存。",
      example: "只加到 2 时，先把 1 加进总和，再把 2 加进总和，结果应为 3。若看到计数为 2 就先退出，结果只剩 1。",
      review: "rv-debug-last-term",
      lesson: "把输入换成 n = 1，再点“单步执行”。进入 sum_to 后，观察 t0 是马上就要加的数，t1 保存当前总和。如果 t0 已经是 1、t1 还是 0，下一条分支直接去 done，唯一的一项就被漏掉了。再单独检查 n = 0：这时每一项都不应加入。",
      bridge: "先用 0 和 1 这样可以心算的小输入找出错在哪条指令。然后再换成较大的输入，确认修完的程序能重复同样的步骤。",
      before: [
        {
          id: "rv-debug-last-term",
          title: "在退出前加上最后一项",
          chapter: "program",
          type: "choice",
          goal: "看例子找出导致漏加的那一次判断。",
          prior: "你用过剩余次数到 0 就退出的循环。",
          next: "改用当前数等于最后一项的条件时，重新确定哪一步先做。",
          lesson: "现在要求 1 + 2 + 3。前两项已加好，累计值是 3，当前要处理的数也是 3。要让最后一项也算进去，就要在退出前把当前数加上。",
          worked: "计算 1 + 2 时，先加好第一项得到 1。走到最后一项 2 时，再把 2 加进累计值，得到 3，然后退出。",
          bridge: "循环结束的位置决定总和是否包括最后一项。",
          prompt: "现在直接退出会得到错误的 3。正确做法是哪一个？",
          options: ["先把当前那项 3 加进去，再退出", "把当前那项增加到 4，再把 4 加进去", "继续直接退出"],
          correct: 0,
          explanations: ["前两项之和 3 再加最后一项 3，得到正确结果 6。", "这样会跳过 3，反把题目没要求的 4 加进来。", "这么做会漏掉当前这项 3。"],
          hints: ["累计值 3 只包含前两项。", "当前这一项仍需要加一次。", "把 3 加进累计值，再退出。"]
        }
      ]
    }
  };

  // lessons/logic-steps.js
  var logicSteps = {
    inverter: {
      prior: "刚才让灯 Y 跟随开关 A。拨 A，确认 Y 也跟着变。",
      next: "现在在开关和灯中间加一个非门。灯改为读取门送出的值。",
      example: "例如冰箱门打开用 1 表示，关好用 0 表示。取反后得到的「已关好」信号，在开门时为 0。",
      lesson: "把上方的「非门 NOT」拖到 A 和 Y 中间，松手放下。第一扇门叫 G1。从 A 右侧圆点拖线到 G1 左侧，再从 G1 右侧拖到 Y 左侧。左右拖动开关 A，看看灯怎样反着亮。",
      review: "wire-one-lamp",
      before: [
        {
          id: "wire-one-lamp",
          title: "接上一根线",
          chapter: "logic",
          goal: "把灯 Y 接到开关 A，让它跟随 A。",
          lesson: "左边的 A 是开关，右边的 Y 是灯。按住 A 右侧的圆点，把线拖到 Y 左侧的圆点，再松手。向右拖动 A 上的小滑块，看灯会不会跟着亮起来。",
          bridge: "一根线把原值送过去。下一关在这根线路中间加一个会改变数值的小部件。",
          prior: "用开关的 0 和 1 表示灯灭和灯亮。",
          next: "现在开关和灯分开了，需要你在它们之间接一根线。",
          example: "比如把青灯接到 K。只要 K 拨到 1，青灯就会亮。",
          hints: ["找到开关 A 右边的小圆点，那里是线的起点。", "按住这个圆点，向右拖到灯 Y 左边的小圆点。", "在 Y 的圆点上松手。向右拖动 A 上的小滑块，灯亮后再按「检查并通关」。"],
          type: "circuit",
          inputs: ["A"],
          outputs: ["Y"],
          gates: [],
          expected: ["0", "1"]
        }
      ]
    },
    "both-switches": {
      prior: "把 A 送进非门，灯 Y 读取非门 G1 的输出。",
      next: "换成有两个入口的与门。给入口各接一个开关，灯仍读取这扇门。",
      example: "机器要求盖子已盖好（1）并且按了启动键（1）才启动。如果盖子没盖好（0），即使按了启动键也得到 0。",
      lesson: "先把上方的「与门 AND」拖到 A、B 和灯 Y 之间。把 A 的圆点拖到与门左侧的入口 1，把 B 拖到入口 2，再从与门右侧拖一根线到 Y。从两个开关都为 0 开始，点一下 A，再点一下 B。观察灯在哪一步亮起来，再点 A 看它会不会熄灭。",
      hints: ["按住元件栏的「与门 AND」，拖到画布中间再松手。", "从 A 和 B 各拖一根线，接到与门左侧的两个入口。", "把与门右侧圆点接到 Y，再把两个开关都向右拨到 1。"],
      review: "inverter"
    },
    "either-switch": {
      prior: "给与门两个入口分别接 A、B，再把门的输出送给灯。",
      next: "接法保持一样。换成只要收到一个 1 就会送出 1 的门。",
      example: "甲、乙任一房间有人就开启过道灯。若两个房间都有人，灯也会亮。",
      review: "both-switches"
    },
    "different-inputs": {
      prior: "用或门让「任一个开关打开」就点亮灯。",
      next: "只改两个开关都为 1 时的效果，这种情况现在也要灭灯。",
      example: "两个人分别按一个按钮。只按其中一个，提醒灯亮。两人都按或都没按，提醒灯灭。",
      lesson: "异或门 XOR 用来检查两个信号是否不同。它的接法和与门、或门一样。把两路输入分别接进去，就能用输出的 0 或 1 表示「相同」或「不同」。",
      review: "either-switch"
    },
    decoder: {
      prior: "上一关，A 关、B 开时，你点亮了一盏灯。",
      next: "现在给这盏灯起个名字，叫 1 号灯。先在实验台上把它找出来。",
      goal: "先用开关找灯，再一盏一盏接好，最后试试两只开关能选哪四盏灯。",
      example: "开关的顺序总是先读 A，再读 B。A 关记 0，B 开记 1，放在一起就是 01。这里给认 01 的灯贴上“1 号”的标签。",
      lesson: "第一步只要点一下开关。等你看见灯号怎样变化，我们再接第一根线。每一步都可以回去重试。",
      bridge: "四种拨法各认一盏灯。把输入的编号变成对应的一盏亮灯，这个电路叫译码器。",
      review: "match-one-pair",
      before: [
        {
          id: "match-one-pair",
          title: "只认一种拨法",
          chapter: "logic",
          goal: "只在 A 为 0、B 为 1 时点亮灯 Y。",
          lesson: "与门的入口只看收到的是 0 还是 1，开关和另一扇门都能给它送信号。B 开着本来就是 1，可以直接送过去。A 关着却是 0。点两次 A，观察非门的输出：A 关时它输出 1，A 开时它输出 0。这个输出就表示“A 关着”这个条件是否成立。",
          bridge: "这一盏灯只认 01。下一关会先给它贴上“1 号灯”的标签，再试另一盏。",
          prior: "上一关的异或门会在 01 和 10 时都亮。",
          next: "这次只保留 01：A 必须关着，B 必须开着。",
          example: "先把两个开关想成 A=0、B=1。如果把它们直接接到与门，两个入口会是 0 和 1，灯还是灭的。只让 A 先经过非门，两个入口就会是 1 和 1。",
          hints: ["把目标读作“A 关着，同时 B 开着”。", "用非门把“A 关着”变成信号 1。", "用与门检查两个条件是否同时成立。"],
          type: "circuit",
          inputs: ["A", "B"],
          outputs: ["Y"],
          gates: ["NOT", "AND"],
          expected: ["0", "1", "0", "0"],
          startingCircuit: {
            nodes: [
              { id: "G1", gate: "NOT", pins: ["A"] },
              { id: "G2", gate: "AND", pins: ["", "B"] }
            ],
            outputs: ["G2"]
          }
        }
      ]
    },
    "half-adder": {
      prior: "刚才已把两位结果分成左边的进位和右边的低位。",
      next: "让两扇门各算其中一位，并把它们接到各自的输出。",
      example: "十进制竖式 9 加 1 得到 10，个位写 0，给十位进 1。二进制只是把进位的条件改成凑够 2。",
      lesson: "先算 A 加 B 的结果。右边的一位交给 Sum，左边进位交给 Cout。工作台先显示 Sum 再显示 Cout，读结果时按输出名称找数。",
      review: "binary-sum-split",
      before: [
        {
          id: "binary-sum-split",
          title: "把加法结果分成两位",
          chapter: "logic",
          goal: "把右边的一位和送给 Sum，把左边的进位送给 Cout。",
          lesson: "用权值 2 和 1 写加法结果。个位写不下两个 1，就换成一个权值 2。因此 1 加 1 写作二进制 10。右边叫低位，左边叫进位。",
          bridge: "接下来让电路自己算右边与左边的值。",
          prior: "两位二进制数从左到右分别值 2 和 1。",
          next: "遇到结果 2 时，把这一位留下的数和传到左边的数分别写出来。",
          example: "两个小盒里共有 0 颗豆子，写成 00。低位和进位都为 0。",
          hints: ["先把 1+1 写成两位二进制。", "个位装不下 2，写 0，给左边进 1。", "选「Sum 为 0，Cout 为 1」。"],
          type: "choice",
          prompt: "二进制 1 + 1 时，Sum 和 Cout 各应填几？",
          options: ["Sum 为 1，Cout 为 0", "Sum 为 0，Cout 为 1", "Sum 为 1，Cout 为 1"],
          correct: 1,
          explanations: ["这两个值合起来只表示 1。", "个位留下 0，给权值 2 的位置进 1。", "一个权值 2 加一个权值 1 表示 3。"]
        }
      ]
    },
    "full-adder": {
      prior: "刚才把第一步的低位和新来的 Cin 又加了一次。",
      next: "检查两次加法谁有进位。有一次进位，就把它传给更左边的一位。",
      example: "桌上已有 2 枚筹码，先拿 2 枚换成左边的一组，桌上剩 0 枚。后来再添 1 枚，桌上有 1 枚，左边仍有一组。",
      lesson: "先用半加器算 A 加 B，再用另一个半加器把刚算出的低位与 Cin 相加。第二次的低位就是 Sum。用或门合并两次的进位，得到 Cout。",
      review: "add-the-incoming-bit",
      before: [
        {
          id: "add-the-incoming-bit",
          title: "把传来的进位加进去",
          chapter: "logic",
          goal: "用第二个异或门将 Cin 加进已有的低位，输出新的 Sum。",
          lesson: "Cin 是右边一位传来的 0 或 1。工作台的 G1 已经给出 A 加 B 的低位。G2 要把这个低位与 Cin 相加，也只取低位。",
          bridge: "接下来保留两个步骤各自的进位，这样更左边的一位也能继续算。",
          prior: "半加器用异或门算出一位加法的低位。",
          next: "把刚算出的低位继续与传来的那一位相加。",
          example: "如果刚才算出的低位是 1，又加进一个 1，两者的低位和会变成 0。",
          hints: ["G1 是第一次相加的低位。", "G2 的一个入口已有 G1，另一个该读传进来的 Cin。", "从开关 Cin 右侧拖一根线到 G2 左侧空着的入口。"],
          type: "circuit",
          inputs: ["A", "B", "Cin"],
          outputs: ["Sum"],
          gates: ["XOR"],
          expected: ["0", "1", "1", "0", "1", "0", "0", "1"],
          startingCircuit: {
            nodes: [
              { id: "G1", gate: "XOR", pins: ["A", "B"] },
              { id: "G2", gate: "XOR", pins: ["G1", ""] }
            ],
            outputs: ["G2"]
          }
        }
      ]
    },
    mux: {
      prior: "刚才用与门只在 S 为 1 时放行 B。",
      next: "给 A 也做一条路，让它只在 S 为 0 时通过，再把两条路合到灯。",
      example: "一台喇叭接两路音源。旋钮拨到右边时只播右边那路，左边那路静音。",
      lesson: "S 是选择开关，A、B 是要被选的数据。给 B 的门直接读 S，给 A 的门读反过来的 S。这样任意时刻只有一个门放行，最后用或门把放行的值送到 Y。",
      review: "let-one-signal-through",
      before: [
        {
          id: "let-one-signal-through",
          title: "只在开门时通过",
          chapter: "logic",
          goal: "S 为 1 时让 Y 跟着 B，S 为 0 时让 Y 熄灭。",
          lesson: "把 S 当作门闩，B 是候选数据。S 为 0 时关门，Y 恒为 0。S 为 1 时开门，这时 B 是几，Y 就是几。",
          bridge: "让两个候选共用一个选择开关，一边开时另一边关，就能做成选择器。",
          prior: "与门的两个入口都为 1 时才给出 1。",
          next: "把一个入口当成是否放行的开关，另一个入口传数据。",
          example: "给门闩 1，依次送入数据 0 和 1，输出依次是 0 和 1。",
          hints: ["想一想什么门在任意一个入口是 0 时都输出 0。", "现成与门的一端已接 B，另一端要接控制通过的 S。", "从 S 的出线端拖到 G1 左侧空着的入口。"],
          type: "circuit",
          inputs: ["B", "S"],
          outputs: ["Y"],
          gates: ["AND"],
          expected: ["0", "0", "0", "1"],
          startingCircuit: {
            nodes: [{ id: "G1", gate: "AND", pins: ["B", ""] }],
            outputs: ["G1"]
          }
        }
      ]
    },
    "mini-alu": {
      prior: "用选择开关 S 从直接给出的 A、B 中挑一路。",
      next: "两条候选线路换成运算结果。一个选择信号仍然只放行其中一路。",
      example: "一个计算器同时算出 2+1 和 2−1。选择减法时，显示已经算好的 1。",
      lesson: "先用异或门算加法的低位，再用与门算按位与。现在已有两个结果，把它们接进上一关的选择器。OP 是这里的选择开关。能根据选择开关做算术和逻辑运算的部件叫算术逻辑单元，简称 ALU。",
      review: "mux"
    },
    "d-flip-flop": {
      prior: "刚才比较了输入正在变化和时钟到点后才记下输入的区别。",
      next: "把这个规则用到每一行。表中每一拍已到了记录时刻，用该行的 D 填写当时记下的 Q。",
      example: "如果拍照前桌面数字由 0 变为 1，照片要等按下快门才会记录 1。",
      lesson: "D 是准备记的数，Q 是已经记下的数。时钟信号由 0 变到 1 的瞬间叫上升沿。工作台的每一行代表发生一次上升沿，填这一瞬间刚记下的 Q。",
      review: "wait-for-clock",
      before: [
        {
          id: "wait-for-clock",
          title: "等到时钟再记",
          chapter: "state",
          goal: "判断输入变动后，已经存下的数会在何时改变。",
          lesson: "之前的门会随输入而变化。能记一位的 D 触发器有一个时钟信号，像定时拍照。时钟从 0 变到 1 时才拍下 D，Q 是上一次拍到的值。",
          bridge: "下一关每一行都给一次拍照时刻，直接看当时的 D 就能填 Q。",
          prior: "在工作台一拨输入，组合电路的输出值就跟着改变。",
          next: "加入一个指定记录时刻的时钟信号。在那之前，已经存下的值会留着。",
          example: "如果当前 Q 为 1，拍照那一刻 D 为 0，拍完后 Q 变成 0。",
          hints: ["先找到已经存下的数 Q。", "输入 D 已变，时钟还没有到记录时刻。", "选「Q 保持 0」。"],
          type: "choice",
          prompt: "Q 已存着 0。D 改成 1，时钟还保持 0。现在 Q 是多少？",
          options: ["Q 变成 1", "Q 保持 0"],
          correct: 1,
          explanations: ["时钟还没从 0 变到 1，新输入还没记进去。", "时钟没到记录时刻，已存下的 0 会留下。"]
        }
      ]
    },
    "write-enable": {
      prior: "刚才你看过两种拍子：允许写入时抄 D，暂停写入时抄上一拍的 Q。",
      next: "每拍动手前再看一列 EN。EN 允许就抄 D，EN 禁止就抄上一拍的 Q。",
      example: "已存值为 0。如果新输入是 1，但写入开关关着，到点后仍记录为 0。",
      lesson: "EN 为 1 表示这一拍允许记下新数，EN 为 0 表示保留。第一拍若保留，就读初始 Q。后面若保留，就看自己刚才填的上一拍。",
      review: "hold-last-value",
      before: [
        {
          id: "hold-last-value",
          title: "练习抄上一拍",
          chapter: "state",
          goal: "从 Q 为 0 开始，先写入一拍，再保留一拍。",
          lesson: "第一拍 EN = 1，允许写入该行 D。第二拍 EN = 0，沿用刚填的 Q。",
          bridge: "稍后可以逐行重复同一步骤。一看 EN，二决定读 D 还是抄上一拍的 Q。",
          prior: "有时钟的电路会在每一行到点时记一次数据。",
          next: "加入写入开关，把上次存下的值带到下一拍。",
          example: "原来 Q 为 0，若下一拍 EN 为 0，即使 D 是 1，Q 也仍是 0。",
          hints: ["第一拍有写入许可，读第一行的 D。", "第二拍不允许写入，沿用第一拍填的 Q。", "两拍依次填 1、1。"],
          type: "wave",
          columns: ["D", "EN"],
          rows: [[1, 1], [0, 0]],
          initial: 0,
          expected: [1, 1]
        }
      ]
    },
    "four-bit-register": {
      prior: "EN 为 0 时，沿用上一拍保存的一位。",
      next: "把同一个 EN 用在四位上。每拍要么整组写入 D，要么整组保留。",
      example: "原来四位是 0010。新来的四位是 0111，EN 为 0。因此仍保存 0010，十进制是 2。",
      lesson: "寄存器可以把几位一起保存。把工作台的 D 看成一排四盏灯，同一拍由一个 EN 决定整排是否更新。先找最后存下的四位，再从左到右用 8、4、2、1 换算。",
      review: "write-enable"
    },
    "toggle-state": {
      prior: "刚才你连续翻转两次，每次都先看当时记住的值。",
      next: "现在用 T 决定是否翻转。即便要更新，也先看上一拍 Q 是几。",
      example: "两盏灯分别存着 0 和 1。如果两盏灯都翻转一次，它们会依次变成 1 和 0。",
      lesson: "状态就是电路眼下存的值。这里 T 为 0 时照抄上一拍 Q。T 为 1 时，把上一拍的 0 改成 1，把上一拍的 1 改成 0。每填完一行，就把结果带给下一行，这就是最简单的状态机之一。",
      review: "flip-what-you-saved",
      before: [
        {
          id: "flip-what-you-saved",
          title: "同一命令做两遍",
          chapter: "state",
          goal: "每拍都翻转，比较两拍之后的灯。",
          lesson: "T 为 1 表示翻转当前灯。先看它刚才亮不亮，再决定让它亮还是灭。",
          bridge: "下一关再加上 T 为 0 的情况。遇到 0 时直接抄上一拍。",
          prior: "决定保留时，可以照抄上一拍的数。",
          next: "决定翻转时，照着上一拍的数换成相反值。",
          example: "当前灯亮。如果翻转一次，灯变灭。",
          hints: ["初始 Q 为 0，第一次翻转会亮。", "第二次要从刚算出来的 1 开始翻。", "两拍依次填 1、0。"],
          type: "wave",
          columns: ["T"],
          rows: [[1], [1]],
          initial: 0,
          expected: [1, 0]
        }
      ]
    },
    "program-counter": {
      prior: "刚才按 PC 的数值找到了要读的指令。",
      next: "这一关只决定下一次去哪个地址读。有时顺着读下一行，有时去指定地址。",
      example: "若当前 PC 是 7，两份比较值都是 3，分支条件不成立，应顺着去地址 8。",
      lesson: "先看两份寄存器中的数是否一样。bner0 是一条分支指令，本题的意思是「如果不同，就去目标地址」。不同就把目标地址写进 PC，相同就把当前 PC 加 1。",
      review: "find-instruction-at-pc",
      before: [
        {
          id: "find-instruction-at-pc",
          title: "照着地址找指令",
          chapter: "state",
          goal: "用数字 PC 找到程序表的那一行。",
          lesson: "指令是让处理器做一件事的命令。程序是一排指令，左侧的数字是每条指令的地址。程序计数器 PC 保存要读的地址。",
          bridge: "要改变程序下一步，处理器可以把另一个地址写进 PC。",
          prior: "寄存器是能存住一个数的电路。",
          next: "把寄存器里存的这个数当作程序表的行号来查。",
          example: "地址 4 放着「灯亮」，PC 为 4 时就读到「灯亮」。",
          hints: ["先读 PC 是几。", "在程序表中找左侧写着这个数字的行。", "PC 为 1，选「把 5 写进 R1」。"],
          type: "choice",
          prompt: "程序表中地址 0 是「把 2 写进 R1」，地址 1 是「把 5 写进 R1」，地址 2 是「让 R1 加 1」。此刻 PC = 1，处理器读到哪条指令？",
          options: ["把 2 写进 R1", "把 5 写进 R1", "让 R1 加 1"],
          correct: 1,
          explanations: ["这条指令在地址 0，PC 当前指向地址 1。", "这条指令在地址 1，正是 PC 指的那一行。", "这条指令在地址 2，要等 PC 变成 2 才读到。"]
        }
      ]
    },
    "first-program": {
      prior: "刚才只做一次写入，并把写完的 R2 留给下一步。",
      next: "在纸上留两格写 R1、R2，沿地址逐条执行。加法会读取前面已经写进两格的数。",
      example: "若 R1 已存 2、R2 已存 6，遇到「R2 ← R1 + R2」，先算 2+6，再把 R2 改成 8。",
      lesson: "li 执行一次直接写入，后面的数字就是要存下的值。add 执行一次相加并写回。执行这两条指令时，每次先完成当前地址这一行，再把 PC 加 1。",
      review: "execute-one-li",
      before: [
        {
          id: "execute-one-li",
          title: "执行一条写入指令",
          chapter: "state",
          goal: "按 PC 找到指令，写出它刚存进 R2 的数。",
          lesson: "R1 和 R2 是两个存数的位置。li 表示把给定数字存进去。例如 li r2, 6 会把 R2 原来存的值换成 6。",
          bridge: "一条指令写完以后，后面的指令就能读到新的值。",
          prior: "PC 告诉你现在要读程序表中的哪一行。",
          next: "读到 li 后，找到目标寄存器，换掉里面旧的数。",
          hints: ["PC 为 1，只看地址 1 的指令。", "li r2, 9 的目标是 R2，要存的值是 9。", "输入 9。"],
          type: "number",
          example: "当前 PC = 1，R1 = 0，R2 = 4\n地址 0   li r1, 2\n地址 1   li r2, 9",
          worked: "例如读到 li r1, 6，就把 R1 原先存着的数改成 6。",
          question: "执行当前 PC 指向的一条指令之后，R2 保存什么数？",
          answer: 9
        }
      ]
    }
  };

  // lessons/open-cores.js
  var issueDoc = "https://docs.xiangshan.cc/projects/design/zh-cn/kunminghu-v3/backend/Schedule_And_Issue/IssueQueue/";
  var issueCode = "https://github.com/OpenXiangShan/XiangShan/blob/kunminghu-v3/src/main/scala/xiangshan/backend/issue/IssueQueue.scala";
  var robDoc = "https://docs.xiangshan.cc/projects/design/zh-cn/kunminghu-v3/backend/CtrlBlock/Rob/";
  var robCode = "https://github.com/OpenXiangShan/XiangShan/blob/kunminghu-v3/src/main/scala/xiangshan/backend/rob/Rob.scala";
  var ibexDoc = "https://ibex-core.readthedocs.io/en/latest/03_reference/pipeline_details.html";
  var ibexExecute = "https://github.com/lowRISC/ibex/blob/master/rtl/ibex_ex_block.sv";
  var ibexControl = "https://github.com/lowRISC/ibex/blob/master/rtl/ibex_controller.sv";
  var openCoreLessons = [
    {
      id: "cores-ibex-fill",
      title: "两级和五级，哪个先跑完？",
      chapter: "cores",
      type: "number",
      goal: "对比两条单发射流水线从空载到完成同一段程序的周期数。",
      lesson: "Ibex 的两级配置把取指放在 IF，把译码和执行合在 ID/EX。它还可以增加独立的写回阶段。五级模型把同一条指令的工作拆成更多阶段。阶段数会影响第一条指令多久完成，每周期能完成几条则要看流水线如何工作。",
      bridge: "看 Ibex 官方流水线图中的 IF 和 ID/EX。再到 ibex_controller.sv 找 WritebackStage 和 ready_wb_i，看看有独立写回阶段时，控制器怎样等待下一级准备好。",
      example: "教学设定：两条流水线从空载开始，第 1 周期取第一条指令，每周期取 1 条。每一级恰好用 1 周期。程序有 8 条互不依赖的整数指令，无分支和停顿。\n两级：IF → ID/EX\n五级：IF → ID → EX → MEM → WB",
      question: "直到第 8 条指令完成，五级模型比两级模型多用几个周期？",
      hints: [
        "先分别找到两条流水线完成第一条指令的周期。",
        "流水线填好之后，每周期再完成一条，所以两边都要再加 7 周期。",
        "五级是 5 + 7 = 12，两级是 2 + 7 = 9，相差 3 周期。"
      ],
      answer: 3,
      refs: [
        { title: "Ibex 两级流水线和可选写回阶段", url: ibexDoc },
        { title: "Ibex 控制器 ibex_controller.sv", url: ibexControl }
      ]
    },
    {
      id: "cores-ibex-target-alu",
      title: "单独算分支目标能省几拍？",
      chapter: "cores",
      type: "number",
      goal: "用同一段程序比较共用 ALU 和另设分支目标加法器的周期数。",
      lesson: "条件分支要比较寄存器，还要算出跳转地址。Ibex 的两级配置在关闭 BranchTargetALU 时复用主 ALU，打开后可以用独立的加法器计算目标。实际等待也受取指内存响应速度影响。",
      bridge: "打开 ibex_ex_block.sv，找 BranchTargetALU 和 branch_target_o。对照两个分支中 branch_target_o 的数据来源，可以看到它如何在独立地址加法器和主 ALU 的结果之间选择。",
      example: "教学设定：流水线已填满，观察区间内完成 24 条指令，其中 6 条是条件分支，4 条实际跳转。每条指令先计 1 周期。实际跳转的分支在关闭独立加法器时额外等 2 周期，打开时额外等 1 周期。其余指令无额外等待。",
      question: "启用独立加法器后，这 24 条指令总共少用几个周期？",
      hints: [
        "只给实际跳转的分支增加等待周期。",
        "两边都先计 24 周期，再分别给 4 条跳转加上各自的等待。",
        "关闭时 24 + 4 × 2 = 32，启用时 24 + 4 × 1 = 28，共节省 4 周期。"
      ],
      answer: 4,
      refs: [
        { title: "Ibex 指令等待周期表", url: ibexDoc },
        { title: "Ibex 分支目标加法器 ibex_ex_block.sv", url: ibexExecute }
      ]
    },
    {
      id: "cores-issue-width",
      title: "双发射遇到数据依赖",
      chapter: "cores",
      type: "number",
      goal: "为四条指令排程，判断每周期最多发射两条能带来多少收益。",
      lesson: "发射是把准备好的指令送去执行。香山昆明湖 V3 的发射队列按操作数是否就绪来选指令，也要考虑能够执行它的端口。多个端口提供同时发射的机会，后续指令仍须等它所需的结果。",
      bridge: "在 IssueQueue.scala 中找 canIssueVec 和 deqFuCfgs。前者来自各表项的发射资格，后者描述各端口支持的执行类型。两处一起看，可以理解为什么就绪的两条指令还需要合适的端口才能同发。",
      example: "教学设定：两种队列分别最多发射 1 条、2 条。指令都已入队，每周期从就绪指令中优先选程序顺序靠前的。执行资源够用，结果下一周期起可用。\nI1 生成 x5。\nI2 读取 x5 并生成 x6。\nI3 与其他指令独立。\nI4 读取 x6。",
      question: "从第 1 周期开始，双发射比单发射提前几个周期发射完四条指令？",
      hints: [
        "把 I1 → I2 → I4 写成依赖链。I3 可以独立安排。",
        "双发射的第 1 周期可以同时选 I1 和 I3，下一周期才轮到 I2。",
        "单发射依序在第 1 至 4 周期发射 I1、I2、I3、I4。双发射在第 1 周期发射 I1 和 I3，随后两个周期分别发射 I2 和 I4，提前 1 周期。"
      ],
      answer: 1,
      refs: [
        { title: "香山昆明湖 V3 发射队列设计", url: issueDoc },
        { title: "香山发射队列 IssueQueue.scala", url: issueCode }
      ]
    },
    {
      id: "cores-ready-first",
      title: "前面的指令在等，后面的先发",
      chapter: "cores",
      type: "number",
      goal: "根据依赖结果出现的时间，排出就绪优先的发射顺序。",
      lesson: "香山把等待执行的指令放在发射队列里。等待的操作数变为可用时，队列收到通知，把相应操作数标为就绪，这叫唤醒。已经就绪的较新指令可以先执行，等结果的较早指令稍后再发。",
      bridge: "在 IssueQueue.scala 搜索 wakeupFromWB、wakeupFromIQ 和 finalDeqSelOHVec。跟着输入通知看队列怎样更新，再看发射选择怎样落到具体表项。香山还有推测唤醒，本题只使用题目明确给出的结果可用时间。",
      example: "教学设定：四条指令已入队，每周期最多发射一条，优先选最早的已就绪指令。各指令所需端口都可用。\nI1 第 1 周期可发射，结果从第 4 周期起可用。\nI2 依赖 I1。\nI3 独立，发射后下一周期结果可用。\nI4 依赖 I3。",
      question: "第 3 周期发射哪一条指令？请填写指令编号。",
      hints: [
        "第 1 周期优先发射 I1。I2 到第 4 周期才能用它的结果。",
        "第 2 周期可以发射 I3，下一周期它的结果就可用。",
        "第 3 周期 I2 还在等 I1，I4 已经可以用 I3 的结果，填写 4。"
      ],
      answer: 4,
      refs: [
        { title: "香山昆明湖 V3 发射队列的唤醒机制", url: issueDoc },
        { title: "香山发射队列 IssueQueue.scala", url: issueCode }
      ]
    },
    {
      id: "cores-retire-order",
      title: "执行可以抢先，提交按程序顺序",
      chapter: "cores",
      type: "number",
      goal: "计算多条指令执行完毕后，何时轮到最后一条提交。",
      lesson: "提交是把一条指令的执行结果正式纳入程序状态。香山使用重排序缓冲区（ROB）追踪执行中的指令，保留原来的程序顺序。已完成的较新指令仍会被前面未满足提交条件的指令挡住。",
      bridge: "打开 Rob.scala，查找 deqPtr、isBlockedByOlder 和 commitValidThisLine。沿着队头指针与各表项的判定，观察较早指令的状态怎样影响后面的提交。",
      example: "教学设定：程序依次是 I1、I2、I3、I4。它们分别在第 4、1、2、3 周期末执行完。每周期可从队头按顺序提交至多两条。周期末刚完成的指令，最早下一周期才可提交。没有异常或跳转。",
      question: "I4 在第几个周期提交？",
      hints: [
        "I2、I3、I4 都较早执行完，但它们要等最前面的 I1。",
        "第 5 周期队头 I1 才能提交。每周期有两个位置，第 5 周期还能提交紧随其后的 I2。",
        "第 6 周期依次提交 I3 和 I4，填写 6。"
      ],
      answer: 6,
      refs: [
        { title: "香山昆明湖 V3 重排序缓冲区设计", url: robDoc },
        { title: "香山重排序缓冲区 Rob.scala", url: robCode }
      ]
    }
  ];
  var openCoreRefs = [
    {
      name: "Sodor · 五级教学处理器",
      desc: "对照游戏中的停顿和转发。先在控制通路找 dec_stall，再打开同目录的 dpath.scala，沿着操作数读到执行级。",
      url: "https://github.com/ucb-bar/riscv-sodor",
      source: "https://github.com/ucb-bar/riscv-sodor/blob/master/src/main/scala/sodor/rv32_5stage/cpath.scala",
      sourceTitle: "五级控制通路 cpath.scala"
    },
    {
      name: "香山 · 发射队列",
      desc: "从操作数就绪到选中指令。源码中搜索 wakeupFromWB、canIssueVec 和 deqFuCfgs。",
      url: issueDoc,
      source: issueCode,
      sourceTitle: "IssueQueue.scala"
    },
    {
      name: "香山 · 重排序缓冲区",
      desc: "看按序提交如何处理提前完成的后续指令。源码中搜索 deqPtr 和 isBlockedByOlder。",
      url: robDoc,
      source: robCode,
      sourceTitle: "Rob.scala"
    },
    {
      name: "Ibex · 流水线和分支等待",
      desc: "读两级配置的等待周期表，定位主 ALU 与独立分支目标加法器的选择。",
      url: ibexDoc,
      source: ibexExecute,
      sourceTitle: "ibex_ex_block.sv"
    },
    {
      name: "Ibex · 取指控制",
      desc: "在控制器中搜索 branch_set_i 和 pc_set_o，查看已确定跳转时怎样更新取指地址。",
      url: "https://ibex-core.readthedocs.io/en/latest/03_reference/instruction_decode_execute.html",
      source: ibexControl,
      sourceTitle: "ibex_controller.sv"
    }
  ];

  // lessons/performance-steps.js
  var oneInstruction = {
    id: "step-one-instruction",
    chapter: "pipeline",
    type: "choice",
    title: "跟着一条指令走五拍",
    goal: "找出内存里的数在哪一步读出来。",
    prior: "你用 lw 把数组元素读进寄存器，再用 add 累加。",
    next: "把一次 lw 拆成五步，分辨算地址、读内存和写寄存器。",
    lesson: "执行 lw x4, 8(x1) 时，先取指（IF），再译码（ID，识别指令并读 x1），接着执行（EX，算出 x1 + 8）。然后访存（MEM，从这个地址读出值），最后写回（WB，把值存进 x4）。这条指令在练习中每步占一拍。",
    bridge: "原来的单步执行把这五件事合在一次点击里。接下来把每一拍单独画出来。",
    worked: "若 x1 = 100，EX 算出地址 108，MEM 读到 42，WB 才把 42 写给 x4。",
    prompt: "第 1 拍从取指开始，哪一拍第一次拿到内存里的数？",
    options: ["第 3 拍，执行", "第 4 拍，访存", "第 5 拍，写回"],
    correct: 1,
    explanations: ["第 3 拍算的是内存地址，里面的值还没读。", "第 4 拍用前一拍算出的地址读取内存。", "第 5 拍把已经读到的值写进 x4。"],
    hints: ["先把「算出地址」和「拿到值」写成两项。", "在算地址和写 x4 之间找读数的那一步。", "EX 是第 3 拍，紧接着第 4 拍从内存取值。"]
  };
  var overlap = {
    id: "step-two-overlap",
    chapter: "pipeline",
    type: "choice",
    title: "后面的指令什么时候能进来",
    goal: "把两条互不依赖的指令放进同一张时间表。",
    prior: "你已经把一条指令拆成了五步。",
    next: "让下一条指令使用上一条已经腾出来的取指步骤。",
    lesson: "取指与译码由不同部件完成。若两条指令互不依赖，第 1 条进入译码时，第 2 条可以同时取指。让不同指令同时进行各自的步骤，这就是流水线。",
    bridge: "横向看同一条指令经过的步骤，纵向看同一拍里不同指令在做什么。",
    worked: "如果第 1 条在第 1 拍取指，第 2 条就在第 2 拍取指。第 1 条第 5 拍写回，第 2 条第 6 拍写回。",
    prompt: "第 2 条在第 2 拍取指。第 3 拍，两条指令分别在做什么？",
    options: ["第 1 条执行，第 2 条译码", "两条都在执行", "第 1 条访存，第 2 条取指"],
    correct: 0,
    explanations: ["两条指令错开一拍，所以同一拍分别占执行和译码。", "每一步一次只处理一条指令，两条指令的进度错开一拍。", "第 1 条第 4 拍才访存，第 2 条已经在第 2 拍取过指。"],
    hints: ["先只看第 3 拍和第 1 条指令。", "第 2 条的进度比第 1 条落后一格。", "两条分别做第三步 EX 和第二步 ID。"]
  };
  var readCell = {
    id: "step-read-cell",
    chapter: "pipeline",
    type: "choice",
    title: "找到时间表里的一格",
    goal: "根据行和列读出一条指令在指定拍的动作。",
    prior: "你已经把两条指令的开始时间错开一拍。",
    next: "把某条指令与某一拍相交的位置读成一句话。",
    lesson: "时间表的每行是一条指令，每列是一拍。试着按第 1 到第 4 拍排出两行：第 1 条依次是 IF、ID、EX、MEM。第 2 条依次是「·」、IF、ID、EX。点表示这一条在这一拍还没进来。",
    bridge: "进入时间表后，先找顶部的拍数，再沿这列找到指令所在的行。",
    worked: "读第 2 行第 2 拍，格子是 IF，意思是第 2 条指令这时刚取指。",
    prompt: "第 2 条指令在第 4 拍做什么？",
    options: ["访存（MEM）", "译码（ID）", "执行（EX）"],
    correct: 2,
    explanations: ["MEM 位于第 1 行第 4 拍。题目问第 2 行。", "第 2 行的 ID 位于第 3 拍。", "第 2 行与第 4 拍的交点是 EX。"],
    hints: ["先找到下面一行。", "横向找到列头为 4 的位置。", "该格写着 EX，表示执行。"]
  };
  var needsValue = {
    id: "step-find-writer",
    chapter: "pipeline",
    type: "choice",
    title: "下一条在等哪个数",
    goal: "用源寄存器和目标寄存器判断数据依赖。",
    prior: "刚才三条独立指令能同时推进。你在第 3 拍看到第一条执行，第二条已经在译码。",
    next: "把第二条的两个输入与第一条要写的寄存器对照，找出哪一个值会让它等。",
    lesson: "形如 add x5, x1, x2 的第一项 x5 是存结果的位置，后两项是输入。后一条要读取前一条正在产生的新值，就有先写后读的依赖。关闭转发时，后一条等到写回这一拍才能在译码时读到新值。",
    bridge: "时间表里的「ID停」就是译码排到了，但它还在等某个输入值。",
    worked: "addi x9, x0, 8 之后的 add x7, x9, x3 需要等待新 x9。",
    prompt: "正在执行 add x5, x1, x2。下一条是 sub x8, x4, x5。sub 在等哪一个新值？",
    options: ["x4", "x5", "x8"],
    correct: 1,
    explanations: ["sub 确实读取 x4，但前一条没有修改它。", "add 写 x5，紧跟的 sub 读 x5。", "x8 是 sub 自己写结果的位置。"],
    hints: ["先圈出第一条逗号前的寄存器。", "再圈出第二条后两项。", "重复出现的 x5 由第一条写、第二条读。"]
  };
  var useResult = {
    id: "step-forward-result",
    chapter: "pipeline",
    type: "choice",
    title: "算出来了，可以先传过去",
    goal: "比较计算结果产生和寄存器写回的时刻。",
    prior: "关闭转发时，你刚数出 sub 从译码开始等了两拍，直到 add 把 x3 写回。",
    next: "沿同一条指令的时间表向前找，看看新值最早在哪一拍已经算好。",
    lesson: "前一条加法在执行末尾已经算出结果，写回还要再过两拍。转发是在部件间加一条连线，把已算好的值送给下一拍需要它的执行级。",
    bridge: "表里即使还没有 WB，下一条也可能已经拿到了执行所需的数。",
    worked: "若 add 在第 6 拍末算出 x8，紧跟的 sub 可以在第 7 拍执行。",
    prompt: "一条 add 在第 3 拍末算出 x5，第 5 拍写回。打开转发后，下一条最早在哪一拍用它执行？",
    options: ["第 3 拍", "第 4 拍", "第 6 拍"],
    correct: 1,
    explanations: ["第 3 拍开始执行时，这个值还没算出来。", "第 3 拍末的结果在第 4 拍开始时已经可用。", "等写回再执行会错过转发节省的时间。"],
    hints: ["圈出题里第一次出现新 x5 的拍数。", "把第 3 拍的末尾和第 4 拍的开头放在同一条时间线上。", "开始执行时就得拿到 x5，因此可选第 4 拍。"]
  };
  var averageCycles = {
    id: "step-cpi",
    chapter: "pipeline",
    type: "choice",
    title: "平均每条用了几拍",
    goal: "用总周期数除以完成的指令条数。",
    prior: "分支确认跳转时，你清掉了两条顺序路候选。它们占过时间，最终完成的是另一批指令。",
    next: "把整个片段经过的拍数平均分给真正完成的指令，让不同指令条数的片段也能比较。",
    lesson: "CPI 是平均每条指令所用的周期数。数从开始到最后一条完成共经过多少拍，再除以完成条数。两条指令重叠执行时，一拍里可以同时推进它们。",
    bridge: "两段程序完成同样条数时，CPI 较低的一段用的拍数更少。",
    worked: "5 条指令用 10 拍完成，CPI 是 10 ÷ 5 = 2。",
    prompt: "一个片段完成了 4 条指令，总共用 6 拍，这段的 CPI 是多少？",
    options: ["6", "4 ÷ 6 ≈ 0.67", "6 ÷ 4 = 1.5"],
    correct: 2,
    explanations: ["6 是整个片段的拍数。CPI 要分摊到每条指令。", "这是平均每拍完成的指令数，除法方向反了。", "总共 6 拍完成 4 条，所以平均每条 1.5 拍。"],
    hints: ["先给 6 和 4 分别标上「拍」或「条」。", "选「拍 ÷ 条」，才能得到每条几拍。", "6 ÷ 4 可以约分成 3 ÷ 2。"]
  };
  var hit = {
    id: "step-cache-hit",
    chapter: "perf",
    type: "choice",
    title: "上次读进来的数据还在吗",
    goal: "判断两个地址能否使用同一个已经装入的块。",
    prior: "重排关把一条独立指令插进 lw 等数据的空档。数组求和里，每次 lw 访问的又是紧挨上一个元素的地址。",
    next: "转而检查数据从哪里来，判断下一次读取能不能直接使用已经复制到缓存里的数据。",
    lesson: "读取内存时，可以把附近的一段数据一起复制到更近更快的地方，这就是缓存。一段数据叫一个块。要的块已经在缓存里叫命中，否则叫缺失。",
    bridge: "数组的相邻元素地址相近，它们有机会共用一次装入。",
    worked: "如果一个块包含地址 8 到 15，第一次读地址 9 装入整块。紧接着读地址 14 会命中。",
    prompt: "缓存起初为空。第一次读地址 12，装入地址 8 到 15 的整块。紧接着读下面哪个地址会命中？",
    options: ["7", "15", "16"],
    correct: 1,
    explanations: ["7 在已装入块的起点 8 之前。", "块包含 8 到 15，所以 15 已经在缓存里。", "16 在下一个块，先前尚未装入。"],
    hints: ["把装进缓存的地址在纸上画成一个区间。", "先划掉比左端小或比右端大的地址。", "15 恰好在已装入区间的右端。"]
  };
  var clockTime = {
    id: "step-clock-time",
    chapter: "perf",
    type: "choice",
    title: "把拍数换成实际时间",
    goal: "同时考虑拍数和每拍多长，选出更快的一种。",
    prior: "刚才通过改组数让同一串缓存访问少用几拍。两次比较时，每拍的长度相同。",
    next: "如果两个方案连每拍的长度也不同，就把拍数换成纳秒，再比较谁先完成。",
    lesson: "拍数告诉你时钟走了几次。每拍的时间乘上总拍数才是实际用时。ns 是纳秒，用来表示很短的时间。",
    bridge: "处理器一拍要留出足够时间让该拍的电路算完。两种电路设计的一拍可以长短不同。",
    worked: "6 拍、每拍 3 纳秒，实际用时 18 纳秒。",
    prompt: "方案甲用 4 拍，每拍 3 纳秒。方案乙用 5 拍，每拍 2 纳秒。哪一种先做完？",
    options: ["甲，4 拍少于 5 拍", "乙，10 纳秒少于 12 纳秒", "一样快，因为两种设计都以纳秒计时"],
    correct: 1,
    explanations: ["拍数少，但甲每拍更长，合计 12 纳秒。", "乙虽然多一拍，5 × 2 = 10，仍比甲的 4 × 3 = 12 更快。", "计量单位相同，数值仍需比较。"],
    hints: ["将甲、乙各写成「几次 × 每次用时」。", "甲的每拍比乙多 1 纳秒，不能只比较 4 和 5。", "分别算出 12 和 10 纳秒，再比较完成先后。"]
  };
  var simultaneous = {
    id: "step-ready-pair",
    chapter: "cores",
    type: "choice",
    title: "两条指令能一起开始吗",
    goal: "判断两条就绪指令能否同时送去执行。",
    prior: "Ibex 加上独立部件后，一条分支的比较和目标地址计算能同时做。你也见过 sub 等 add 的结果。",
    next: "把同一拍可做的工作换成两条不同的指令，检查有两个空闲部件时，输入能否同时给齐。",
    lesson: "把指令送进执行部件叫发射。指令要用的数已经可用，才算就绪。两条指令同一拍发射，既需要两条都就绪，也需要合适的执行部件。",
    bridge: "五级实验每拍最多接收一条新指令，现在开始考虑同一拍启动两条。",
    worked: "若一条 add 和一条 lw 的输入都准备好了，并且有一个空闲的加法部件、一个空闲的访存部件，这两条可以一起开始。",
    prompt: "有两个空闲的运算部件，运算结果下一拍才能用。第 1 条 add 生成 x5，第 2 条 sub 读取新 x5。两条能在同一拍发射吗？",
    options: ["能，有两个空闲部件", "能，两条都已经排进队列", "不能，sub 需要等 x5 变得可用"],
    correct: 2,
    explanations: ["空闲部件解决了资源问题，sub 要的 x5 仍未算出。", "进入队列表示在等待安排，未必已具备所有输入。", "sub 的输入下一拍才可用，因此不能与 add 同拍发射。"],
    hints: ["在两条指令之间画出 x5 从谁流向谁。", "假设两条同时开工，检查 sub 一开始能拿到什么值。", "add 的新 x5 此时还没产生，sub 得从下一拍起再考虑。"]
  };
  var readyFirst = {
    id: "step-ready-bypass",
    chapter: "cores",
    type: "choice",
    title: "谁能先从等待队伍里出发",
    goal: "选出较早一条仍在等时，后面可先开始的指令。",
    prior: "排双发射时，你让独立的 I3 与 I1 同拍开始，I2 则要等 I1 的结果。",
    next: "这次回到每拍一个名额。检查排在前面的一条没准备好时，谁能用这个名额先走。",
    lesson: "每拍最多发射一条，按程序中靠前的顺序挑已就绪的指令。如果第 2 条在等值，第 3 条的输入都齐了，第 3 条可以先执行。执行次序可以与程序排列不同，这叫乱序执行。",
    bridge: "重排指令那关是你在运行前移动独立指令。现在由处理器在运行时选已经就绪的指令。",
    worked: "若第 1 条第 5 拍才就绪，而第 2 条和第 3 条第 2 拍都就绪，第 2 拍先发第 2 条。",
    prompt: "第 1 条已经在第 1 拍发射，结果第 4 拍起可用。第 2 条依赖它，第 3 条独立。第 2 拍发射哪条？",
    options: ["第 2 条", "第 3 条", "空等一拍"],
    correct: 1,
    explanations: ["第 2 条要等第 4 拍，第 2 拍还读不到它的输入。", "第 2 条被跳过，第 3 条的输入已齐，可以发射。", "第 3 条具备条件，按规则本拍可以安排一条。"],
    hints: ["把第 1 条从等候名单划掉，它在上一拍就走了。", "给第 2 条旁边标上最早可发射的第 4 拍。", "第 2 拍可以直接选输入都准备好的第 3 条。"]
  };
  var commit = {
    id: "step-commit-in-order",
    chapter: "cores",
    type: "choice",
    title: "先算完，也要等着正式生效",
    goal: "区别执行完成与按顺序提交。",
    prior: "刚才排发射次序时，较早的一条还在等值，后面已经就绪的指令先开始执行。",
    next: "现在判断算出的值何时正式生效。先从程序顺序的第一条算起，再给第二条安排位置。",
    lesson: "提交表示结果正式纳入程序状态。处理器可把提前完成的结果暂存起来，等程序排在前面的指令完成后，再从最前面按顺序提交。",
    bridge: "提交前较早的指令仍可能改写取指方向或遇到异常，处理器因此保留程序原来的顺序。",
    worked: "第 1 条在第 3 拍末完成，第 2 条在第 2 拍末完成。若每拍最多提交一条，且只能在下一拍起提交，第 1 条第 4 拍提交，第 2 条第 5 拍提交。",
    prompt: "第 1 条第 4 拍末完成，第 2 条第 1 拍末完成。每拍至多按顺序提交一条，完成后的下一拍起才可提交。第 2 条何时提交？",
    options: ["第 2 拍", "第 5 拍", "第 6 拍"],
    correct: 2,
    explanations: ["第 2 条虽已完成，但它前面还有第 1 条。", "第 5 拍是第 1 条最早提交的时刻，占了这一拍的提交位置。", "第 1 条在第 5 拍提交，第 2 条排在第 6 拍。"],
    hints: ["在时间线上给第 1 条标出第 4 拍末这个点。", "第一个提交位置是第 5 拍，先用它安排第 1 条。", "第 2 条已完成，只需要把它填进紧接着的第 6 拍。"]
  };
  var performanceSteps = {
    "pipe-stages": {
      prior: "你用 lw、add 和地址加 4 一次处理一个数组元素，已经能顺着程序检查读、算、写。",
      next: "把同一拍正在进行的工作放在一列，观察几条独立指令怎样同时向前走。",
      example: "如果只有两条独立指令，第 4 拍第一条访存、第二条执行，最后一条第 6 拍写回。",
      review: "rv-array-sum",
      before: [oneInstruction, overlap, readCell],
      lesson: "五个步骤从左到右依次是取指 IF、译码 ID、执行 EX、访存 MEM、写回 WB。打开表格，先用「下一拍」走到第 3 拍，再沿这一列找 EX。"
    },
    "pipe-raw": {
      prior: "你能在第 3 拍读出正在执行的是哪一行，也能找到某条 add 读写的寄存器。",
      next: "如果第二条要用第一条的新值，先找它等的是谁，再数等了几拍。",
      example: "addi x6, x0, 2 后紧跟 add x3, x6, x7。没有转发时，后一条要等 x6 写回的那一拍才能在译码读新值。",
      review: "pipe-stages",
      before: [needsValue],
      lesson: "第一条 add 会写 x3，第二条 sub 要读新 x3。开关关闭时，第二条在译码处等第一条写回。表中「ID停」就是第二条在等待，「IF停」是后面的取指也随之等住。先写后读的依赖常记为 RAW。"
    },
    "pipe-forward": {
      prior: "你已经看到 sub 等待 x3 写回，在表里的译码位置停了两拍。",
      next: "沿时间表比较两个设计，确认把已算出的值送过去以后少等几拍。",
      example: "若第一条在第 4 拍末算出 x6，第 5 拍开始就能把 x6 提供给需要它的执行部件。",
      review: "pipe-raw",
      before: [useResult],
      lesson: "加法在执行阶段末尾已经得出 x3。开启转发后，连线会把它送给下一拍的执行部件，sub 不必等这次写回。用「显示全部」比较两张表的结束拍数。"
    },
    "pipe-load": {
      prior: "你已经用转发把加法结果在下一拍交给紧跟它的指令。",
      next: "换成 lw 再找一次结果何时出现。取到的值比加法晚一步准备好。",
      example: "若 lw 第 6 拍算地址，第 7 拍从内存读到数据，那么下一条最早第 8 拍才可以用它执行。",
      review: "pipe-forward",
      lesson: "lw 先在 EX 算访存地址，到 MEM 末尾才拿到要写入寄存器的数。下一条 add 紧跟着读这个数，所以即使用转发，也要等到读数结束。数出 add 那一行的「ID停」。"
    },
    "pipe-branch": {
      prior: "你写过用 beq 决定要继续顺着读指令还是跳到标签，也能在时间表中按列看一拍。",
      next: "查看处理器先取了哪边的指令，发现走错时又丢掉哪些工作。",
      example: "若 beq 比较的两个数不相等，顺着地址取来的指令可以继续走，省下重新取指的时间。",
      review: "rv-branch",
      lesson: "本关的 beq 一定跳转。它在执行阶段末才做出决定，这时后面已经有两条顺序路的候选，表中用 × 表示丢弃。这个动作叫冲刷。下一拍才从目标标签取指。"
    },
    "pipe-reorder": {
      prior: "你看见 lw 的下一条如果马上读它的值，就算有转发也得等一拍。",
      next: "在等数的空档安排独立指令，比较平均每条指令用的拍数。",
      example: "两个片段都完成 6 条指令，一个用 12 拍，另一个用 9 拍。后者的 CPI 是 1.5，少了 0.5。",
      review: "pipe-load",
      before: [averageCycles],
      lesson: "两张表都完成三条指令。addi 单独写 x7，可以放到 lw 和用它结果的 add 之间，两张表最后得到同样的寄存器值。先看哪张表的「ID停」少，再比较总拍数与平均每条的拍数（CPI）。"
    },
    "cache-local": {
      prior: "数组循环里你每次把地址加 4，顺着内存读取下一个元素。",
      next: "按顺序点四次访问，看看第二个地址是否能用第一个地址已经装入的近邻数据。",
      example: "块大小为 8 字节时，0x18 到 0x1f 属于同一块。先读 0x18 再读 0x1c，第二次会命中。",
      review: "rv-array-sum",
      before: [hit],
      lesson: "缓存一次装入完整的一块，块里有相邻的 8 个字节。本关每一组只有一个存放位置。观察接连访问同一块的两个地址时，第二次能否直接用它，再看表里的累计用时。"
    },
    "cache-conflict": {
      prior: "你已经看见先装入一整块以后，块里另一个地址可以命中。",
      next: "访问两个不同块，看它们是否被分到同一个存放位置，比较改成四组后的结果。",
      example: "只有两组时，块号 1 和块号 3 都落在组 1。先读块 1 再读块 3，第三次返回块 1 时就得重新装入。",
      review: "cache-local",
      lesson: "先用块号找组。组里记录的标记用来辨认它当前存的是哪个块。不同块被分到同一组时，后来的块替换原来的块。这一关分别使用两组、四组各走完四次访问。"
    },
    "perf-period": {
      prior: "你已经用总拍数比较过重排指令，也在缓存里累计过每次访问的耗时。",
      next: "把每种电路的总拍数乘上它自己的每拍时长。",
      example: "设计甲用 8 拍，每拍 1 纳秒。设计乙用 7 拍，每拍 1.3 纳秒。甲用 8 纳秒，先于用 9.1 纳秒的乙做完。",
      review: "pipe-reorder",
      before: [clockTime],
      lesson: "点两种测量按钮，找出各自最慢的一步。时钟周期是最慢一步的时间再加 0.1 纳秒，给两步之间接收结果的寄存器留出时间。将各自的总拍数乘时钟周期，再比较完成同一程序的时间。"
    },
    "cores-ibex-fill": {
      prior: "你已从空的五级流水线开始，数到最后一条指令写回。",
      next: "换成译码与执行合在一起的 Ibex 两级配置，仍数同一组独立指令何时完成。",
      example: "同样三条无停顿指令，两级示例在第 2、3、4 拍结束，五级示例在第 5、6、7 拍结束。",
      review: "pipe-stages",
      lesson: "Ibex 是开源的 RISC-V 处理器。默认的两级配置把取指单列一级，把译码和执行并在下一级，另有可选的写回级。这道题先比较两级和五级的拍数。沿用上一关的思路，比较实际时间还得知道两边每拍多长。",
      bridge: "打开官方流水线图，先找到 IF 和 ID/EX 两个框。做完题后再用下方源码入口查看额外写回级的配置。"
    },
    "cores-ibex-target-alu": {
      prior: "你已经看到分支要等处理器决定是否跳转，也对比了 Ibex 和五级模型的阶段。",
      next: "把分支做的事拆成比较和计算目标地址，数专用加法器让每次实际跳转少等几拍。",
      example: "十条指令中若只有两次实际跳转，且独立部件各节省一拍，总共节省两拍。",
      review: "pipe-branch",
      lesson: "执行 beq 需要比较两个寄存器，还得算出跳转地址。复用同一个运算部件时两件事得先后做。Ibex 配上单独的分支目标加法器后可以同时做。按题设给出的每次等待，只统计真的跳过去的分支。",
      bridge: "先读官方等待周期表里「Branch (Taken)」这一行。在源码找 BranchTargetALU，即决定是否启用独立加法器的设置。"
    },
    "cores-issue-width": {
      prior: "你学过同一拍能有几条指令分别在不同阶段，也识别过哪条指令在等输入值。",
      next: "假如同一步可以同时开始两条，挑出这一拍能一起送去执行的指令。",
      example: "只有三条互不依赖的指令时，每拍最多送两条可在两拍全部发射，最多送一条则要三拍。",
      review: "pipe-raw",
      before: [simultaneous],
      lesson: "香山昆明湖 V3 是开源的 RISC-V 处理器。等待执行的指令先存在发射队列里，所需输入齐全且有合适的空闲部件时，处理器可把指令送去执行。这道题用简化队列，比较同一拍最多送一条或两条。",
      bridge: "打开香山发射队列的说明，先找「就绪」和「发射端口」。它们分别对应输入是否齐全、去哪个部件执行。"
    },
    "cores-ready-first": {
      prior: "你已经按就绪状态找过哪两条可以在同一拍送去执行。",
      next: "把每拍名额改回一条，但允许后面准备好的指令越过还在等输入的前一条。",
      example: "若第 2 条第 5 拍才准备好，第 3 条第 2 拍已准备好，第 2 拍就可先送第 3 条。",
      review: "cores-issue-width",
      before: [readyFirst],
      lesson: "队列里第 2 条卡着时，先检查后面的输入能否使用。当前一条的结果终于可以使用，队列会通知依赖它的指令，这叫唤醒。题中的结果什么时候可用已经给出，逐拍更新可发射的列表就可以。",
      bridge: "在香山发射队列文档中读唤醒的说明，重点找生产者完成后，正在等待的指令怎样得知结果已经可用。"
    },
    "cores-retire-order": {
      prior: "你已经排出后面的指令抢先开始执行、前面的稍后才动的次序。",
      next: "按程序原顺序给结果安排正式生效的时刻，再考虑每拍最多能提交几条。",
      example: "假如第 1 条在第 5 拍末才完成，第 2 条第 2 拍早已完成。若每拍能提交两条，它们最早可以一起在第 6 拍按序提交。",
      review: "cores-ready-first",
      before: [commit],
      lesson: "执行完只表示结果已算出。提交时才正式把结果计入程序状态。香山用重排序缓冲区按原程序顺序记录这些指令，即使后面的先完成，提交仍从最前面开始。这一题每拍有两个提交位置。",
      bridge: "在重排序缓冲区的官方说明中找「提交」。看排在最前面的指令何时能提交，然后再看后面那条能否同拍跟上。"
    }
  };

  // lessons/beginner-course.js
  function lights(id, title, goal, lesson2, weights, target, details) {
    return { id, title, goal, lesson: lesson2, weights, target, chapter: "bits", type: "bits", ...details };
  }
  var firstSteps = [
    lights("lamp-off", "把刚才的灯关掉", "让亮着的灯熄灭。", "把上一步向右拨的开关往左拖回来，看灯怎么变。", [1], 0, {
      startBits: [1],
      prior: "你已经把一盏灯点亮了。",
      next: "同一个开关也能把灯关掉。",
      worked: "开关显示 1 时灯亮，开关显示 0 时灯灭。",
      hints: ["先看灯下面的滑块。", "现在开关上的 1 表示灯亮着。", "把滑块拖到左边，等它显示 0，再按“检查并通关”。"],
      bridge: "下一关给每盏灯配一张有小圆点的卡。",
      review: "first-bit"
    }),
    lights("lamp-right", "两张卡，只开右灯", "只打开右灯，让它卡上的一个点亮起来。", "每盏灯下面有一张点卡。灯亮，那张卡的点就算进去；灯灭，这张卡就算 0。先只看右边。", [2, 1], 1, {
      prior: "一盏灯可以亮，也可以灭。",
      next: "两盏灯各有一个开关，可以分开控制。",
      worked: "两灯都灭时，虽然卡上印着点，两张卡算进去的都是 0。",
      hints: ["找只有一个点的那张卡。", "看看它下方的开关。", "保持左灯关着，把右灯的开关向右拖。"],
      bridge: "右灯管 1 个点。下一关只开左灯，再数一次。",
      review: "lamp-off"
    }),
    lights("lamp-left", "换到左边，数一数", "关掉右灯，打开左灯，数到 2 个点。", "右卡有 1 个点，左卡有 2 个点。开一盏灯，就点亮它那张卡上的全部圆点。", [2, 1], 2, {
      startBits: [0, 1],
      prior: "上一步只开右灯，你数到了 1 个点。",
      next: "这次也只开一盏灯，换个位置试试。",
      worked: "只开右灯，左卡算 0，右卡算 1，总数是 1。",
      hints: ["先把亮着的右灯关掉。", "打开左灯，数一数左卡上亮起来的点。", "左亮右灭就有 2 个点。"],
      bridge: "同样是亮一盏灯，亮的位置不同，表示的数也会不同。",
      review: "lamp-right"
    }),
    lights("lamp-together", "把两张卡的点合起来", "保持左灯亮，再点亮右灯，凑出 3 个点。", "把所有亮着的点放在一起数。左卡上有两个，右卡上有一个。两张都亮时，可以依次数出一、二、三。", [2, 1], 3, {
      startBits: [1, 0],
      prior: "左卡单独贡献 2 个点。",
      next: "保留这 2 个点，把右卡的点也加进来。",
      worked: "如果只开右灯，左卡贡献 0，右卡贡献 1，总数是 1。",
      hints: ["看看现在亮着的是哪一张。", "还差 1 个点。", "保持左灯亮，打开右灯。"],
      bridge: "接下来用两个数字把两盏灯的样子记下来。",
      review: "lamp-left"
    }),
    {
      id: "read-lamps",
      chapter: "bits",
      type: "choice",
      title: "把灯的样子写下来",
      prior: "你已经分别开关过左右两盏灯。",
      next: "从左到右，每盏灯各写一个数字。",
      goal: "看图，选出两盏灯从左到右的记录。",
      lesson: "亮灯写 1，灭灯写 0。两个位置都要写，顺序跟灯在图上的位置一样。",
      prompt: "题目要求左灯亮、右灯灭。把开关拨成这个样子，从左到右写出来是什么？",
      options: ["01", "10", "11"],
      correct: 1,
      explanations: ["01 是左灭、右亮。请从左边的灯读起。", "左灯亮写 1，右灯灭写 0，连起来是 10。亮着的左卡有 2 个点。", "11 表示两盏都亮。再看一眼右灯。"],
      worked: "另一种摆法：左灯灭、右灯亮。先写 0，再写 1，合在一起是 01。",
      hints: ["先看最左边的灯。", "左灯亮，所以第一个数字是 1。", "右灯灭，第二个数字是 0。选 10。"],
      bridge: "用 0 和 1 按位置记数，就是二进制。两个符号 10 记录了左亮右灭，表示的数量是 2。",
      review: "lamp-together"
    },
    lights("read-code", "照着 01 把灯拨回来", "把开关拨成 01，再看看它代表几个点。", "把 01 分开看：第一个位置管左灯，第二个位置管右灯。", [2, 1], 1, {
      startBits: [1, 0],
      showCode: true,
      targetCode: "01",
      prior: "刚才你把灯的样子写成了两个数字。",
      next: "反过来，根据写好的数字摆出灯的样子。",
      worked: "11 就是左灯亮、右灯也亮；这时两张卡合计 3 个点。",
      hints: ["最左边的 0 也占一个位置。", "左边的 0 表示左灯灭。", "左灯灭、右灯亮，就是 01。"],
      bridge: "现在你会在灯的样子、二进制记法和点数之间来回读了。",
      review: "read-lamps"
    }),
    lights("lamp-four", "加一张 4 点卡", "点亮几张卡，凑出 5 个点。", "2 点和 1 点两张卡都在原处。在它们左边加一张 4 点卡。每往左一格，一张卡上的点数就翻一倍。", [4, 2, 1], 5, {
      showCode: true,
      prior: "2 和 1 两张都亮时，最多是 3 个点。",
      next: "再添一张卡，就能表示更大的数。",
      worked: "要凑 6，可以开 4 和 2，关 1。从左到右，开关记作 110。",
      hints: ["先找 4 个点的那张卡。", "从 4 到 5，还差几个点？", "开 4 和 1，关 2。"],
      bridge: "下一张卡放到 4 的左边，会有两组 4 个点。",
      review: "read-code"
    }),
    lights("lamp-eight", "找到 8 点卡", "用新加的 8 点卡和一张旧卡，凑出 9 个点。", "四张卡从右往左有 1、2、4、8 个点。这样的记数法给每个位置定下一个数，这个数叫“位权”。", [8, 4, 2, 1], 9, {
      showCode: true,
      prior: "上一关新加的卡有 4 个点。",
      next: "再往左多一张 8 点卡，原来三张的读法一样。",
      worked: "如果只开 8 点卡，四个开关记作 1000，表示数量 8。",
      hints: ["先开最左边的 8 点卡。", "离 9 还差 1。", "让最左和最右两盏亮，中间两盏灭。"],
      bridge: "下一关还是这四张卡，你自己选择要点亮哪几张。",
      review: "lamp-four"
    })
  ];
  var signStep = {
    id: "negative-card",
    title: "把最左边的卡读成负数",
    chapter: "asm",
    type: "number",
    prior: "以前的四张卡从左到右是 8、4、2、1。",
    next: "为了记负数，可以约定最左边这张算作 −8。",
    goal: "只有最左一盏亮时，按新的约定读数。",
    lesson: "比 0 小的数叫负数。例如欠 3 元可以记作 −3。现在把最左卡换成 −8，灯亮时算 −8，灯灭时算 0，其余卡片照旧。",
    worked: "0100 只有第二张卡亮。最左灯灭，新读法仍是 4。",
    example: "卡片：−8　4　2　1\n开关： 1　0　0　0",
    question: "只选中了 −8 这张卡，数值是多少？",
    answer: -8,
    hints: ["只看开关为 1 的卡。", "最左卡现在记作 −8。", "填 -8，带上减号。"],
    bridge: "如果右边还有灯亮，就把那些正数加回去。",
    review: "place-values"
  };
  var sign2 = foundationLessons.find((l) => l.id === "twos-complement");
  var ordering = [...foundationLessons.filter((l) => l !== sign2), ...assemblyLessons, ...pipelineLessons, ...openCoreLessons];
  var revisions = {
    ...logicSteps,
    ...assemblySteps,
    ...performanceSteps,
    "first-bit": {
      prior: "从一盏灭着的灯开始。",
      next: "试着动一下它的开关。",
      lesson: "按住灯下面的小滑块，往右拖到头再松手。灯亮时开关显示 1，往左拖回来，灯灭时显示 0。",
      example: "家里的灯有开和关两种状态。这里把亮记作 1，把灭记作 0。",
      goal: "向右拖动开关，让灯亮起来。",
      bridge: "你刚用 0 和 1 区分了两种状态。现在试试把灯关掉。"
    },
    "place-values": {
      before: firstSteps,
      prior: "你刚用 8 和 1 凑出了 9。",
      next: "试着多选一张卡，仍然只数亮起来的点。",
      review: "lamp-eight",
      goal: "用四张卡凑出 13 个点。",
      lesson: "先选用得上的最大卡，再看还差多少。随时可以关掉一盏灯，试另一种搭法。",
      example: "要凑 11，可以先取 8，还差 3，再取 2 和 1。灯的记法是 1011。",
      showCode: true,
      bridge: "你已经会把几个开关读成一个数。接下来让开关的变化沿着线传到另一端。"
    }
  };
  var signedLesson = {
    ...sign2,
    chapter: "asm",
    prior: "你会单独读 −8 那张卡了。",
    next: "右边亮着的正数卡可以加回去。",
    review: "negative-card",
    lesson: "仍用 −8、4、2、1 四张卡。这种用固定数量的位表示正数、零和负数的方法叫补码。",
    worked: "1010 的左灯贡献 −8，另一盏亮灯贡献 2，合计 −6。",
    bridge: "接下来计算寄存器里的数时，负数也可以一起参与加法。"
  };
  var lessons = [];
  for (const original of ordering) {
    const { before = [], example: worked, ...changes2 } = revisions[original.id] || {};
    if (original.id === "rv-add-registers") lessons.push(signStep, signedLesson);
    lessons.push(...before, { ...original, ...changes2, worked: worked ?? original.worked });
  }
  var recall = {
    "match-one-pair": "both-switches",
    "binary-sum-split": "different-inputs",
    "let-one-signal-through": "both-switches",
    "flip-what-you-saved": "hold-last-value",
    "find-instruction-at-pc": "four-bit-register",
    "rv-byte-size": "lamp-eight",
    "rv-read-addi": "rv-find-high-digits",
    "rv-mask-by-hand": "both-switches",
    "rv-bit-operations": "rv-mask-by-hand",
    "rv-address-or-value": "rv-read-one-line",
    "rv-byte-layout": "rv-next-word-address",
    "rv-next-after-call": "rv-countdown",
    "rv-debug-last-term": "rv-count-one-pass",
    "step-one-instruction": "rv-memory-word",
    "pipe-stages": "step-read-cell",
    "pipe-raw": "step-find-writer",
    "pipe-forward": "step-forward-result",
    "pipe-reorder": "step-cpi",
    "cache-local": "step-cache-hit",
    "perf-period": "step-clock-time",
    "cores-issue-width": "step-ready-pair",
    "cores-ready-first": "step-ready-bypass",
    "cores-retire-order": "step-commit-in-order"
  };
  lessons.forEach((l, i) => {
    if (i) l.review = recall[l.id] ?? l.review ?? lessons[i - 1].id;
  });
  var studyCourse = lessons;

  // lessons/circuit-course.js
  var names = { NOT: "非门", AND: "与门", OR: "或门", XOR: "异或门" };
  var gate = (type, pins, x, y, why) => ({ type, pins, position: { x, y }, why });
  var plans = {
    "wire-one-lamp": { gates: [], outputs: ["A"] },
    inverter: { gates: [gate("NOT", ["A"], 0.5, 0.5, "A 开时要让灯灭，先让非门把 A 的值反过来。")], outputs: ["G1"] },
    "both-switches": { gates: [gate("AND", ["A", "B"], 0.5, 0.5, "与门要同时读两个开关，只有两个都开才输出 1。")], outputs: ["G1"] },
    "either-switch": { gates: [gate("OR", ["A", "B"], 0.5, 0.5, "或门读两个开关，只要有一个开着就输出 1。")], outputs: ["G1"] },
    "different-inputs": { gates: [gate("XOR", ["A", "B"], 0.5, 0.5, "异或门比较两个开关。一个开、一个关时才输出 1。")], outputs: ["G1"] },
    decoder: { gates: [
      gate("NOT", ["A"], 0.14, 0.11, "做出“A 关着”的信号，给 0 号灯和 1 号灯共用。"),
      gate("NOT", ["B"], 0.14, 0.91, "做出“B 关着”的信号，给 0 号灯和 2 号灯共用。"),
      gate("AND", ["G1", "G2"], 0.8, 0.13, "0 号灯只认 00，两路开关都要先经过非门。"),
      gate("AND", ["G1", "B"], 0.8, 0.38, "1 号灯只认 01，A 关、B 开。"),
      gate("AND", ["A", "G2"], 0.8, 0.62, "2 号灯只认 10，A 开、B 关。"),
      gate("AND", ["A", "B"], 0.8, 0.87, "3 号灯只认 11，两个开关都开。")
    ], outputs: ["G3", "G4", "G5", "G6"] },
    "half-adder": { gates: [
      gate("XOR", ["A", "B"], 0.5, 0.27, "只有一个开关打开时，和的低位是 1。上面的异或门已经算出了这一位。"),
      gate("AND", ["A", "B"], 0.5, 0.73, "同一个开关可以给两扇门送信号。下面的与门只检查两个 1 是否相加，决定要不要进位。")
    ], outputs: ["G1", "G2"], missing: ["G2:1", "Y:1"], intro: "上面的线已经接好。点 A、B，看 Sum 怎样随两个输入变化。下半部分用同一对输入判断进位，现在给它补两根线。" },
    "add-the-incoming-bit": { gates: [
      gate("XOR", ["A", "B"], 0.2, 0.27, "第一扇异或门先算 A 加 B 的低位。"),
      gate("XOR", ["G1", "Cin"], 0.78, 0.5, "第二扇异或门把刚算出的低位和传来的 Cin 再加一次，只留下低位。")
    ], outputs: ["G2"] },
    "full-adder": { gates: [
      gate("XOR", ["A", "B"], 0.22, 0.12, "先算 A 加 B 的低位，送去和 Cin 相加。"),
      gate("AND", ["A", "B"], 0.54, 0.86, "A、B 同为 1 时，第一次相加产生进位。"),
      gate("XOR", ["G1", "Cin"], 0.54, 0.18, "上一关接好的两次异或已经给出了 Sum。"),
      gate("AND", ["G1", "Cin"], 0.54, 0.52, "第一次的低位和 Cin 都为 1 时，第二次相加也会进位。"),
      gate("OR", ["G2", "G4"], 0.86, 0.7, "两次相加中，只要有一次进位，Cout 就该亮。用或门合并这两个结果。")
    ], outputs: ["G3", "G5"], missing: ["G5:0", "G5:1", "Y:1"], intro: "Sum 已经接好。先点 A、B，让它们都为 1，看最下方与门输出 1。这是第一次相加的进位。另一个与门负责第二次进位，这一关只把两次进位合到 Cout。" },
    "let-one-signal-through": { gates: [gate("AND", ["B", "S"], 0.5, 0.5, "S 为 0，门就关上。S 为 1，B 的值才可以通过。")], outputs: ["G1"] },
    mux: { gates: [
      gate("NOT", ["S"], 0.2, 0.35, "B 要在 S 开时通过，A 恰好相反。非门把“S 关着”变成 1。"),
      gate("AND", ["A", "G1"], 0.54, 0.18, "这条路负责 A。把反过来的 S 送进去，它就只在 S 为 0 时放行。"),
      gate("AND", ["B", "S"], 0.54, 0.78, "上一关已经接过这一条路，S 为 1 时它放行 B。"),
      gate("OR", ["G2", "G3"], 0.86, 0.5, "两条路只会放行其中一路。或门把放行的数送给同一盏灯。")
    ], outputs: ["G4"], missing: ["G2:1", "G4:0"], intro: "B 和 S 的与门已经接好，这就是上一关的电路。现在给 A 加一条只在 S 关着时放行的路，再把它送到同一盏灯。" },
    "mini-alu": { gates: [
      gate("XOR", ["A", "B"], 0.16, 0.15, "异或门给出 A 加 B 的低位，OP 为 0 时选这个结果。"),
      gate("AND", ["A", "B"], 0.16, 0.49, "这扇与门计算 A 和 B 的按位与，OP 为 1 时选这个结果。"),
      gate("NOT", ["OP"], 0.16, 0.95, "选择开关现在叫 OP。把它反过来，就能选中第一种运算。"),
      gate("AND", ["G1", "G3"], 0.54, 0.26, "上方入口要接第一种运算的结果，OP 为 0 时这一路才能通过。"),
      gate("AND", ["G2", "OP"], 0.54, 0.66, "下方入口要接第二种运算的结果，OP 为 1 时这一路才能通过。"),
      gate("OR", ["G4", "G5"], 0.86, 0.5, "这是上一关选择器的出口，它把选中的结果送到灯 Y。")
    ], outputs: ["G6"], missing: ["G4:0", "G5:0"], intro: "右边是上一关的选择器。左边三扇门已经各算出一个结果。你只需把两个运算结果分别接到选择器的两个入口，再拨 OP 看灯选了哪一个。" }
  };
  function seed(l) {
    const p = plans[l.id];
    if (!p?.missing) return null;
    const nodes = p.gates.map((g, i) => {
      const id = "G" + (i + 1);
      return { id, gate: g.type, position: g.position, pins: g.pins.map((src, k) => p.missing.includes(id + ":" + k) ? "" : src) };
    });
    return { nodes, outputs: p.outputs.map((src, i) => p.missing.includes("Y:" + i) ? "" : src) };
  }
  function practice(l, saved) {
    return !!plans[l.id]?.missing && (saved.boardMode ?? (saved.nodes || saved.outputs ? "free" : "practice")) === "practice";
  }
  function match(l, d) {
    const p = plans[l.id], used = /* @__PURE__ */ new Set(), mapped = /* @__PURE__ */ new Map();
    const resolve = (id) => mapped.get(id)?.id ?? id;
    for (const [i, g] of p.gates.entries()) {
      const key2 = "G" + (i + 1), wanted = g.pins.map(resolve);
      const candidates = (d.nodes || []).filter((n) => !used.has(n.id) && n.gate === g.type);
      const score = (n) => n.pins.filter((pin) => pin && wanted.includes(pin)).length * 4 + Number(n.id === key2);
      const node = candidates.sort((a, b) => score(b) - score(a))[0];
      if (node) {
        mapped.set(key2, node);
        used.add(node.id);
      }
    }
    return mapped;
  }
  function layout(l, d) {
    const p = plans[l.id], mapped = match(l, d), positions = /* @__PURE__ */ new Map();
    p.gates.forEach((g, i) => {
      const n = mapped.get("G" + (i + 1));
      if (n) positions.set(n.id, g.position);
    });
    const rest = (d.nodes || []).filter((n) => !positions.has(n.id));
    return (d.nodes || []).map((n) => ({ ...n, position: positions.get(n.id) ?? { x: (rest.indexOf(n) + 1) / (rest.length + 1), y: 1 } }));
  }
  function next(l, d) {
    const plan = plans[l.id], rows = Logic.combinations(l), input = d.input ?? rows[0];
    if (Logic.truth(l, d).every((v, i) => v === l.expected[i])) {
      const now = rows.findIndex((row) => row.every((v, i2) => v === input[i2]));
      const order2 = rows.length === 8 ? ["mux", "mini-alu"].includes(l.id) ? [0, 4, 5, 7, 6, 2, 3, 1] : [0, 4, 6, 7, 5, 1, 3, 2] : rows.length === 4 ? [0, 2, 3, 1] : [0, 1];
      const other = order2[(order2.indexOf(now) + 1) % order2.length], i = input.findIndex((v, k2) => v !== rows[other][k2]);
      const lights2 = (word) => l.outputs.map((name, k2) => name + (word[k2] === "1" ? " 亮" : " 灭")).join("、");
      const [a, b, s] = input;
      const why = l.id === "half-adder" || l.id === "full-adder" ? "当前 " + input.join(" + ") + " = " + input.reduce((sum, v) => sum + v, 0) + "。Sum 表示留下的个位，Cout 亮表示向左进一位。" : l.id === "mux" ? "现在 S 为 " + s + "，Y 读取 " + (s ? "B" : "A") + " 的 " + (s ? b : a) + "。" : l.id === "mini-alu" ? "异或的结果是 " + (a ^ b) + "，按位与的结果是 " + (a & b) + "。现在 OP 为 " + s + "，Y 显示" + (s ? "按位与" : "异或") + "的结果。" : "每次只动一个开关，可以看出它影响哪盏灯。";
      return {
        kind: "test",
        title: "电路已接通，试一下开关",
        switchIndex: i,
        action: "现在" + lights2(l.expected[now]) + "。点一下 " + l.inputs[i] + "，预期" + lights2(l.expected[other]) + "。",
        reason: why + "按「检查并通关」会检验全部 " + rows.length + " 种拨法。"
      };
    }
    const mapped = match(l, d), resolve = (id) => mapped.get(id)?.id ?? id;
    function wire2(src, node, k2, reason) {
      const name = node ? node.id + " 左侧入口 " + (k2 + 1) : "灯 " + l.outputs[k2] + " 左侧圆点";
      const old = node ? node.pins[k2] : d.outputs?.[k2];
      return {
        kind: "wire",
        from: "s:" + src,
        to: node ? "g:" + node.id + ":" + k2 : "y:" + k2,
        title: "把 " + src + " 接到" + name,
        action: "按住 " + src + " 右侧金色圆点，拖到" + name + "再松手。" + (old ? "这会换下来自 " + old + " 的线。" : ""),
        reason
      };
    }
    for (const [i, g] of plan.gates.entries()) {
      const n = mapped.get("G" + (i + 1));
      if (!n) return { kind: "add", gate: g.type, title: "放入一扇" + names[g.type], action: "从元件栏按住「" + names[g.type] + " " + g.type + "」，拖到电路中间的空位再松手。", reason: g.why };
      const wanted = g.pins.map(resolve), swapped = wanted.slice().reverse();
      const fit = (list2) => list2.filter((s, k3) => s === n.pins[k3]).length;
      const ordered = fit(swapped) > fit(wanted) ? swapped : wanted;
      const k2 = ordered.findIndex((src, k3) => n.pins[k3] !== src);
      if (k2 >= 0) return wire2(ordered[k2], n, k2, g.why);
    }
    const k = plan.outputs.findIndex((src, k2) => d.outputs?.[k2] !== resolve(src));
    return wire2(resolve(plan.outputs[k]), null, k, "把已经算好的信号送到 " + l.outputs[k] + "，灯就能显示它是 0 还是 1。");
  }
  for (const l of studyCourse) {
    const p = plans[l.id];
    if (p?.intro) l.lesson = p.intro;
    if (l.startingCircuit && p) {
      l.startingCircuit.nodes = layout(l, l.startingCircuit);
    }
  }
  var CircuitCourse = { matches: (l) => !!plans[l.id], hasPractice: (l) => !!plans[l.id]?.missing, practice, seed, layout, next };

  // ui/drag-parts.js
  var clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function switchThumb() {
    return '<span class="lever" aria-hidden="true"></span>';
  }
  function bindSwitches(bench, onSet) {
    for (const button3 of bench.querySelectorAll("[data-switch]")) {
      let follow = function(e) {
        if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) >= 6) hold.dragged = true;
        if (hold.dragged) track.style.setProperty("--slide", preview(e.clientX));
      }, cancel = function() {
        hold = null;
        track.style.removeProperty("--slide");
      };
      const initial = Number(button3.getAttribute("aria-pressed") === "true");
      const track = button3.querySelector(".lever");
      let hold = null;
      const set = (value) => {
        if (value !== initial) onSet(Number(button3.dataset.switch), value, button3);
      };
      const preview = (x) => clamp(initial + (x - hold.x) / (track.offsetWidth - 19), 0, 1);
      button3.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || hold) return;
        e.preventDefault();
        hold = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false };
        button3.setPointerCapture(e.pointerId);
      });
      button3.addEventListener("pointermove", (e) => {
        if (hold?.id === e.pointerId) follow(e);
      });
      button3.addEventListener("pointerup", (e) => {
        if (hold?.id !== e.pointerId) return;
        follow(e);
        const value = hold.dragged ? Math.round(preview(e.clientX)) : 1 - initial;
        cancel();
        set(value);
      });
      button3.addEventListener("lostpointercapture", cancel);
      button3.addEventListener("pointercancel", cancel);
      button3.addEventListener("click", (e) => {
        if (e.detail === 0) set(1 - initial);
      });
      button3.addEventListener("keydown", (e) => {
        if (e.key === "Escape") cancel();
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          set(Number(e.key === "ArrowRight"));
        }
      });
    }
  }
  function position(node, index, total2) {
    if (node.position) return node.position;
    const columns = Math.ceil(total2 / 2);
    return {
      x: columns === 1 ? 0.5 : Math.floor(index / 2) / (columns - 1),
      y: index % 2 ? 0.76 : index === total2 - 1 ? 0.5 : 0.24
    };
  }
  var onElement = (el, x, y) => {
    const r = el?.getBoundingClientRect();
    return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  function place(card, p) {
    card.style.left = p.x * 100 + "%";
    card.style.top = p.y * 100 + "%";
  }
  function bindGates(root, draft, draw, commit2) {
    const field = root.querySelector(".gate-field");
    if (!field) return () => {
    };
    const nodes = draft.nodes || [];
    const board = root.querySelector(".wire-scroll"), bin = root.querySelector(".part-bin");
    const arranged = nodes.map((n, i) => ({ ...n, position: position(n, i, nodes.length) }));
    let drag = null, ghost = null, autoFrame = 0;
    function add(gate2, p) {
      const id = "G" + (Math.max(0, ...nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1);
      const node = { id, gate: gate2, pins: gate2 === "NOT" ? [""] : ["", ""], position: p };
      commit2({ nodes: [...arranged, node] }, null, "已放入 " + id + "。拖两端的圆点或点击两端圆点即可连线。");
    }
    function autoPlace(gate2) {
      const available = [0.5, 0.2, 0.8, 0.05, 0.95].flatMap((x) => [0.5, 0.15, 0.85].map((y) => ({ x, y })));
      const p = available.find((p2) => arranged.every((n) => Math.abs(n.position.x - p2.x) > 0.1 || Math.abs(n.position.y - p2.y) > 0.25));
      add(gate2, p || { x: 0.5, y: 0.5 });
    }
    function remove(id) {
      const rest = arranged.filter((n) => n.id !== id).map((n) => ({ ...n, pins: n.pins.map((s) => s === id ? "" : s) }));
      commit2({ nodes: rest, outputs: (draft.outputs || []).map((s) => s === id ? "" : s) }, null, "已移除 " + id + " 和接在它上面的线。");
    }
    function relative(x, y) {
      const r = field.getBoundingClientRect();
      return { x: clamp((x - drag.offsetX - r.left) / r.width, 0, 1), y: clamp((y - drag.offsetY - r.top) / r.height, 0, 1) };
    }
    function update(x, y) {
      const inside = onElement(board, x, y);
      bin?.classList.toggle("over", !!drag.card && onElement(bin, x, y));
      if (drag.card) {
        if (inside) {
          place(drag.card, relative(x, y));
          draw();
        }
      } else {
        ghost.style.left = x + "px";
        ghost.style.top = y + "px";
        if (inside) {
          const p = relative(x, y), r = field.getBoundingClientRect();
          ghost.style.left = r.left + p.x * r.width + "px";
          ghost.style.top = r.top + p.y * r.height + "px";
        }
      }
      board.classList.toggle("drop-ready", inside);
    }
    function autoPan() {
      if (!drag?.moving) return;
      const { x, y } = drag, r = board.getBoundingClientRect();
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
        drag.card.classList.remove("moving");
        draw();
      }
      ghost?.remove();
      ghost = null;
      root.classList.remove("moving-part");
      board.classList.remove("drop-ready");
      bin?.classList.remove("over");
      cancelAnimationFrame(autoFrame);
      drag = null;
    }
    root.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0 || drag || e.target.closest(".wire-jack")) return;
      const tool = e.target.closest("[data-add]"), card = e.target.closest("[data-node]");
      if (!tool && !card) return;
      e.preventDefault();
      const r = card?.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        tool,
        card,
        original: card && arranged.find((n) => n.id === card.dataset.node).position,
        ox: e.clientX,
        oy: e.clientY,
        x: e.clientX,
        y: e.clientY,
        offsetX: r ? e.clientX - r.left - r.width / 2 : 0,
        offsetY: r ? e.clientY - r.top - r.height / 2 : 0
      };
      (tool || card).setPointerCapture(e.pointerId);
    });
    root.addEventListener("pointermove", (e) => {
      if (drag?.id !== e.pointerId) return;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (!drag.moving) {
        if (Math.hypot(drag.x - drag.ox, drag.y - drag.oy) < 4) return;
        drag.moving = true;
        if (drag.card) {
          drag.card.classList.add("moving");
          root.classList.add("moving-part");
        } else {
          ghost = document.createElement("div");
          ghost.className = "part-ghost";
          ghost.textContent = drag.tool.textContent.trim();
          root.append(ghost);
        }
        autoFrame = requestAnimationFrame(autoPan);
      }
      update(drag.x, drag.y);
    });
    root.addEventListener("pointerup", (e) => {
      if (drag?.id !== e.pointerId) return;
      const { tool, card, moving } = drag, p = relative(e.clientX, e.clientY);
      const inBin = card && onElement(bin, e.clientX, e.clientY), inside = onElement(board, e.clientX, e.clientY);
      clear();
      if (!moving) {
        if (tool) autoPlace(tool.dataset.add);
        else if (card) {
          card.focus({ preventScroll: true });
          const msg = root.querySelector(".wire-message");
          if (msg) msg.textContent = "已选中 " + card.dataset.node + "：拖动可移动位置，" + (bin ? "按 Delete 键或拖到「拖到这里移除」可删除。" : "可通过圆点接线。");
        }
        return;
      }
      if (inBin) remove(card.dataset.node);
      else if (inside && tool) add(tool.dataset.add, p);
      else if (inside && card) {
        commit2({ nodes: arranged.map((n) => n.id === card.dataset.node ? { ...n, position: p } : n) }, null, "已移动 " + card.dataset.node + "，导线已跟随元件。");
      }
    });
    root.addEventListener("pointercancel", (e) => {
      if (drag?.id === e.pointerId) clear();
    });
    root.addEventListener("lostpointercapture", (e) => {
      if (drag?.id === e.pointerId) clear();
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") clear();
      const card = e.target.closest("[data-node]");
      if (bin && card && card === e.target && ["Delete", "Backspace"].includes(e.key)) {
        e.preventDefault();
        remove(card.dataset.node);
      }
    });
    root.addEventListener("click", (e) => {
      const tool = e.target.closest("[data-add]");
      if (e.detail !== 0 || !tool) return;
      autoPlace(tool.dataset.add);
      document.querySelector("#bench [data-node]:last-child")?.focus({ preventScroll: true });
    });
    return clear;
  }
  var DragParts = { position, bindGates, switchThumb, bindSwitches };

  // ui/pair-guide.js
  var matches = (l) => l.id === "match-one-pair";
  var names2 = { NOT: "非门", AND: "与门" };
  function gates(d) {
    const nodes = d.nodes || [], byId = new Map(nodes.map((n) => [n.id, n]));
    const ands = nodes.filter((n) => n.gate === "AND"), nots = nodes.filter((n) => n.gate === "NOT");
    const and = ands.find((n) => n.id === d.outputs?.[0]) || ands.find((n) => n.pins.includes("B")) || ands[0];
    const feeding = and?.pins.map((id) => byId.get(id)).filter((n) => n?.gate === "NOT") || [];
    const not = feeding.find((n) => n.pins[0] === "A") || nots.find((n) => n.pins[0] === "A") || feeding[0] || nots[0];
    return { not, and };
  }
  function layout2(d, force = false) {
    const { not, and } = gates(d), nodes = d.nodes || [];
    const oldRow = nodes.length === 2 && not?.position?.x === 0.5 && not.position.y === 0.24 && and?.position?.x === 0.5 && and.position.y === 0.76;
    const extra = nodes.filter((n) => n !== not && n !== and);
    return nodes.map((n) => {
      if (n.position && !force && !oldRow) return n;
      const position2 = n === not ? { x: 0.22, y: 0.22 } : n === and ? { x: 0.78, y: 0.5 } : { x: (extra.indexOf(n) + 1) / (extra.length + 1), y: 0.92 };
      return { ...n, position: position2 };
    });
  }
  function wire(fromId, to, pin, old, reason) {
    const input = to ? to.id + " 左侧的入口 " + (pin + 1) : "灯 Y 左侧的圆点";
    return {
      kind: "wire",
      from: "s:" + fromId,
      to: to ? "g:" + to.id + ":" + pin : "y:0",
      title: "从 " + fromId + " 拖到 " + (to ? to.id + " 的入口 " + (pin + 1) : "灯 Y"),
      action: "按住 " + fromId + " 右侧的金色圆点，拖到" + input + "再松手。" + (old ? "这会换下来自 " + old + " 的线。" : ""),
      reason
    };
  }
  function next2(l, d) {
    const { not, and } = gates(d), input = d.input || [0, 0], [a, b] = input;
    if (Logic.truth(l, d).every((v, i) => v === l.expected[i])) {
      const why = a === 0 && b === 1 ? "A 关、B 开，两个条件同时满足，灯 Y 亮。" : "现在 " + (a === 1 ? "A 开着" : "A 关着") + "、" + (b === 1 ? "B 开着" : "B 关着") + "，灯 Y 灭。";
      const action = a === 0 && b === 1 ? "点一下 A，让它从 0 变成 1。保持 B 为 1，看灯会不会熄灭。" : a === 1 ? "点一下 A，把它关到 0。" + (b ? "观察灯是否亮起。" : "再点 B，把它开到 1。") : "保持 A 为 0，点一下 B，让它从 0 变成 1。";
      return {
        kind: "test",
        title: "线已接对，试试什么情况下灯会亮",
        action: why + action,
        reason: "分别只改一个开关。四种拨法中，只有 A=0、B=1 时 Y 应该亮；按「检查并通关」可核对四种结果。",
        switchIndex: a === 0 && b === 0 ? 1 : 0
      };
    }
    if (!not || !and) {
      const gate2 = !not ? "NOT" : "AND";
      return { kind: "add", gate: gate2, title: "先放入一扇" + names2[gate2], action: "把元件栏里的「" + names2[gate2] + " " + gate2 + "」拖到画布上。", reason: !not ? "A 关着也要算条件成立，需要用非门把 A 的 0 变成 1。" : "与门把两个条件合起来，两个入口都是 1 时才点灯。" };
    }
    if (not.pins[0] !== "A") return wire("A", not, 0, not.pins[0], "先让非门读取 A。这样 A 关着时，非门右端才会送出 1。");
    const bPin = and.pins[1] === "B" ? 1 : and.pins[0] === "B" ? 0 : and.pins[1] === not.id ? 0 : 1;
    if (and.pins[bPin] !== "B") return wire("B", and, bPin, and.pins[bPin], "B 开着时本来就是 1，可以直接送给与门。");
    const nPin = 1 - bPin;
    if (and.pins[nPin] !== not.id) return wire(not.id, and, nPin, and.pins[nPin], "假如直接接 A，A 关着时与门收到的是 0。改接非门的输出，A 关着时这个入口收到的就是 1。");
    return wire(and.id, null, 0, d.outputs?.[0], "现在两个条件已经在与门汇合，把它的输出送给灯。");
  }
  var buttonLabel = (step2) => ({ wire: "标出这根线", test: "标出要试的开关", inspect: "看读数说明", add: "标出元件" })[step2.kind];
  function panel(step2) {
    const h4 = Bench.html;
    return '<section class="pair-guide" aria-label="当前操作"><div><h3>' + h4(step2.title) + "</h3><p>" + h4(step2.action) + '</p><p class="pair-reason" hidden>' + h4(step2.reason) + '</p></div><button type="button" class="btn pair-help" aria-expanded="false" data-click="study-hint">' + buttonLabel(step2) + "</button></section>";
  }
  var PairGuide = { matches, layout: layout2, next: next2, panel, buttonLabel };

  // ui/wiring.js
  var names3 = { AND: "与门", OR: "或门", XOR: "异或门", NOT: "非门", NAND: "与非门", NOR: "或非门", XNOR: "同或门" };
  var h = (value) => Bench.html(value);
  var sourceKey = (id) => "s:" + id;
  var gateKey = (id, pin) => "g:" + id + ":" + pin;
  var outKey = (i) => "y:" + i;
  var mounted = null;
  function jack(key2, label, side, { from = "", value = null } = {}) {
    return '<button type="button" class="wire-jack ' + side + '" data-jack="' + h(key2) + '" data-side="' + side + '" data-from="' + h(from) + '" data-value="' + (value ?? "") + '" aria-label="' + h(label) + '" title="' + h(label) + (from ? " · 拖到空白处拔线" : "") + '"><i></i></button>';
  }
  function stage(content, style = "") {
    return '<div class="wire-scroll"><div class="wire-stage" style="' + style + '"><canvas class="wire-ink" aria-hidden="true"></canvas>' + content + "</div></div>";
  }
  function toolsBar(gates2, hasNodes, arrange = false) {
    if (!gates2.length) return "";
    return '<div class="wire-tools"><span>添加元件</span>' + gates2.map((g) => '<button type="button" class="part-tool" data-add="' + g + '" title="点击自动放入，或按住拖到画布指定位置"><i aria-hidden="true">⠿</i> ' + names3[g] + " <small>" + g + "</small></button>").join("") + (arrange && hasNodes ? '<button type="button" class="btn pair-arrange" data-arrange>整理电路</button>' : "") + (hasNodes ? '<span class="part-bin">拖到这里移除</span>' : "") + "</div>";
  }
  function circuit(l, d, { guideStep = null } = {}) {
    const nodes = d.nodes || [], outputs = d.outputs || [], inputs = d.input || l.inputs.map(() => 0);
    const sim = Logic.simulate(l, d, inputs);
    const pair = !!guideStep || PairGuide.matches(l), coached = CircuitCourse.matches(l);
    const column = (s) => '<div class="wire-column">' + s + "</div>";
    const inCol = l.inputs.map((id, i) => {
      const v = inputs[i];
      return '<div class="wire-unit input-unit"><button type="button" class="wire-switch" data-switch="' + i + '" aria-label="拨动开关 ' + h(id) + '" aria-pressed="' + Boolean(v) + '" title="点击切换，也可向右拖开、向左拖关">' + DragParts.switchThumb() + "<strong>" + h(id) + "</strong><small>开关 · " + v + "</small></button>" + jack(sourceKey(id), id + " 出线端", "source", { value: v }) + "</div>";
    });
    const outCol = l.outputs.map((id, i) => {
      const v = sim.result[i], from = outputs[i];
      return '<div class="wire-unit output-unit ' + (v === 1 ? "glowing" : "") + '">' + jack(outKey(i), id + " 进线端", "sink", { from: from ? sourceKey(from) : "" }) + '<span class="wire-lamp"></span><strong>' + h(id) + "</strong><small>" + (!from ? "待接线" : v == null ? guideStep ? "等接线" : "上游未接齐" : v ? "灯亮 · 1" : "灯灭 · 0") + "</small></div>";
    });
    const gateCards = nodes.map((n, i) => {
      const pins = n.pins.map((from, k) => '<div class="gate-inlet">' + jack(gateKey(n.id, k), n.id + " 输入 " + (k + 1), "sink", { from: from ? sourceKey(from) : "" }) + "<span>" + (k + 1) + "</span></div>").join("");
      const p = DragParts.position(n, i, nodes.length);
      const label = pair || coached ? "<small>" + h(n.id) + " · " + h(n.gate) + "</small><strong>" + names3[n.gate] + '</strong><span class="pair-value" data-high="' + (sim.signals[n.id] === 1) + '">' + (sim.signals[n.id] == null ? "待接齐" : "输出 " + sim.signals[n.id]) + "</span>" : "<small>" + h(n.id) + " · " + names3[n.gate] + "</small><strong>" + h(n.gate) + "</strong>";
      return '<div class="wire-unit gate-unit" data-node="' + h(n.id) + '" tabindex="0" aria-label="' + h(n.id) + " " + names3[n.gate] + '" title="拖动门身来移动元件" style="left:' + p.x * 100 + "%;top:" + p.y * 100 + '%"><div class="gate-inlets">' + pins + "</div>" + label + jack(sourceKey(n.id), n.id + " 出线端", "source", { value: sim.signals[n.id] }) + "</div>";
    });
    const columns = column(inCol.join("")) + column(outCol.join(""));
    const needsSpace = l.inputs.length > 2 || l.outputs.length > 2;
    const wide = needsSpace || coached && nodes.length > 2;
    const boardMin = pair ? 294 : wide ? nodes.length >= 4 ? 720 : 540 : coached ? 294 : l.gates.length ? 332 : 248;
    const field = l.gates.length ? '<div class="gate-field">' + (nodes.length ? gateCards.join("") : '<span class="drop-guide">拖入逻辑门</span>') + "</div>" : "";
    const table = Logic.truth(l, d);
    const rows = Logic.combinations(l).map((v, i) => "<tr><td>" + v.join("　") + "</td><td>" + String(l.expected[i]).split("").join("　") + "</td><td>" + table[i].split("").join("　") + "</td></tr>").join("");
    const step2 = guideStep || (coached ? CircuitCourse.next(l, d) : pair ? PairGuide.next(l, d) : null);
    const guide2 = step2 ? PairGuide.panel(step2) : "";
    const mode = CircuitCourse.hasPractice(l) ? '<div class="practice-mode"><span>' + (d.boardMode === "practice" ? "分步练习" : "自由接线") + '</span><button type="button" class="decoder-mode" data-board-mode="' + (d.boardMode === "practice" ? "free" : "practice") + '">' + (d.boardMode === "practice" ? "从空白画布自由搭建" : "回到分步练习") + "</button></div>" : "";
    const toolbar = guideStep ? "" : toolsBar(l.gates, !!nodes.length, pair || coached);
    const view = '<div class="wire-navigation" hidden><span>横向查看</span><button type="button" data-pan="0">开关</button><button type="button" data-pan=".5">中间元件</button><button type="button" data-pan="1">输出灯</button><span class="output-monitor">' + l.outputs.map((id, i) => h(id) + " " + (sim.result[i] == null ? "待接齐" : sim.result[i] ? "亮" : "灭")).join(" · ") + "</span></div>";
    const height = wide ? Math.max(310, 88 * Math.max(l.inputs.length, l.outputs.length), nodes.length >= 5 ? 410 : nodes.length >= 4 ? 380 : 0) : l.gates.length ? 250 : 174;
    return '<div class="wiring' + (pair || coached && !wide ? " pair-board" : "") + (coached && wide ? " layered-board" : "") + '">' + mode + guide2 + toolbar + view + stage('<div class="wire-columns">' + columns + "</div>" + field, "--board-min:" + boardMin + "px;--board-height:" + height + "px") + '<p class="wire-message" role="status"></p></div><details><summary>查看全部输入组合和当前输出</summary><table class="data"><thead><tr><th>' + l.inputs.join("　") + "</th><th>目标 " + l.outputs.join(" / ") + "</th><th>当前输出</th></tr></thead><tbody>" + rows + "</tbody></table></details>";
  }
  function controlBoard(groups, options4, values, step2) {
    const rows = groups.map((group, i) => {
      const connected = values[i];
      const signals = options4[i].map(([id, text]) => '<div class="control-source"><span>' + h(text) + "</span>" + jack("cs:" + i + ":" + id, text + " 出线端", "source", { value: connected === id ? 1 : 0 }) + "</div>").join("");
      return '<div class="wire-control-row"><div class="control-options">' + signals + '</div><div class="control-in">' + jack("ct:" + i, group + " 进线端", "sink", { from: connected ? "cs:" + i + ":" + connected : "" }) + "<b>" + h(group) + "</b></div></div>";
    }).join("");
    return '<div class="wiring">' + PairGuide.panel(step2) + stage('<div class="control-rack">' + rows + "</div>", "--board-min:258px") + '<p class="wire-message" role="status"></p></div>';
  }
  function changes(l, d, source, dest) {
    if (l.type === "datapath") {
      const index = Number(dest.split(":")[1]), parts = source?.split(":");
      if (parts && Number(parts[1]) !== index) throw Error("请把控制线接到同一行对应的进线端。");
      const control = [...d.control || ["", "", "", ""]];
      control[index] = parts ? parts[2] : "";
      return { control };
    }
    const id = source ? source.slice(2) : "";
    if (dest.startsWith("y:")) {
      const outputs = [...d.outputs || []];
      outputs[Number(dest.slice(2))] = id;
      return { outputs };
    }
    const [, to, pin] = dest.split(":"), nodes = d.nodes || [];
    const byId = new Map(nodes.map((n) => [n.id, n])), seen = /* @__PURE__ */ new Set();
    function reaches(signal) {
      if (signal === to) return true;
      if (seen.has(signal)) return false;
      seen.add(signal);
      return byId.get(signal)?.pins.some(reaches) || false;
    }
    if (id && reaches(id)) throw Error("这条线会绕回同一个门。这一关需要信号从开关一路传向灯。");
    return { nodes: nodes.map((n) => n.id === to ? { ...n, pins: n.pins.map((old, i) => i === Number(pin) ? id : old) } : n) };
  }
  function unmount() {
    if (mounted) {
      mounted.disconnect();
      mounted = null;
    }
  }
  function mount(l, d, { guideStep = null, save = session.setLabDraft } = {}) {
    unmount();
    const root = document.querySelector("#bench .wiring");
    if (!root) return;
    const board = root.querySelector(".wire-stage"), scroll = root.querySelector(".wire-scroll");
    const theme = getComputedStyle(root);
    const highColor = theme.getPropertyValue("--signal").trim();
    const lowColor = theme.getPropertyValue("--signal-low").trim();
    const guideColor = theme.getPropertyValue("--guide-wire").trim();
    const canvas = root.querySelector("canvas"), ctx = canvas.getContext("2d"), message = root.querySelector(".wire-message");
    const jacks = [...root.querySelectorAll(".wire-jack")], byKey = new Map(jacks.map((j) => [j.dataset.jack, j]));
    const sinks = jacks.filter((j) => j.dataset.from);
    const step2 = guideStep || (PairGuide.matches(l) ? PairGuide.next(l, d) : CircuitCourse.matches(l) ? CircuitCourse.next(l, d) : l.type === "datapath" ? Bench.controlHint(l, d) : null);
    const nav = root.querySelector(".wire-navigation");
    nav?.addEventListener("click", (e) => {
      const button3 = e.target.closest("[data-pan]");
      if (button3) scroll.scrollLeft = Number(button3.dataset.pan) * (scroll.scrollWidth - scroll.clientWidth);
    });
    root.querySelector("[data-board-mode]")?.addEventListener("click", (e) => save({ boardMode: e.currentTarget.dataset.boardMode }));
    let guideVisible = false;
    const resting = l.type === "datapath" ? "把左边圆点拖到或点击右边同一行的圆点。" : l.id === "wire-one-lamp" ? "按住 A 右侧圆点拖到 Y 左侧圆点，或依次点击两个圆点。" : (d.nodes || []).length ? "拖门身可挪位置，拖或依次点击两端圆点可接线。" : "点击或拖上方元件到画布上。";
    let anchor = null, gesture = null, tip = null, hover = null, focusAfter = false, panFrame = 0;
    message.textContent = resting + (sinks.length ? " 从已接入口拖到空白处或按 Delete 键可拔线。" : "");
    function notify(s) {
      message.textContent = s;
    }
    function commit2(patch2, focusKey, note) {
      const left = scroll.scrollLeft, top = scroll.scrollTop;
      save(patch2);
      const newRoot = document.querySelector("#bench .wiring"), newScroll = newRoot.querySelector(".wire-scroll");
      newScroll.scrollLeft = left;
      newScroll.scrollTop = top;
      newRoot.querySelector(".wire-message").textContent = note;
      if (focusKey) [...newRoot.querySelectorAll(".wire-jack")].find((j) => j.dataset.jack === focusKey)?.focus({ preventScroll: true });
    }
    function center(j) {
      const r = j.getBoundingClientRect(), b = board.getBoundingClientRect();
      return { x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top };
    }
    function local(x, y) {
      const b = board.getBoundingClientRect();
      return { x: x - b.left, y: y - b.top };
    }
    function curveClear(a, b, c1, c2, others) {
      for (let j = 1; j < 32; j++) {
        const t = j / 32, u = 1 - t;
        const p = {
          x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
          y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y
        };
        if (others.some((r) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom)) return false;
      }
      return true;
    }
    function bypass(a, b, cards2, bend, lane = 0) {
      const inside = (p, r) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
      const others = cards2.filter((r) => !inside(a, r) && !inside(b, r));
      const c1 = { x: a.x + bend, y: a.y }, c2 = { x: b.x - bend, y: b.y };
      if (curveClear(a, b, c1, c2, others)) return null;
      const hit3 = others.filter((r) => r.right > a.x && r.left < b.x);
      if (hit3.length) {
        const minTop = Math.min(...hit3.map((r) => r.top)), maxBot = Math.max(...hit3.map((r) => r.bottom));
        const candidates = [14, 24, 36].flatMap((pad) => [minTop - pad - lane % 3 * 4, maxBot + pad + lane % 3 * 4]).filter((y) => y >= 8 && y <= board.clientHeight - 8).sort((u, v) => Math.abs(u - a.y) + Math.abs(u - b.y) - (Math.abs(v - a.y) + Math.abs(v - b.y)));
        for (const cy of candidates) {
          const d1 = { x: a.x + bend, y: cy }, d2 = { x: b.x - bend, y: cy };
          if (curveClear(a, b, d1, d2, others)) return { curve: [d1, d2] };
        }
      }
      const clear2 = (p, q) => others.every((r) => Math.max(p.x, q.x) <= r.left || Math.min(p.x, q.x) >= r.right || Math.max(p.y, q.y) <= r.top || Math.min(p.y, q.y) >= r.bottom);
      const offset = lane % 4 * 4;
      const ys = [a.y, b.y, ...others.flatMap((r) => [r.top - 5 - offset, r.bottom + 5 + offset])].filter((y) => y >= 5 && y <= board.clientHeight - 5);
      const inner = others.flatMap((r) => [r.left - 4, r.right + 4]).filter((x) => x > a.x + 12 && x < b.x - 12);
      const xs = [a.x + 12 + offset, ...inner, b.x - 12 - offset];
      let best = null, shortest = Infinity;
      for (const y of ys) for (const left of xs) for (const right of xs) {
        if (left > right) continue;
        const pts = [a, { x: left, y: a.y }, { x: left, y }, { x: right, y }, { x: right, y: b.y }, b];
        if (!pts.slice(1).every((p, i) => clear2(pts[i], p))) continue;
        const score = Math.abs(y - a.y) + Math.abs(y - b.y) + (left - a.x + b.x - right) * 0.015;
        if (score < shortest) {
          best = pts;
          shortest = score;
        }
      }
      return best ? { pts: best } : null;
    }
    function rounded(points) {
      const path = [];
      for (const p of points) {
        const prev = path.at(-1), before = path.at(-2);
        if (prev && p.x === prev.x && p.y === prev.y) continue;
        if (before && (p.x === prev.x && prev.x === before.x || p.y === prev.y && prev.y === before.y)) path.pop();
        path.push(p);
      }
      for (let i = 1; i < path.length - 1; i++) {
        const a = path[i - 1], p = path[i], b = path[i + 1];
        const r = Math.min(7, Math.hypot(p.x - a.x, p.y - a.y) / 2, Math.hypot(b.x - p.x, b.y - p.y) / 2);
        ctx.lineTo(p.x - Math.sign(p.x - a.x) * r, p.y - Math.sign(p.y - a.y) * r);
        ctx.quadraticCurveTo(p.x, p.y, p.x + Math.sign(b.x - p.x) * r, p.y + Math.sign(b.y - p.y) * r);
      }
      ctx.lineTo(path.at(-1).x, path.at(-1).y);
    }
    function drawLine(a, b, color, dashed = false, lane = 0, cards2 = []) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (b.x >= a.x + 8) {
        const bend = Math.max(18, (b.x - a.x) * 0.42);
        const via = cards2.length ? bypass(a, b, cards2, bend, lane) : null;
        if (via?.curve) ctx.bezierCurveTo(via.curve[0].x, via.curve[0].y, via.curve[1].x, via.curve[1].y, b.x, b.y);
        else if (via?.pts) rounded(via.pts);
        else ctx.bezierCurveTo(a.x + bend, a.y, b.x - bend, b.y, b.x, b.y);
      } else {
        const around = Math.max(10, Math.min(a.y, b.y) - 42 - lane * 4);
        ctx.bezierCurveTo(a.x + 38, a.y, a.x + 38, around, a.x + 20, around);
        ctx.lineTo(b.x - 20, around);
        ctx.bezierCurveTo(b.x - 38, around, b.x - 38, b.y, b.x, b.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = dashed ? 2.5 : 3.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash(dashed ? [7, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function draw() {
      const w = board.clientWidth, h4 = board.clientHeight, r = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h4 * r)) {
        canvas.width = Math.round(w * r);
        canvas.height = Math.round(h4 * r);
      }
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.clearRect(0, 0, w, h4);
      const rect = board.getBoundingClientRect();
      const cards2 = [...board.querySelectorAll(".gate-unit")].map((el) => {
        const b = el.getBoundingClientRect();
        return { left: b.left - rect.left - 4, right: b.right - rect.left + 4, top: b.top - rect.top - 4, bottom: b.bottom - rect.top + 4 };
      });
      sinks.forEach((end, i) => {
        const start = byKey.get(end.dataset.from);
        if (start && !(gesture?.dragging && gesture.start === end)) drawLine(center(start), center(end), start.dataset.value === "1" ? highColor : lowColor, false, i % 6, cards2);
      });
      if (guideVisible && step2?.kind === "wire" && !anchor) {
        const a = byKey.get(step2.from), b = byKey.get(step2.to);
        if (a && b) drawLine(center(a), center(b), guideColor, true, 0, cards2);
      }
      if (anchor && tip) {
        const point = hover ? center(hover) : tip, start = center(anchor);
        if (anchor.dataset.side === "source") drawLine(start, point, guideColor, true);
        else drawLine(point, start, guideColor, true);
      }
    }
    function highlight() {
      for (const j of jacks) {
        j.classList.toggle("armed", j === anchor);
        j.classList.toggle("target", !!anchor && j.dataset.side !== anchor.dataset.side);
        j.classList.toggle("near", j === hover);
      }
      draw();
    }
    function clear() {
      anchor = null;
      tip = null;
      hover = null;
      highlight();
    }
    function arm(j, hintNote) {
      anchor = j;
      tip = null;
      hover = null;
      highlight();
      notify(hintNote || "已选中 " + j.getAttribute("aria-label") + "，点击另一端圆点即可接线（再点一次取消）。");
    }
    function connect(a, b) {
      if (a.dataset.side === b.dataset.side) {
        clear();
        notify("一根线要连接一个出线端和一个进线端。");
        return;
      }
      const [start, end] = a.dataset.side === "source" ? [a, b] : [b, a];
      try {
        const update = changes(l, d, start.dataset.jack, end.dataset.jack);
        const note = l.id === "wire-one-lamp" ? "A 和 Y 已接通。点一下开关 A，看看灯怎样变化。" : "已连接 " + start.getAttribute("aria-label") + " → " + end.getAttribute("aria-label") + "。";
        commit2(update, focusAfter ? end.dataset.jack : null, note);
      } catch (e) {
        clear();
        notify(e.message);
      }
    }
    function detach(j) {
      if (!j?.dataset.from) return;
      commit2(changes(l, d, null, j.dataset.jack), focusAfter ? j.dataset.jack : null, "已从 " + j.getAttribute("aria-label") + " 拔下这根线。");
    }
    function hit2(x, y) {
      const el = document.elementFromPoint(x, y)?.closest(".wire-jack");
      return el && board.contains(el) ? el : null;
    }
    function aim(x, y) {
      tip = local(x, y);
      const j = hit2(x, y), oldEnd = gesture?.start;
      if (oldEnd?.dataset.from) {
        anchor = j?.dataset.side === "source" ? oldEnd : byKey.get(oldEnd.dataset.from);
      }
      hover = j && j !== anchor && j.dataset.side !== anchor.dataset.side ? j : null;
      highlight();
    }
    function pan() {
      if (!gesture?.dragging) return;
      const { x, y } = gesture, r = scroll.getBoundingClientRect();
      if (y >= r.top && y <= r.bottom && scroll.scrollWidth > scroll.clientWidth) {
        const speed = x > r.right - 24 ? 10 : x < r.left + 24 ? -10 : 0;
        if (speed) {
          const old = scroll.scrollLeft;
          scroll.scrollLeft += speed;
          if (old !== scroll.scrollLeft) aim(x, y);
        }
      }
      panFrame = requestAnimationFrame(pan);
    }
    board.addEventListener("pointerdown", (e) => {
      const j = e.target.closest(".wire-jack");
      if (!j) {
        if (anchor && !gesture && !e.target.closest(".wire-unit,.control-source,.control-in")) {
          clear();
          notify(resting);
        }
        return;
      }
      if (!e.isPrimary || e.button !== 0 || gesture) return;
      e.preventDefault();
      focusAfter = false;
      j.focus({ preventScroll: true });
      const prevAnchor = anchor;
      gesture = { id: e.pointerId, start: j, prevAnchor, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, dragging: false };
      board.setPointerCapture(e.pointerId);
      if (!prevAnchor || prevAnchor.dataset.side === j.dataset.side) arm(j);
    });
    board.addEventListener("pointermove", (e) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      gesture.x = e.clientX;
      gesture.y = e.clientY;
      if (!gesture.dragging && Math.hypot(e.clientX - gesture.ox, e.clientY - gesture.oy) >= 4) {
        gesture.dragging = true;
        arm(byKey.get(gesture.start.dataset.from) || gesture.start, "正在拖线，松手接到目标圆点。");
        panFrame = requestAnimationFrame(pan);
      }
      if (gesture.dragging) aim(e.clientX, e.clientY);
    });
    board.addEventListener("pointerup", (e) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const g = gesture;
      gesture = null;
      cancelAnimationFrame(panFrame);
      if (board.hasPointerCapture(e.pointerId)) board.releasePointerCapture(e.pointerId);
      if (g.dragging) {
        const end = hit2(e.clientX, e.clientY);
        if (g.start.dataset.from && end?.dataset.side === "sink" && end !== g.start) {
          try {
            const cut = changes(l, d, null, g.start.dataset.jack);
            const join = changes(l, { ...d, ...cut }, g.start.dataset.from, end.dataset.jack);
            commit2({ ...cut, ...join }, null, "线头已移到 " + end.getAttribute("aria-label") + "。");
          } catch (error) {
            clear();
            notify(error.message);
          }
        } else if (end && end !== g.start) {
          connect(g.start, end);
        } else {
          const under = document.elementFromPoint(e.clientX, e.clientY);
          clear();
          if (g.start.dataset.from && board.contains(under) && !under.closest(".wire-unit,.wire-jack,.control-source,.control-in")) detach(g.start);
          else notify(resting);
        }
      } else if (g.prevAnchor === g.start) {
        clear();
        notify(resting);
      } else if (g.prevAnchor && g.prevAnchor.dataset.side !== g.start.dataset.side) {
        connect(g.prevAnchor, g.start);
      } else {
        const note = g.start.dataset.from ? "已选中 " + g.start.getAttribute("aria-label") + "：点击出线端可改接，拖到空白处或按 Delete 键可拔线。" : "";
        arm(g.start, note);
      }
    });
    function cancelWire() {
      gesture = null;
      cancelAnimationFrame(panFrame);
      clear();
      notify(resting);
    }
    board.addEventListener("pointercancel", cancelWire);
    board.addEventListener("lostpointercapture", (e) => {
      if (gesture?.id === e.pointerId) cancelWire();
    });
    board.addEventListener("click", (e) => {
      const j = e.target.closest(".wire-jack");
      if (j && e.detail === 0) {
        focusAfter = true;
        if (anchor === j) {
          clear();
          notify(resting);
        } else if (anchor) connect(anchor, j);
        else arm(j);
      }
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") cancelWire();
      if (["Backspace", "Delete"].includes(e.key) && e.target.closest(".wire-jack")?.dataset.from) {
        e.preventDefault();
        focusAfter = true;
        detach(e.target.closest(".wire-jack"));
      }
    });
    DragParts.bindSwitches(root, (i, value) => {
      const inputs = [...d.input || l.inputs.map(() => 0)];
      inputs[i] = value;
      commit2({ input: inputs }, null, "开关 " + l.inputs[i] + " 已拨到 " + value + "。");
      document.querySelector('[data-switch="' + i + '"]')?.focus({ preventScroll: true });
    });
    const cancelPart = DragParts.bindGates(root, d, draw, commit2);
    function resize() {
      if (nav) nav.hidden = scroll.scrollWidth <= scroll.clientWidth + 1;
      draw();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(board);
    observer.observe(scroll);
    resize();
    function showPairHint(show) {
      if (!step2) return;
      guideVisible = show;
      const help = root.querySelector(".pair-help");
      help.setAttribute("aria-expanded", String(show));
      help.textContent = show ? "收起提示" : PairGuide.buttonLabel(step2);
      root.querySelector(".pair-reason").hidden = !show;
      if (step2.kind === "wire") {
        byKey.get(step2.from)?.classList.toggle("pair-from", show);
        byKey.get(step2.to)?.classList.toggle("pair-to", show);
      } else {
        const control = step2.kind === "add" ? root.querySelector('[data-add="' + step2.gate + '"]') : root.querySelector('[data-switch="' + step2.switchIndex + '"]');
        control?.classList.toggle("pair-mark", show);
      }
      draw();
    }
    root.querySelector("[data-arrange]")?.addEventListener("click", () => {
      commit2({ nodes: CircuitCourse.matches(l) ? CircuitCourse.layout(l, d) : PairGuide.layout(d, true) }, null, "已按信号从左到右排列元件。");
      document.querySelector("#bench [data-arrange]")?.focus({ preventScroll: true });
    });
    mounted = { showPairHint, disconnect() {
      observer.disconnect();
      cancelAnimationFrame(panFrame);
      cancelPart();
    } };
  }
  var Wiring = { circuit, controlBoard, changes, mount, unmount, showPairHint: (show) => mounted?.showPairHint(show) };

  // ui/decoder.js
  var matches2 = (l) => l.id === "decoder";
  var guided = (l, d) => matches2(l) && d.decoderMode !== "free";
  var page = (d) => d.walk?.page ?? 0;
  var hasBoardHint = (l, d) => guided(l, d) && page(d) > 0 && page(d) < 5;
  var binary = (n) => n.toString(2).padStart(2, "0");
  var switches = (n) => [n >> 1, n & 1];
  var number = ([a, b]) => 2 * a + b;
  var order = [1, 3, 2, 0];
  var titles = ["先认灯号", "接回上一关的 1 号灯", "两个都开，亮 3 号灯", "换成 B 关，亮 2 号灯", "两个都关，亮 0 号灯", "合起来试四盏灯"];
  var goals = ["保持 A 关着，打开 B，找到 1 号灯。", "只让 1 号灯在 A 关、B 开时亮。", "只让 3 号灯在两个开关都打开时亮。", "只让 2 号灯在 A 开、B 关时亮。", "只让 0 号灯在两个开关都关着时亮。", "试拨 A 和 B，检查每种拨法是否只亮一盏灯。"];
  var reasons = [
    "上一关的灯只认“A 关、B 开”。现在给它起名叫 Y1，也就是 1 号灯。接法和上一关一样。",
    "3 号灯认的是“A 开、B 开”。两个开关开着时本来就是 1，所以 A 和 B 都可以直接接进与门。A 已经接好。",
    "1 号灯要 A 关，所以 A 先经过非门。这次 2 号灯要 B 关，换成让 B 先经过非门。A 仍然直接接。",
    "0 号灯要 A 和 B 都关。A 关时，上方非门输出 1；B 关时，下方非门输出 1。把这两个结果分别送进与门。"
  ];
  function branch(which, walk = {}) {
    const lamp = order[which], [a, b] = switches(lamp), nodes = [];
    const negate = (source, y) => {
      const id = "G" + (nodes.length + 1);
      nodes.push({ id, gate: "NOT", pins: [source], position: { x: 0.15, y } });
      return id;
    };
    const paths = [a ? "A" : negate("A", 0.125), b ? "B" : negate("B", 0.875)];
    const and = "G" + (nodes.length + 1);
    const initialPins = paths.map((source, i) => source === ["A", "B"][i] ? source : "");
    if (lamp === 3) initialPins[1] = "";
    nodes.push({ id: and, gate: "AND", pins: initialPins, position: { x: nodes.length ? 0.85 : 0.5, y: 0.5 } });
    const lesson2 = {
      id: "decoder-lamp-" + lamp,
      type: "circuit",
      inputs: ["A", "B"],
      outputs: ["Y" + lamp],
      gates: ["AND", "NOT"],
      expected: [0, 1, 2, 3].map((i) => String(Number(i === lamp)))
    };
    const draft = { nodes, outputs: [and], input: [a, b], ...walk.branches?.[lamp] };
    return { lamp, lesson: lesson2, draft, paths, and, which };
  }
  function correct({ lesson: lesson2, draft }) {
    return Logic.truth(lesson2, draft).every((v, i) => v === lesson2.expected[i]);
  }
  function hint(part) {
    const { lamp, draft, paths, and } = part;
    if (correct(part)) {
      const lit = number(draft.input) === lamp;
      const need = switches(lamp), i = lit ? 0 : draft.input[0] !== need[0] ? 0 : 1;
      return {
        kind: "test",
        title: "这盏灯接好了",
        action: (lit ? "现在 Y" + lamp + " 亮着。" : "现在 Y" + lamp + " 灭着。") + "点一下 " + ["A", "B"][i] + "，看看灯怎样变。试完就按「下一步」。",
        switchIndex: i,
        reason: "Y" + lamp + " 只认 " + binary(lamp) + "，另外三种拨法都该灭。"
      };
    }
    const byId = new Map(draft.nodes.map((n) => [n.id, n]));
    function wire2(source, sink, pin, old) {
      const dest = sink ? sink + " 左侧的入口 " + (pin + 1) : "灯 Y" + lamp + " 左侧的圆点";
      let why = "与门合并了两个条件。把它的输出送到灯，两个条件同时成立时灯才亮。";
      if (sink && sink !== and) why = "先让非门读到 " + source + "。这样 " + source + " 关着时，非门的另一边会输出 1。";
      if (sink === and) {
        const origin = byId.get(source);
        why = origin ? "这个入口要判断“" + origin.pins[0] + " 关着”。开关关着时本来是 0，经过 " + source + " 后才会给与门送来 1。" : "这个入口要判断“" + source + " 开着”。开着就是 1，所以可以直接用开关的输出。";
      }
      return {
        kind: "wire",
        from: "s:" + source,
        to: sink ? "g:" + sink + ":" + pin : "y:0",
        title: "从 " + source + " 拖一根线到 " + dest,
        action: "按住 " + source + " 右侧的金色圆点，到" + dest + "再松手。" + (old ? "这会换下来自 " + old + " 的线。" : ""),
        reason: why
      };
    }
    for (const [i, src] of paths.entries()) {
      if (src === "A" || src === "B") continue;
      const expected = ["A", "B"][i], old = byId.get(src).pins[0];
      if (old !== expected) return wire2(expected, src, 0, old);
    }
    const pins = byId.get(and).pins;
    const fit = (signals) => signals.reduce((n, src, i) => n + Number(src === pins[i]), 0);
    const reversed = [...paths].reverse(), required = fit(reversed) > fit(paths) ? reversed : paths;
    const k = required.findIndex((s, i) => s !== pins[i]);
    return k >= 0 ? wire2(required[k], and, k, pins[k]) : wire2(and, null, 0, draft.outputs[0]);
  }
  function combined(walk) {
    const nodes = [], outputs = [], inverters = /* @__PURE__ */ new Map();
    for (let i = 0; i < order.length; i++) {
      const part = branch(i, walk), local = /* @__PURE__ */ new Map(), copies = [];
      for (const node of part.draft.nodes) {
        const input = node.pins[0], shared = node.gate === "NOT" && ["A", "B"].includes(input);
        if (shared && inverters.has(input)) {
          local.set(node.id, inverters.get(input));
          continue;
        }
        const id = "G" + (nodes.length + 1);
        const position2 = shared ? { x: 0.12, y: input === "A" ? 0.24 : 0.76 } : { x: 0.82, y: 0.03 + part.lamp * 0.31 };
        const copy = { id, gate: node.gate, pins: [], position: position2 };
        local.set(node.id, id);
        nodes.push(copy);
        copies.push([node, copy]);
        if (shared) inverters.set(input, id);
      }
      const resolve = (id) => local.get(id) ?? id;
      for (const [node, copy] of copies) copy.pins = node.pins.map(resolve);
      outputs[part.lamp] = resolve(part.draft.outputs[0]);
    }
    return { nodes, outputs, input: walk?.final ?? [0, 0] };
  }
  function switchboard(l, walk, final) {
    const input = (final ? walk.final : walk.intro) ?? [0, 0], lamp = number(input), word = input.join("");
    const values = final ? Logic.simulate(l, combined(walk), input).result : [0, 1, 2, 3].map((i) => Number(i === lamp));
    const buttons = input.map((v, i) => '<button type="button" class="trial-bit" data-switch="' + i + '" aria-label="开关 ' + ["A", "B"][i] + '" aria-pressed="' + !!v + '">' + ["A", "B"][i] + DragParts.switchThumb() + "<b>" + v + "</b></button>").join("");
    const lights2 = values.map((v, i) => '<span class="decoder-light' + (v === 1 ? " on" : "") + '"><i></i>' + i + " 号灯<small>" + (v == null ? "待接齐" : v ? "亮" : "灭") + "</small></span>").join("");
    const text = final ? "这四盏灯用的是你刚接好的四条线路。分别点 A 和 B，看亮灯能不能从一个号码移到另一个号码。" : !walk.tried ? input[0] ? "先点一下 A，把它拨回 0。然后让 B 停在 1，看看哪盏灯亮。" : "先让 A 保持在 0，只点一下 B，看亮灯从几号移到几号。" : "刚才的 01 就是“A 关、B 开”，和上一关完全一样。可以再试其他拨法，也可以按「下一步」。";
    const lit = values.flatMap((v, i) => v === 1 ? [i + " 号灯"] : []);
    return '<p class="decoder-action">' + text + '</p><div class="decoder-demo"><div class="decoder-face"><div class="decoder-bank"><h4>输入开关</h4><div class="decoder-inputs">' + buttons + '</div></div><div class="decoder-bank"><h4>输出指示灯</h4><div class="decoder-lights">' + lights2 + '</div></div></div></div><p class="decoder-reading" role="status">A ' + (input[0] ? "开" : "关") + "、B " + (input[1] ? "开" : "关") + "，从左到右记作 <b>" + word + "</b>。现在" + (lit.length ? "亮的是 <b>" + lit.join("、") + "</b>" : "没有灯亮") + "。</p>";
  }
  function render(l, d) {
    const walk = d.walk ?? {}, p = page(d), free = !guided(l, d);
    const modeButton = '<button type="button" class="decoder-mode" data-decoder-mode>' + (free ? "回到分步练习" : "自由接线") + "</button>";
    if (free) return '<div class="decoder-head"><strong>自由接线</strong>' + modeButton + "</div>" + Wiring.circuit(l, d);
    const head = '<div class="decoder-head"><div><small>第 ' + (p + 1) + " / " + titles.length + ' 步</small><progress class="decoder-progress" aria-hidden="true" max="' + titles.length + '" value="' + (p + 1) + '"></progress><h3>' + titles[p] + '</h3></div><div class="decoder-nav">' + (p ? '<button type="button" class="decoder-mode" data-decoder-back>上一步</button>' : "") + modeButton + "</div></div>";
    if (p === 0 || p === 5) return head + switchboard(l, walk, p === 5);
    const part = branch(p - 1, walk);
    return head + '<p class="decoder-action">' + reasons[p - 1] + "</p>" + Wiring.circuit(part.lesson, part.draft, { guideStep: hint(part) });
  }
  function mount2(l, d, showHint) {
    const bench = document.getElementById("bench"), walk = d.walk ?? {}, p = page(d), free = !guided(l, d);
    document.querySelector(".brief b").textContent = free ? "过关目标" : "这一步";
    document.querySelector(".brief p").textContent = free ? "四种拨法各点亮一盏对应的灯。" : goals[p];
    const teach = document.querySelector(".teach");
    teach.hidden = !free;
    if (free) teach.textContent = "这里可以自由摆放元件。需要一次只看一盏灯时，选「回到分步练习」。";
    const save = (patch2) => session.setLabDraft({ walk: { ...walk, ...patch2 } });
    bench.querySelector("[data-decoder-mode]").onclick = () => {
      const patch2 = { decoderMode: free ? "guided" : "free" };
      if (!free && p === 5 && !d.nodes?.length && !d.outputs?.some(Boolean)) Object.assign(patch2, combined(walk));
      session.setLabDraft(patch2);
    };
    const back = bench.querySelector("[data-decoder-back]");
    if (back) back.onclick = () => save({ page: p - 1 });
    if (free) {
      Wiring.mount(l, d);
      return;
    }
    if (p > 0 && p < 5) {
      const part = branch(p - 1, walk);
      Wiring.mount(part.lesson, part.draft, { guideStep: hint(part), save: (patch2) => {
        save({ branches: { ...walk.branches, [part.lamp]: { ...part.draft, ...patch2 } } });
      } });
      Wiring.showPairHint(showHint);
      return;
    }
    Wiring.unmount();
    const name = p === 0 ? "intro" : "final";
    DragParts.bindSwitches(bench, (i, value) => {
      const input = [...walk[name] ?? [0, 0]];
      input[i] = value;
      save({ [name]: input, ...p === 0 && number(input) === 1 ? { tried: true } : {} });
      document.querySelector('#bench [data-switch="' + i + '"]')?.focus({ preventScroll: true });
    });
  }
  function check(l, d) {
    const p = page(d), walk = d.walk ?? {};
    if (p === 0) return { ok: !!walk.tried, message: "把 A 关到 0、B 拨到 1，看看哪盏灯亮。" };
    if (p === 5) {
      const values = Logic.truth(l, combined(walk));
      const i = values.findIndex((v, i2) => v !== l.expected[i2]);
      return { ok: i < 0, message: i < 0 ? "00、01、10、11 都已试过。每种拨法都只点亮了对应号码的灯。" : "请回看 " + i + " 号灯的接线。" };
    }
    const part = branch(p - 1, walk);
    return { ok: correct(part), message: hint(part).action };
  }
  var Decoder = { matches: matches2, guided, hasBoardHint, page, render, mount: mount2, check };

  // lessons/lesson-hints.js
  var tryThis = {
    "read-lamps": "把左灯拨到 1、右灯拨到 0，然后看「从左到右」。先抄左边，再抄右边。",
    "binary-sum-split": "把 A 和 B 都拨到 1。先看「低位 Sum」那盏灯，再看「进位 Cout」那盏灯，按这个顺序选答案。",
    "wait-for-clock": "点「恢复初始状态」，只把 D 拨到 1。先别给时钟脉冲，读「当前 Q」。答题后可以给它一拍，看 Q 何时才变。",
    "four-bit-register": "从初始状态开始，EN 开着，依次用 0011、1001 各走一拍。再关 EN、把 D 改成 0110，走第三拍，看 Q 里留下哪几盏灯。",
    "find-instruction-at-pc": "把「PC 指向地址」调到 1，读出「读到的指令」。再切到 2，就能看清找的是哪一行。",
    "program-counter": "题设的 R0 固定是 5，把 R2 选成 2。先看「比较」这一行，再读出「下一条 PC」。",
    "execute-one-li": "从进度 0 点一次「执行下一条」。看 R2 从原来的 4 变成多少。",
    "first-program": "从进度 0 起逐次点「执行下一条」。头两次看两个寄存器各存进了什么，第三次再读 R2。",
    "rv-byte-size": "在「取几组」选 2，对照「总位数」和「分成字节」。数一数两个四位组能拼出几个完整字节。",
    "rv-hex-prefix": "高位选 1、低位选 A。照着「十进制」一行，先算 1 × 16，再加 A 代表的数。",
    "rv-find-high-digits": "把立即数选成 23，核对显示的机器码是 0x01700313。跳过 0x，从左边数三个数字，与「高 12 位」比较。",
    "rv-read-addi": "先读地址 0 的数 0x01400513。实验中看看哪个十进制立即数会让「高 12 位」出现 014。",
    "rv-read-one-line": "「原来的 x5」选 6，「立即数」选 3。分别读「执行后 x5」和「执行后 x10」，找出新结果写到了哪里。",
    "negative-card": "只开 −8 那张卡，核对「四位记法」为 1000。看「数值」前的负号。",
    "twos-complement": "把四个开关从左到右拨成 1101，对照「亮卡相加」，从 −8 开始把亮着的正数加进去。",
    "rv-mask-by-hand": "把掩码拨成 00001111。比较「原数」和「按位与」右边四位，再比较左边四位。",
    "rv-address-or-value": "把「a0 里的地址」选为 100。先看「读取位置」，再读「读到 a1」，题目问的是第二个数。",
    "rv-next-word-address": "起始地址选 260。「这一个整数占用」的最后一个格子是多少？再往后数一格。",
    "rv-byte-layout": "先把读取地址选成 300，记下最右边那个字节。再选 301，看「读到的字节」变成哪两个字符。",
    "rv-follow-label": "把 a0 选成 0，看「将要执行」；再选 1，比较两条路线。题目问 a0 为 0 的那条。",
    "rv-count-one-pass": "从进度 0 点一次「执行一趟循环」，停在进度 1。按「剩余、累计」的顺序读这两个数。",
    "rv-array-one-pass": "点「执行一趟循环」。先读「下一项地址、剩余、累计」，最后看回到开头时能否继续。",
    "rv-next-after-call": "调用地址选 20，在进度 0 点「执行 jal」。比较 PC 和 ra，返回时要用的是 ra。",
    "rv-which-return-survives": "把调用地址设为 48。进度 0 时看旧 ra，再点「执行 jal」，看看新 ra 覆盖成多少。",
    "rv-save-slot": "初始 sp 选 400。从进度 0 点一次「执行下一条」看 sp，再点一次看「保存旧 ra 的位置」。",
    "rv-debug-last-term": "先选「直接退出」读累计值，再选「先加当前项」。哪一次把 1、2、3 都算进去了？",
    "step-one-instruction": "从进度 0 逐次点「走一拍」。留意「本拍发生了什么」，分别找出算出地址和真正读到 42 的两拍。",
    "step-two-overlap": "把进度移到 3，每一行是一条指令。沿第 3 列向下读两个格子，看这一拍两条指令各自做什么。",
    "step-read-cell": "把进度移到 4。在小表中找到第二条指令那一行，再向右读第 4 列的格子。",
    "step-find-writer": "让后一条读取 x5，观察「两条指令的关系」。在 add 的第一个位置和 sub 的最后一个位置找同一个名字。",
    "step-forward-result": "选择「x5（前一条的结果）」并打开转发。走到第 3 拍，再走一拍，看看 sub 是否进入 EX。",
    "step-cpi": "把「经过的拍数」选成 6，「完成指令数」选成 4，读下面的除法。平均每条指令的拍数可以有小数。",
    "step-cache-hit": "先选第二次读 15，从进度 0 连续点两次「读取下一地址」。比较第一次装入的地址范围与第二次的结果，再换 16 对照。",
    "step-clock-time": "把甲设为 4 拍、每拍 3 纳秒，与乙的 5 × 2 比较。比较下面两行的纳秒数。",
    "cores-ibex-fill": "指令数选 8，逐拍看两行完成数。分别记下“两级已完成”和“五级已完成”第一次到 8 / 8 的拍数，再相减。",
    "cores-ibex-target-alu": "把实际跳转次数选成 4，对照「共用加法器」和「独立目标加法器」两行拍数，算它们相差几拍。",
    "step-ready-pair": "每拍选 2 条，让 I2 等待 I1。走到第 1 拍读「本拍发射」。再把 I2 改成独立，看同一拍会多谁。",
    "cores-issue-width": "每拍先选 1 条，记下「仍在排队」第一次显示“全部发出”的拍数。恢复初始状态，再在每拍 2 条时做同样的比较。",
    "step-ready-bypass": "每拍选 1 条，走到第 2 拍。对照「本拍发射」和「仍在排队」，找出没等 I1 的那一条。",
    "cores-ready-first": "每拍选 1 条，走到第 3 拍，查看「本拍发射」。题目只要指令编号，例如看到 I2 就填写 2。",
    "step-commit-in-order": "每拍最多提交选 1 条。走到第 4 拍，看哪些还在「已完成，等提交」，再逐拍看「本拍提交」何时轮到 I2。",
    "cores-retire-order": "每拍最多提交选 2 条。从第 4 拍开始，逐拍记下「本拍提交」里的两个名字，找出 I4 首次出现的拍数。"
  };
  function next3(l, d) {
    if (l.id === "decoder" && Decoder.guided(l, d)) {
      const p = Decoder.page(d), walk = d.walk ?? {};
      if (p === 0) return walk.tried ? "你已经用 01 找到了 1 号灯。可以继续试拨其他开关，或点「下一步 →」开始接线。" : "先把 A 保持在 0（左侧），再点击 B 拨到 1（右侧），看右侧哪盏灯亮起。";
      if (p === 5) {
        const checked = Decoder.check(l, d);
        return checked.ok ? "四种拨法都已逐一验证，可以点「检查并通关 →」。" : "逐一试拨 A 和 B 确认四盏灯。" + checked.message + " 需要修改可点「上一步」。";
      }
    }
    if (l.type === "bits") {
      const values = d.bits ?? l.startBits ?? l.weights.map(() => 0);
      const i = l.weights.findIndex((w, i2) => values[i2] !== Number(!!(l.target & w)));
      if (i < 0) return "开关已经摆对了。观察现在的灯，再按「检查并通关」。";
      const name = values.length === 1 ? "灯下方" : values.length === 2 ? i === 0 ? "左灯下方" : "右灯下方" : l.weights[i] + " 点卡下方";
      return "找到" + name + "的开关。它现在是 " + values[i] + "，点一下让它变为 " + (1 - values[i]) + "，再看灯和读数。";
    }
    if (l.type === "wave") {
      const i = l.expected.findIndex((q, i2) => q !== d.wave?.[i2]);
      if (i < 0) return "每一拍都已填对，可以按「检查并通关」。";
      const row = l.rows[i], last = i ? l.expected[i - 1] : l.initial, idx = l.columns.indexOf("EN");
      const reason = l.columns.includes("T") ? row[0] ? "T 为 1，把上次的 Q 反过来。" : "T 为 0，保留上次的 Q。" : idx >= 0 && row[idx] === 0 ? "EN 为 0，保留上次的 Q。" : "这一拍允许写入，把 D 的 " + row[0] + " 存进 Q。";
      return "看表中第 " + (i + 1) + " 拍。拍前 Q 是 " + last + "。" + reason + "在这一行的「我的 Q」填入拍后的数。";
    }
    if (l.type === "choice" && d.choice === l.correct) return l.explanations[l.correct] + " 可以按「检查并通关」。";
    if (l.type === "number" && String(d.number ?? "").trim() !== "" && Number(d.number) === l.answer) return "这个数与题面相符。可以按「检查并通关」。";
    if (tryThis[l.id]) return tryThis[l.id];
    if (l.type === "asm") return l.hints[0];
    if (["pipeline-lab", "cache-lab", "clock-lab"].includes(l.type)) {
      if (d.answer != null) {
        const checked = pipelineUI.check(l, d);
        if (checked.ok) return "当前答案与实验相符，可以按「检查并通关」。";
        if (l.metric === "reorder" && d.answer === l.labels[1] && d.extra == null) return "顺序已经选好。还要在下一组按钮选出这个顺序用的总拍数。";
      }
      if (l.type === "clock-lab") return !d.measure0 ? "点击下方「测量关闭转发」，读该行最右侧的总时间。" : !d.measure1 ? "再点「测量开启转发」，比较两行最右侧的纳秒数。" : "两次测量都完成了。选择「总时间」较小的设计。";
      if (l.type === "cache-lab") {
        const count = d.access ?? 0;
        if (count < l.addresses.length) return "点「下一次访问」，观察第 " + (count + 1) + " 次记录里的「结果」和「累计」。" + (l.metric === "bestSet" ? "记下当前组数下是否发生替换。" : "");
        return l.metric === "bestSet" ? "记下当前命中次数，换另一种组数，以同一串地址再试一次。选择命中较多的组数。" : "最后一次访问已经完成。读表格右下角的累计拍数。";
      }
      const target = { ex: 3, flushed: 3, stalls: 4 }[l.metric], cycle = d.cycle ?? 1;
      if (target && cycle < target) return "现在是第 " + cycle + " 拍。点「下一拍」走到第 " + target + " 拍，沿该列向下读。";
      return { ex: "看第 3 列，沿写着 EX 的格子往左，认出指令名。", flushed: "看第 3 列，有两个格子带 ×，各读出 × 前面的阶段名。", stalls: "显示完整时间表，沿等数据的那条指令数有几个「ID停」格子。", saved: "在完整的两张表里分别找最后一个 WB，两次的拍数相减。", reorder: "比较两张完整时间表上方的 CPI，再在第二组按钮填写较快顺序最后一个 WB 的拍数。" }[l.metric];
    }
    return l.hints[0];
  }
  var LessonHints = { next: next3 };

  // ui/bench.js
  var html = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var get = () => session.labContext();
  var patch = (d) => session.setLabDraft(d);
  var result = (ok, message) => ({ ok, message });
  var selected = (v, t) => v === t ? " selected" : "";
  var btn = (label, action, cls = "btn", arg = "") => '<button class="' + cls + '" data-click="' + action + '" data-arg="' + arg + '">' + label + "</button>";
  var sources = ["第二个操作数", "算术逻辑单元", "寄存器写回", "数据内存写入"];
  var choices = [[["rs2", "第二个寄存器 rs2"], ["imm", "指令中的立即数"]], [["add", "相加"], ["sub", "相减"]], [["none", "不写入"], ["alu", "运算结果"], ["mem", "内存读数"]], [["off", "关闭"], ["on", "开启"]]];
  function ctl(d) {
    return d.control || ["", "", "", ""];
  }
  var currentMachine = null;
  var lastEdit = null;
  var activeCase = 0;
  var lastError = "";
  function forget() {
    currentMachine = null;
    lastEdit = null;
    activeCase = 0;
    lastError = "";
  }
  function lampBits(l, d) {
    return d.bits ?? l.startBits ?? l.weights.map(() => 0);
  }
  function dots(weight) {
    return '<span class="dotcard" aria-hidden="true">' + Array.from({ length: weight }, () => "<i></i>").join("") + "</span>";
  }
  function lampName(count, i) {
    if (count === 1) return "灯";
    if (count === 2) return i === 0 ? "左灯" : "右灯";
    return "第 " + (i + 1) + " 盏灯";
  }
  function cards(weights, bits3, interactive) {
    const counted = weights.length > 1;
    return '<div class="bitstrips">' + bits3.map((v, i) => {
      const name = lampName(bits3.length, i);
      const control = interactive ? '<button type="button" class="toggle" id="switch-' + i + '" data-switch="' + i + '" aria-label="' + name + '的开关" aria-pressed="' + Boolean(v) + '" title="点击切换，也可向右拖开、向左拖关">' + DragParts.switchThumb() + "<b>" + v + "</b></button>" : "";
      return '<div class="bitunit ' + (v ? "hot" : "") + '"><span class="bitlabel">' + name + '</span><span class="lamp"></span><span class="lampstate">' + (v ? "亮" : "灭") + "</span>" + (counted ? dots(weights[i]) + '<span class="cardvalue">' + weights[i] + " 点卡</span>" : "") + control + "</div>";
    }).join("") + "</div>";
  }
  function bitPanel(l, d) {
    const bits3 = lampBits(l, d), values = bits3.map((b, i) => b * l.weights[i]), n = values.reduce((a, b) => a + b, 0);
    const counted = bits3.length > 1;
    const target = l.targetCode ? "要摆出的记法　" + l.targetCode : counted ? "要凑的点数　" + l.target : "要让灯" + (l.target ? "亮" : "灭");
    const readout = counted ? '<div class="dotread"><span>亮卡上的点</span><strong>' + values.join(" + ") + " = " + n + "</strong></div>" : '<div class="dotread"><span>现在的灯</span><strong>' + (n ? "亮 · 1" : "灭 · 0") + "</strong></div>";
    const code = l.showCode ? '<div class="dotread"><span>从左到右记作</span><strong>' + bits3.join("") + "</strong></div>" : "";
    return '<div class="bitboard dotboard"><div class="bench-top"><span>← 拖动关闭　拖动打开 →</span><b>' + target + "</b></div>" + cards(l.weights, bits3, true) + '<div class="dotreadouts" aria-live="polite">' + readout + code + "</div></div>";
  }
  function bit(i, value) {
    const { l, d } = get(), bits3 = [...lampBits(l, d)];
    bits3[i] = value;
    patch({ bits: bits3 });
    document.getElementById("switch-" + i)?.focus({ preventScroll: true });
  }
  function choicePanel(l, d) {
    const options4 = l.options.map((label, i) => '<button class="pick" type="button" aria-pressed="' + (d.choice === i) + '" data-click="bench-choose" data-arg="' + i + '"><i></i>' + html(label) + "</button>").join("");
    const reason = d.choice == null ? "" : '<p class="choice-reason" role="status">' + html(l.explanations[d.choice]) + "</p>";
    return '<p class="pickprompt">' + html(l.prompt) + '</p><div class="picklist">' + options4 + "</div>" + reason;
  }
  function choose(choice) {
    patch({ choice });
    document.querySelector('#bench .pick[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  function wavePanel(l, d) {
    const answers = d.wave || [];
    const i = l.expected.findIndex((q, i2) => q !== answers[i2]);
    const tryRow2 = i < 0 ? "" : btn("去实验台试第 " + (i + 1) + " 拍", "bench-tryRow", "btn", i);
    return "<p>初始输出 Q = <b>" + l.initial + "</b>。在每一行选出这个上升沿之后的 Q。</p>" + tryRow2 + '<table class="data"><thead><tr><th>时钟上升沿</th>' + l.columns.map((c) => "<th>" + html(c) + "</th>").join("") + "<th>我的 Q</th></tr></thead><tbody>" + l.rows.map((row, i2) => "<tr><td>第 " + (i2 + 1) + " 拍 ↑</td>" + row.map((v) => "<td>" + v + "</td>").join("") + '<td><select aria-label="第 ' + (i2 + 1) + ' 拍的 Q" data-change="bench-wave" data-arg="' + i2 + '"><option value="">选 Q</option>' + [0, 1].map((v) => "<option" + selected(answers[i2], v) + ">" + v + "</option>").join("") + "</select></td></tr>").join("") + "</tbody></table>";
  }
  function tryRow(i) {
    const { l } = get(), row = l.rows[i];
    patch({ trial: { row: i + 1, q: i ? l.expected[i - 1] : l.initial, input: row[0], en: row[1] ?? 1, count: 0 } });
    document.querySelector("#bench .trial").scrollIntoView({ block: "center" });
  }
  function wave(i, v) {
    const a = [...get().d.wave || []];
    a[i] = v === "" ? null : +v;
    patch({ wave: a });
    document.querySelectorAll("#bench select")[i]?.focus({ preventScroll: true });
  }
  var pathSamples = {
    addi: { src: "addi x5, x1, 3", init: { regs: { x1: 7 } }, see: (m) => "x5 = " + m.regs[5], want: "x5 = 10" },
    lw: { src: "lw x5, 4(x1)", init: { regs: { x1: 256 }, mem: { 260: 19 } }, see: (m) => "x5 = " + m.regs[5], want: "x5 = 19" },
    sw: { src: "sw x5, 4(x1)", init: { regs: { x1: 256, x5: 19 } }, see: (m) => "地址 260 的字 = " + m.mem.getInt32(260, true), want: "地址 260 的字 = 19" },
    beq: { src: "beq x1, x2, target\naddi x5, x0, 1\ntarget: addi x5, x0, 2", init: { regs: { x1: 7, x2: 7 } }, see: (m) => "PC = " + m.pc, want: "PC = 8" }
  };
  var pathInputs = {
    addi: { name: "x1", values: [0, 7, 12], base: 7, init: (v) => ({ regs: { x1: v } }) },
    lw: { name: "内存[260]", values: [0, 19, 35], base: 19, init: (v) => ({ regs: { x1: 256 }, mem: { 260: v } }) },
    beq: { name: "x2", values: [0, 7, 9], base: 7, init: (v) => ({ regs: { x1: 7, x2: v } }) }
  };
  function pathResult(l, d, initial = pathSamples[l.instruction].init) {
    const p = pathSamples[l.instruction], values = ctl(d);
    if (values.some((v) => !v)) return "四根控制线接齐后，这里会显示本拍结果。";
    try {
      const m = RV.machine(RV.assemble(p.src), initial, get().hardware);
      RV.step(m, { [l.instruction]: values });
      return p.see(m);
    } catch (e) {
      return e.message;
    }
  }
  function controlHint(l, d) {
    const goal = RV.controls[l.instruction], i = goal.findIndex((v, k) => ctl(d)[k] !== v);
    if (i < 0) return { kind: "inspect", title: "四根控制线已接对", action: "试改下方一个输入值，对照「按你的接线运行」和「这组输入的目标」。", reason: "两行显示的都是当前输入对应的结果。按「检查并通关」可以完成本关。" };
    const label = choices[i].find(([key2]) => key2 === goal[i])[1];
    const reasons2 = {
      addi: ["这条指令把寄存器里的数和指令末尾的 3 相加。", "要执行的是加法。", "相加的结果要放进目标寄存器。", "这条指令只改寄存器。"],
      lw: ["地址由寄存器里的起点加上指令中的偏移量得到。", "把起点和偏移量相加，得到读数的地址。", "写回目标寄存器的是从这个地址读出的数。", "这次只从内存读数。"],
      sw: ["写内存时偏移量写在指令里，先和基址相加。", "把起点和偏移量相加，得到写入地址。", "存储指令不把结果写回寄存器。", "这次要把寄存器里的数写入内存。"],
      beq: ["这条指令要比较两个寄存器里的数。", "两数相减结果是 0，说明它们相等。", "比较会改变下一条指令的位置，寄存器里的数保持原值。", "比较寄存器不需要写内存。"]
    };
    return {
      kind: "wire",
      from: "cs:" + i + ":" + goal[i],
      to: "ct:" + i,
      title: "接第 " + (i + 1) + " 行的「" + sources[i] + "」",
      action: "把左边「" + label + "」右侧的圆点拖到同一行「" + sources[i] + "」左侧的圆点。" + (ctl(d)[i] ? "松手就会换掉原来的线。" : ""),
      reason: reasons2[l.instruction][i]
    };
  }
  function datapath(l, d) {
    const p = pathSamples[l.instruction], input = pathInputs[l.instruction], value = d.operand ?? input?.base;
    const initial = input ? input.init(value) : p.init;
    const registers = Object.entries(initial.regs).map(([k, v]) => k + " = " + v);
    const memory = Object.entries(initial.mem ?? {}).map(([k, v]) => "内存[" + k + "] = " + v);
    const buttons = input ? '<div class="trial-controls"><div class="trial-options"><span>试改 ' + input.name + "</span>" + input.values.map((v) => '<button type="button" class="btn" data-operand="' + v + '" aria-pressed="' + (v === value) + '" data-click="bench-operand" data-arg="' + v + '">' + v + (v === input.base ? "（题设）" : "") + "</button>").join("") + "</div></div>" : "";
    const expected = pathResult(l, { control: RV.controls[l.instruction] }, initial);
    return '<div class="pathdiagram">' + ["取指 PC", "译码", "ALU 运算", "访存", "写回"].map((x) => "<span>" + x + "</span>").join("<i>→</i>") + "</div><pre>" + html(p.src.split("\n")[0]) + "\n" + registers.concat(memory).join("，") + "</pre>" + Wiring.controlBoard(sources, choices, ctl(d), controlHint(l, d)) + buttons + '<p class="readout" aria-live="polite">按你的接线运行　<b>' + html(pathResult(l, d, initial)) + "</b><br>这组输入的目标　" + html(expected) + "</p>";
  }
  function operand(value) {
    session.setLabDraft({ operand: value }, { keepResult: true });
    document.querySelector('#bench [data-operand="' + value + '"]')?.focus({ preventScroll: true });
  }
  function asmText(l, d) {
    return d.code ?? l.starter;
  }
  function boot(l, d, which) {
    const source = asmText(l, d), p = RV.assemble(source);
    if (!p.length) throw Error("先写一条汇编指令，再运行。");
    const m = RV.machine(p, l.cases[which] || {}, get().hardware);
    return m;
  }
  function asmPanel(l, d) {
    const m = currentMachine, source = asmText(l, d), c = l.cases[activeCase] || {}, trace = m?.trace || [], last = trace.at(-1);
    const fmt = (obj) => Object.entries(obj || {}).map(([k, v]) => html(k) + " = " + v).join("，");
    const memoryAddrs = [.../* @__PURE__ */ new Set([...Object.keys(c.mem || {}), ...Object.keys(c.expectMem || {})])];
    if (l.id === "rv-save-return-address") memoryAddrs.push(c.regs.x2 - 16 + 12);
    const memory = memoryAddrs.map((k) => {
      const word = m ? m.mem.getInt32(+k, true) : c.mem?.[k] ?? 0;
      if (l.id === "rv-little-endian") {
        const bytes = Array.from({ length: 4 }, (_, i) => "[" + (Number(k) + i) + "] " + (word >>> 8 * i & 255).toString(16).padStart(2, "0").toUpperCase());
        return "按地址从小到大　" + bytes.join("　") + "<br>合起来读作　" + RV.hex(word);
      }
      return (l.id === "rv-save-return-address" ? "保存旧 ra 的位置　" : "") + "内存[" + k + "] = " + word;
    }).join("　");
    const touched = /* @__PURE__ */ new Set([0, ...Object.keys(c.regs || {}).map(RV.reg), ...Object.keys(c.expectRegs || {}).map(RV.reg), ...trace.map((t) => t.rd).filter((v) => v !== null)]);
    let list2 = "";
    if (m) list2 = '<div class="inslist">' + m.program.map((e) => '<div class="' + (e.pc === m.pc ? "here" : "") + '"><span>' + RV.hex(e.pc) + "</span> <span>" + RV.hex(e.word) + "</span> <b>" + html(e.text) + "</b></div>").join("") + "</div>";
    return '<label class="editorlabel" for="code">汇编编辑器 <span>RV32I · Ctrl+Enter 运行 · Shift+Enter 单步</span></label><textarea id="code" spellcheck="false" autocapitalize="off" data-keydown="bench-editorKey" data-input="bench-edit">' + html(source) + '</textarea><div class="tools"><select aria-label="实验输入" data-change="bench-changeCase">' + l.cases.map((v, i) => '<option value="' + i + '"' + selected(i, activeCase) + ">" + html(v.label || "输入 " + (i + 1)) + "</option>").join("") + "</select>" + btn("单步执行", "bench-step") + btn("运行到结束", "bench-run", "btn primary") + btn("回到程序开头", "bench-restart") + (source !== l.starter ? btn("恢复起步代码", "bench-resetCode") : "") + '</div><p class="small">初始寄存器　' + (fmt(c.regs) || "全部为 0") + (c.mem ? "　初始内存　" + fmt(c.mem) : "") + "。数据内存共 64 KiB，小端存放，程序从地址 0 开始。</p>" + (lastError ? '<p class="feedback error" role="alert">' + html(lastError) + "</p>" : "") + '<div class="regboard"><div class="bench-top"><span>处理器状态</span><span>' + (m ? m.done ? "已停机" : "下一条 PC " + RV.hex(m.pc) : "等待执行") + '</span></div><div class="regs">' + [...touched].sort((a, b) => a - b).map((i) => "<span>x" + i + " <small>" + RV.aliases[i] + "</small><b>" + (m ? m.regs[i] : c.regs?.["x" + i] ?? c.regs?.[RV.aliases[i]] ?? 0) + "</b></span>").join("") + "</div>" + (memory ? '<div class="memory">' + memory + "</div>" : "") + '<div class="board-foot">' + (last ? "最近执行　" + html(last.text) + "　·　" + html(last.note) : "每次单步执行一条指令，观察 PC 和寄存器如何变化。") + "</div></div>" + list2 + (m ? "<details><summary>查看全部 32 个寄存器</summary><pre>" + Array.from(m.regs, (v, i) => "x" + i + " (" + RV.aliases[i] + ") = " + v + "　" + RV.hex(v)).join("\n") + "</pre></details>" : "");
  }
  function edit(value) {
    currentMachine = null;
    lastEdit = null;
    lastError = "";
    session.saveDraftOnly({ code: value });
    const { l, d } = get(), editor = document.getElementById("code");
    const panel5 = document.createElement("div");
    panel5.innerHTML = asmPanel(l, d);
    const parent = editor.parentElement;
    while (editor.nextSibling) editor.nextSibling.remove();
    const fresh = panel5.querySelector("textarea");
    while (fresh.nextSibling) parent.append(fresh.nextSibling);
  }
  function changeCase(v) {
    activeCase = +v;
    currentMachine = null;
    lastError = "";
    session.refreshBench();
  }
  function restart() {
    currentMachine = null;
    lastError = "";
    session.refreshBench();
  }
  function resetCode() {
    currentMachine = null;
    lastEdit = null;
    lastError = "";
    session.setLabDraft({ code: get().l.starter });
  }
  function editorKey(e) {
    const el = e.target;
    if (e.key === "Tab") {
      e.preventDefault();
      const s = el.selectionStart, end = el.selectionEnd;
      el.setRangeText("  ", s, end, "end");
      edit(el.value);
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      execute(true);
    } else if (e.shiftKey && e.key === "Enter") {
      e.preventDefault();
      execute(false);
    }
  }
  function execute(all) {
    const { l, d, overrides } = get(), code = asmText(l, d);
    try {
      if (!currentMachine || lastEdit !== code || currentMachine.done) {
        currentMachine = boot(l, d, activeCase);
        lastEdit = code;
      }
      lastError = "";
      if (all) RV.run(currentMachine, overrides);
      else RV.step(currentMachine, overrides);
      if (currentMachine.done) session.rememberTrace(currentMachine.trace);
    } catch (e) {
      lastError = e.message;
    }
    session.refreshBench();
  }
  function check2(l, d) {
    if (Decoder.guided(l, d)) return Decoder.check(l, d);
    if (l.type === "bits") {
      const bits3 = lampBits(l, d), v = l.weights.reduce((n, w, i) => n + w * bits3[i], 0);
      if (v === l.target) return result(true, bits3.length === 1 ? "灯" + (v ? "亮了，记作 1。" : "灭了，记作 0。") : "现在亮卡上合计 " + v + " 个点。" + (l.showCode ? "从左到右记作 " + bits3.join("") + "。" : ""));
      return result(false, (bits3.length > 1 ? "现在亮卡合计 " + v + " 点，目标是 " + l.target + " 点。" : "") + LessonHints.next(l, d));
    }
    if (l.type === "choice") return d.choice == null ? result(false, "先选一个答案，再检查。") : result(d.choice === l.correct, l.explanations[d.choice]);
    if (l.type === "number") {
      const filled = String(d.number ?? "").trim(), ok = filled !== "" && Number(filled) === l.answer;
      return result(ok, ok ? "结果正确。" : (filled ? "当前填写的是 " + filled + "。" : "先用实验台试一次，再填数。") + LessonHints.next(l, d));
    }
    if (l.type === "wave") {
      const i = l.expected.findIndex((v, i2) => d.wave?.[i2] !== v);
      return result(i < 0, i < 0 ? "每一拍的输出都正确。" : LessonHints.next(l, d) + " 也可以点「去实验台试第 " + (i + 1) + " 拍」。");
    }
    if (l.type === "circuit") {
      const vals = Logic.truth(l, d), i = vals.findIndex((s, i2) => s !== String(l.expected[i2]));
      if (i !== -1 && (PairGuide.matches(l) || CircuitCourse.matches(l))) {
        const guide2 = PairGuide.matches(l) ? PairGuide.next(l, d) : CircuitCourse.next(l, d);
        return result(false, guide2.action + " 实验台可以标出操作位置。");
      }
      return result(i === -1, i === -1 ? "全部 " + vals.length + " 组输入均产生正确输出。" : "当 " + l.inputs.map((v, j) => v + "=" + Logic.combinations(l)[i][j]).join("、") + "，输出应为 " + l.expected[i] + "，你的电路输出 " + vals[i] + "。中点 · 表示还没有接通信号。");
    }
    if (l.type === "datapath") {
      const k = RV.controls[l.instruction].findIndex((v, i) => v !== ctl(d)[i]);
      return result(k < 0, k < 0 ? "这组控制信号已接入后续程序。实测 " + pathResult(l, d) + "。" : controlHint(l, d).action);
    }
    if (l.type === "asm") {
      let selectedRun;
      try {
        for (const [i, c] of l.cases.entries()) {
          const m = boot(l, d, i);
          RV.run(m, get().overrides);
          if (i === activeCase) selectedRun = m;
          for (const [name, v] of Object.entries(c.expectRegs || {})) if (m.regs[RV.reg(name)] !== (v | 0)) return result(false, (c.label || "输入 " + (i + 1)) + "：" + name + " 应为 " + v + "，实际为 " + m.regs[RV.reg(name)] + "。选择该组输入并单步检查。");
          for (const [addr, v] of Object.entries(c.expectMem || {})) if (m.mem.getInt32(+addr, true) !== (v | 0)) return result(false, (c.label || "输入 " + (i + 1)) + "：地址 " + addr + " 应存放 " + v + "，实际为 " + m.mem.getInt32(+addr, true) + "。");
        }
        session.rememberTrace(selectedRun.trace);
        return result(true, "程序在 " + l.cases.length + " 组输入下均得到目标结果。执行过的指令可在流水线实验中查看。");
      } catch (e) {
        return result(false, e.message);
      }
    }
    return pipelineUI.check(l, d);
  }
  function render2(l, d) {
    switch (l.type) {
      case "bits":
        return bitPanel(l, d);
      case "choice":
        return choicePanel(l, d);
      case "number":
        return '<pre class="problem">' + html(l.example) + '</pre><label class="answer">' + html(l.question) + '<input type="number" step="1" value="' + html(d.number ?? "") + '" data-input="number" placeholder="输入整数"></label>';
      case "wave":
        return wavePanel(l, d);
      case "circuit":
        return Decoder.matches(l) ? Decoder.render(l, d) : Wiring.circuit(l, d);
      case "datapath":
        return datapath(l, d);
      case "asm":
        return asmPanel(l, d);
      default:
        return pipelineUI.render(l, d);
    }
  }
  var Bench = { render: render2, check: check2, forget, html, bit, choose, wave, tryRow, operand, controlHint, edit, changeCase, restart, resetCode, editorKey, execute };

  // ui/sandbox.js
  var h2 = (v) => Bench.html(v);
  var allGates = ["NOT", "AND", "OR", "XOR", "NAND", "NOR", "XNOR"];
  var inNames = ["A", "B", "C", "D"];
  var outNames = (n) => n === 1 ? ["Y"] : Array.from({ length: n }, (_, i) => "Y" + i);
  var circuitPresets = {
    blank: { name: "空白画布", inputs: ["A", "B"], outputs: ["Y"], nodes: [], out: [""] },
    "half-adder": {
      name: "半加器",
      inputs: ["A", "B"],
      outputs: ["Sum", "Cout"],
      nodes: [
        { id: "G1", gate: "XOR", pins: ["A", "B"], position: { x: 0.5, y: 0.27 } },
        { id: "G2", gate: "AND", pins: ["A", "B"], position: { x: 0.5, y: 0.73 } }
      ],
      out: ["G1", "G2"],
      expected: ["00", "10", "10", "01"]
    },
    "full-adder": {
      name: "全加器",
      inputs: ["A", "B", "Cin"],
      outputs: ["Sum", "Cout"],
      nodes: [
        { id: "G1", gate: "XOR", pins: ["A", "B"], position: { x: 0.22, y: 0.12 } },
        { id: "G2", gate: "AND", pins: ["A", "B"], position: { x: 0.54, y: 0.86 } },
        { id: "G3", gate: "XOR", pins: ["G1", "Cin"], position: { x: 0.54, y: 0.18 } },
        { id: "G4", gate: "AND", pins: ["G1", "Cin"], position: { x: 0.54, y: 0.52 } },
        { id: "G5", gate: "OR", pins: ["G2", "G4"], position: { x: 0.86, y: 0.7 } }
      ],
      out: ["G3", "G5"],
      expected: ["00", "10", "10", "01", "10", "01", "01", "11"]
    },
    mux: {
      name: "二选一 MUX",
      inputs: ["A", "B", "S"],
      outputs: ["Y"],
      nodes: [
        { id: "G1", gate: "NOT", pins: ["S"], position: { x: 0.2, y: 0.35 } },
        { id: "G2", gate: "AND", pins: ["A", "G1"], position: { x: 0.54, y: 0.18 } },
        { id: "G3", gate: "AND", pins: ["B", "S"], position: { x: 0.54, y: 0.78 } },
        { id: "G4", gate: "OR", pins: ["G2", "G3"], position: { x: 0.86, y: 0.5 } }
      ],
      out: ["G4"],
      expected: ["0", "0", "0", "1", "1", "0", "1", "1"]
    },
    decoder: {
      name: "2-4 译码器",
      inputs: ["A", "B"],
      outputs: ["Y0", "Y1", "Y2", "Y3"],
      nodes: [
        { id: "G1", gate: "NOT", pins: ["A"], position: { x: 0.14, y: 0.11 } },
        { id: "G2", gate: "NOT", pins: ["B"], position: { x: 0.14, y: 0.91 } },
        { id: "G3", gate: "AND", pins: ["G1", "G2"], position: { x: 0.8, y: 0.13 } },
        { id: "G4", gate: "AND", pins: ["G1", "B"], position: { x: 0.8, y: 0.38 } },
        { id: "G5", gate: "AND", pins: ["A", "G2"], position: { x: 0.8, y: 0.62 } },
        { id: "G6", gate: "AND", pins: ["A", "B"], position: { x: 0.8, y: 0.87 } }
      ],
      out: ["G3", "G4", "G5", "G6"],
      expected: ["1000", "0100", "0010", "0001"]
    },
    eq2: {
      name: "2位相等比较 (XNOR)",
      inputs: ["A", "B"],
      outputs: ["Y"],
      nodes: [{ id: "G1", gate: "XNOR", pins: ["A", "B"], position: { x: 0.5, y: 0.5 } }],
      out: ["G1"],
      expected: ["1", "0", "0", "1"]
    }
  };
  var rvPresets = {
    sum: {
      name: "数组求和（遍历内存）",
      regs: { a0: 256, a1: 4, a2: 0, sp: 512 },
      mem: { 256: 5, 260: -2, 264: 9, 268: 3 },
      code: `# a0: 数组首地址(256), a1: 元素个数(4)
  addi t0, zero, 0
loop:
  beq a1, zero, done
  lw t1, 0(a0)
  add t0, t0, t1
  addi a0, a0, 4
  addi a1, a1, -1
  jal zero, loop
done:
  mv a0, t0
  ebreak`
    },
    fib: {
      name: "斐波那契 F(n)",
      regs: { a0: 7, a1: 0, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `# 计算 F(a0)，F(0)=0, F(1)=1
  addi t0, zero, 0
  addi t1, zero, 1
  beqz a0, done
loop:
  add t2, t0, t1
  mv t0, t1
  mv t1, t2
  addi a0, a0, -1
  bnez a0, loop
done:
  mv a0, t0
  ebreak`
    },
    hazard: {
      name: "Load-Use 冒险示例",
      regs: { a0: 256, a1: 10, a2: 3, sp: 512 },
      mem: { 256: 12, 260: 8, 264: 0, 268: 0 },
      code: `# 运行后看下方流水线：lw 后紧跟 add 会停 1 拍
# 试着把第 3 行移到第 1、2 行之间再运行！
  lw t0, 0(a0)
  add a1, a1, t0
  addi a2, a2, 5
  sw a1, 4(a0)
  ebreak`
    },
    nested: {
      name: "函数调用与栈保存",
      regs: { a0: 5, a1: 2, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `  jal ra, calc
  ebreak

calc:
  addi sp, sp, -16
  sw ra, 12(sp)
  jal ra, twice
  add a0, a0, a1
  lw ra, 12(sp)
  addi sp, sp, 16
  ret

twice:
  add a0, a0, a0
  ret`
    },
    blank: {
      name: "自定义程序",
      regs: { a0: 0, a1: 0, a2: 0, sp: 512 },
      mem: { 256: 0, 260: 0, 264: 0, 268: 0 },
      code: `# 支持 RV32I 与 32 位 li/mv/neg/not/beqz/bnez/ret/j
li a0, 0x12345
addi a1, a0, 1
ebreak`
    }
  };
  var machine2 = null;
  var lastError2 = "";
  var pipeCycle = 999;
  function defaultState() {
    const c = circuitPresets["half-adder"], r = rvPresets.sum;
    return {
      tab: "circuit",
      layoutVersion: 2,
      circuitPreset: "half-adder",
      inputs: [...c.inputs],
      outputs: [...c.outputs],
      expected: [...c.expected],
      circuit: { nodes: structuredClone(c.nodes), outputs: [...c.out], input: c.inputs.map(() => 0) },
      rvPreset: "sum",
      code: r.code,
      regs: { ...r.regs },
      mem: { ...r.mem },
      forwarding: true,
      compareFwd: false
    };
  }
  function getState() {
    const raw = session.sandboxStorage?.get() || {};
    const def = defaultState();
    const state2 = {
      ...def,
      ...raw,
      circuit: { ...def.circuit, ...raw.circuit || {} },
      regs: { ...def.regs, ...raw.regs || {} },
      mem: { ...def.mem, ...raw.mem || {} }
    };
    const preset = circuitPresets[raw.circuitPreset];
    if (raw.circuitPreset && raw.layoutVersion !== 2 && preset && state2.circuit.nodes?.length) {
      const byId = new Map(preset.nodes.map((n) => [n.id, n.position]));
      state2.circuit = {
        ...state2.circuit,
        nodes: state2.circuit.nodes.map((n) => byId.has(n.id) ? { ...n, position: { ...byId.get(n.id) } } : n)
      };
      state2.layoutVersion = 2;
      session.sandboxStorage?.set(state2);
    }
    return state2;
  }
  function saveState(patch2, refresh = true) {
    const next4 = { ...getState(), ...patch2 };
    session.sandboxStorage?.set(next4);
    if (refresh) render3();
  }
  function virtualLesson(s) {
    const expected = s.expected?.length === 2 ** s.inputs.length ? s.expected : Array.from({ length: 2 ** s.inputs.length }, () => s.outputs.map(() => "·").join(""));
    return { id: "sandbox-circuit", type: "circuit", inputs: s.inputs, outputs: s.outputs, gates: allGates, expected };
  }
  function loadCircuitPreset(key2) {
    const parts = session.sandboxStorage?.parts?.() || {};
    if (key2 === "my-adder" && parts["full-adder"]) {
      const p2 = parts["full-adder"], inputs = ["A", "B", "Cin"], outputs = ["Sum", "Cout"];
      saveState({
        circuitPreset: "full-adder",
        inputs,
        outputs,
        expected: circuitPresets["full-adder"].expected,
        circuit: { nodes: structuredClone(p2.nodes), outputs: [...p2.outputs], input: [0, 0, 0] }
      });
      return;
    }
    if (key2 === "my-mux" && parts.mux) {
      const p2 = parts.mux, inputs = ["A", "B", "S"], outputs = ["Y"];
      saveState({
        circuitPreset: "mux",
        inputs,
        outputs,
        expected: circuitPresets.mux.expected,
        circuit: { nodes: structuredClone(p2.nodes), outputs: [...p2.outputs], input: [0, 0, 0] }
      });
      return;
    }
    const p = circuitPresets[key2] || circuitPresets.blank;
    saveState({
      circuitPreset: key2,
      inputs: [...p.inputs],
      outputs: [...p.outputs],
      expected: p.expected ? [...p.expected] : null,
      circuit: { nodes: structuredClone(p.nodes), outputs: [...p.out], input: p.inputs.map(() => 0) }
    });
  }
  function setIO(kind, count) {
    const s = getState(), n = Math.max(1, Math.min(4, Number(count)));
    if (kind === "in") {
      const inputs = inNames.slice(0, n);
      const valid = /* @__PURE__ */ new Set([...inputs, ...(s.circuit.nodes || []).map((x) => x.id)]);
      const nodes = (s.circuit.nodes || []).map((x) => ({ ...x, pins: x.pins.map((p) => valid.has(p) ? p : "") }));
      const outputs = (s.circuit.outputs || []).map((p) => valid.has(p) ? p : "");
      const input = inputs.map((_, i) => s.circuit.input?.[i] ?? 0);
      saveState({ circuitPreset: "custom", expected: null, inputs, circuit: { ...s.circuit, nodes, outputs, input } });
    } else {
      const outputs = outNames(n);
      const out = Array.from({ length: n }, (_, i) => s.circuit.outputs?.[i] ?? "");
      saveState({ circuitPreset: "custom", expected: null, outputs, circuit: { ...s.circuit, outputs: out } });
    }
  }
  function loadRvPreset(key2) {
    const p = rvPresets[key2] || rvPresets.sum;
    machine2 = null;
    lastError2 = "";
    pipeCycle = 999;
    saveState({ rvPreset: key2, code: p.code, regs: { ...p.regs }, mem: { ...p.mem } });
  }
  function boot2(s) {
    const prog = RV.assemble(s.code);
    if (!prog.length) throw Error("先输入至少一条 RISC-V 指令。");
    const hw = session.sandboxStorage?.hardware?.() || RV.defaultHardware;
    return RV.machine(prog, { regs: s.regs, mem: s.mem }, hw);
  }
  function exec(all) {
    const s = getState();
    try {
      if (!machine2 || machine2.done) machine2 = boot2(s);
      lastError2 = "";
      if (all) RV.run(machine2);
      else RV.step(machine2);
      pipeCycle = 999;
    } catch (e) {
      lastError2 = e.message;
    }
    render3();
  }
  function resetRv() {
    machine2 = null;
    lastError2 = "";
    pipeCycle = 999;
    render3();
  }
  function editCode(value) {
    machine2 = null;
    lastError2 = "";
    saveState({ code: value }, false);
    const editor = document.getElementById("code");
    const host = document.getElementById("rv-live");
    if (editor && host) host.innerHTML = rvLiveHtml(getState());
  }
  function editorKey2(e) {
    const el = e.target;
    if (e.key === "Tab") {
      e.preventDefault();
      el.setRangeText("  ", el.selectionStart, el.selectionEnd, "end");
      editCode(el.value);
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      exec(true);
    } else if (e.shiftKey && e.key === "Enter") {
      e.preventDefault();
      exec(false);
    }
  }
  function updateInit(kind, key2, val) {
    const s = getState(), n = Number(val);
    if (!Number.isSafeInteger(n)) return;
    machine2 = null;
    lastError2 = "";
    if (kind === "reg") saveState({ regs: { ...s.regs, [key2]: n | 0 } });
    else saveState({ mem: { ...s.mem, [key2]: n | 0 } });
  }
  function rvLiveHtml(s) {
    const m = machine2, trace = m?.trace || [], last = trace.at(-1);
    const parts = session.sandboxStorage?.parts?.() || {};
    const hwBadge = (parts["full-adder"] ? "全加器: 你的电路" : "全加器: 内置") + " · " + (parts.mux ? "选择器: 你的电路" : "选择器: 内置");
    const activeRegs = /* @__PURE__ */ new Set([0, 1, 2, 5, 6, 7, 10, 11, 12, ...trace.map((t) => t.rd).filter((v) => v !== null)]);
    if (m) {
      for (let i = 0; i < 32; i++) if (m.regs[i] !== 0) activeRegs.add(i);
    }
    const regsHtml = [...activeRegs].sort((a, b) => a - b).map((i) => {
      const val = m ? m.regs[i] : s.regs[RV.aliases[i]] ?? 0;
      const changed = last && last.rd === i && i !== 0;
      return '<span class="' + (changed ? "reg-hit" : "") + '">x' + i + " <small>" + RV.aliases[i] + "</small><b>" + val + "</b></span>";
    }).join("");
    const memAddrs = Object.keys(s.mem).sort((a, b) => +a - +b);
    const memHtml = memAddrs.map((k) => {
      const w = m ? m.mem.getInt32(+k, true) : s.mem[k] ?? 0;
      return "<span>[" + k + "] = " + w + " <small>(" + RV.hex(w) + ")</small></span>";
    }).join("");
    const listHtml = m ? '<div class="inslist">' + m.program.map(
      (e) => '<div class="' + (e.pc === m.pc ? "here" : "") + '"><span>' + RV.hex(e.pc) + "</span> <span>" + RV.hex(e.word) + "</span> <b>" + h2(e.text) + "</b></div>"
    ).join("") + "</div>" : "";
    let pipeHtml = "";
    if (trace.length) {
      const conv = traceToInstructions(trace, 16, true);
      if (conv.message) {
        pipeHtml = '<p class="sim-caption">' + h2(conv.message) + "</p>";
      } else {
        const fwdRes = schedule(conv.instructions, { forwarding: true });
        const rawRes = schedule(conv.instructions, { forwarding: false });
        const main = s.forwarding ? fwdRes : rawRes;
        const limit = Math.max(main.cycles, s.compareFwd ? rawRes.cycles : 0);
        const shown = Math.min(Math.max(1, pipeCycle), limit);
        const controls2 = '<div class="sim-buttons"><button type="button" class="btn" data-click="sandbox-pipeStep" data-arg="' + (shown - 1) + '"' + (shown <= 1 ? " disabled" : "") + '>上一拍</button><button type="button" class="btn primary" data-click="sandbox-pipeStep" data-arg="' + (shown + 1) + '"' + (shown >= limit ? " disabled" : "") + '>下一拍</button><button type="button" class="btn" data-click="sandbox-pipeStep" data-arg="' + (shown >= limit ? 1 : 999) + '">' + (shown >= limit ? "回到开头" : "显示全部") + '</button><button type="button" class="btn" aria-pressed="' + s.forwarding + '" data-click="sandbox-toggleFwd">' + (s.forwarding ? "转发：开启" : "转发：关闭") + '</button><button type="button" class="btn" aria-pressed="' + s.compareFwd + '" data-click="sandbox-toggleCompare">对比有/无转发</button></div>';
        const diff = rawRes.cycles - fwdRes.cycles;
        const summary = s.compareFwd ? '<p class="sim-caption">开启转发：<strong>' + fwdRes.cycles + " 拍</strong>（停顿 " + fwdRes.stalls + "，CPI " + fwdRes.cpi.toFixed(2) + "）｜关闭转发：<strong>" + rawRes.cycles + " 拍</strong>（停顿 " + rawRes.stalls + "，CPI " + rawRes.cpi.toFixed(2) + "）｜转发节省 <strong>" + diff + " 拍</strong></p>" : '<p class="sim-caption">统计已执行序列前 ' + conv.instructions.length + " 条动态指令（共 " + conv.length + " 条）。分支冲刷 " + main.flushes + " 次，停顿 " + main.stalls + " 拍。</p>";
        pipeHtml = '<div class="sim-lab sandbox-pipe"><h3>实时五级流水线时间表</h3>' + controls2 + summary + renderTimeline(main, s.forwarding ? "开启转发" : "关闭转发", shown) + (s.compareFwd ? renderTimeline(rawRes, "对照：关闭转发", shown) : "") + "</div>";
      }
    }
    return (lastError2 ? '<p class="feedback error" role="alert">' + h2(lastError2) + "</p>" : "") + '<div class="regboard"><div class="bench-top"><span>处理器状态 · ' + hwBadge + "</span><span>" + (m ? m.done ? "已停机" : "下一条 PC " + RV.hex(m.pc) : "等待执行") + '</span></div><div class="regs">' + regsHtml + '</div><div class="memory sandbox-mem">' + memHtml + '</div><div class="board-foot">' + (last ? "最近执行　" + h2(last.text) + "　·　" + h2(last.note) : "点击单步或运行，将在下方同步生成五级流水线分析。") + "</div></div>" + listHtml + (m ? "<details><summary>查看全部 32 个寄存器</summary><pre>" + Array.from(m.regs, (v, i) => "x" + i + " (" + RV.aliases[i] + ") = " + v + "　" + RV.hex(v)).join("\n") + "</pre></details>" : "") + pipeHtml;
  }
  function renderCircuit(s) {
    const parts = session.sandboxStorage?.parts?.() || {};
    const vl = virtualLesson(s);
    const presetButtons = Object.entries(circuitPresets).map(
      ([k, p]) => '<button type="button" class="btn' + (s.circuitPreset === k ? " primary" : "") + '" data-click="sandbox-loadCircuit" data-arg="' + k + '">' + h2(p.name) + "</button>"
    ).join("") + (parts["full-adder"] ? '<button type="button" class="btn" data-click="sandbox-loadCircuit" data-arg="my-adder">载入我接的全加器</button>' : "") + (parts.mux ? '<button type="button" class="btn" data-click="sandbox-loadCircuit" data-arg="my-mux">载入我接的选择器</button>' : "");
    let matchPill = "";
    if (s.expected) {
      const ok = Logic.truth(vl, s.circuit).every((v, i) => v === s.expected[i]);
      matchPill = '<span class="sandbox-status ' + (ok ? "ok" : "") + '">' + (ok ? "✓ 已匹配预设真值表" : "正在验证预设真值表") + "</span>";
    }
    const ioBar = '<div class="sandbox-controls"><div class="sandbox-group"><span>预设电路</span><div class="sim-buttons">' + presetButtons + '</div></div><div class="sandbox-group row"><div><label>输入开关 <select data-change="sandbox-setIO" data-arg="in">' + [1, 2, 3, 4].map((n) => '<option value="' + n + '"' + (s.inputs.length === n ? " selected" : "") + ">" + n + " 路</option>").join("") + '</select></label> <label>输出指示灯 <select data-change="sandbox-setIO" data-arg="out">' + [1, 2, 3, 4].map((n) => '<option value="' + n + '"' + (s.outputs.length === n ? " selected" : "") + ">" + n + " 盏</option>").join("") + "</select></label></div>" + matchPill + "</div></div>";
    return ioBar + '<section class="work"><div class="workbar"><span class="instrument"></span><h2>数字电路自由画布</h2><span class="labtype">7 种逻辑门 · 实时真值表</span></div><div id="bench">' + Wiring.circuit(vl, s.circuit) + "</div></section>";
  }
  function renderRv(s) {
    const presets = Object.entries(rvPresets).map(
      ([k, p]) => '<button type="button" class="btn' + (s.rvPreset === k ? " primary" : "") + '" data-click="sandbox-loadRv" data-arg="' + k + '">' + h2(p.name) + "</button>"
    ).join("");
    const initInputs = ["a0", "a1", "a2", "sp"].map(
      (r) => "<label>" + r + '<input type="number" step="1" value="' + (s.regs[r] ?? 0) + '" data-change="sandbox-setInit-register" data-arg="' + r + '"></label>'
    ).join("") + Object.keys(s.mem).sort((a, b) => +a - +b).map(
      (addr) => "<label>内存[" + addr + ']<input type="number" step="1" value="' + (s.mem[addr] ?? 0) + '" data-change="sandbox-setInit-memory" data-arg="' + addr + '"></label>'
    ).join("");
    return '<div class="sandbox-controls"><div class="sandbox-group"><span>示例程序</span><div class="sim-buttons">' + presets + '</div></div><div class="sandbox-group"><span>初始寄存器与数据内存</span><div class="sandbox-init">' + initInputs + '</div></div></div><section class="work"><div class="workbar"><span class="instrument"></span><h2>RV32I 汇编与五级流水线联动</h2><span class="labtype">程序与微架构实时联动</span></div><div id="bench"><label class="editorlabel" for="code">汇编编辑器 <span>RV32I · Ctrl+Enter 运行 · Shift+Enter 单步</span></label><textarea id="code" spellcheck="false" autocapitalize="off" data-keydown="sandbox-editorKey" data-input="sandbox-editCode">' + h2(s.code) + '</textarea><div class="tools"><button type="button" class="btn" data-click="sandbox-exec" data-arg="false">单步执行</button><button type="button" class="btn primary" data-click="sandbox-exec" data-arg="true">运行并分析流水线</button><button type="button" class="btn" data-click="sandbox-resetRv">回到开头</button></div><div id="rv-live">' + rvLiveHtml(s) + "</div></div></section>";
  }
  function render3() {
    const app2 = document.getElementById("app");
    if (!app2) return;
    const s = getState();
    Wiring.unmount();
    app2.innerHTML = '<div class="wrap sandbox-page"><div class="sandbox-head"><div><a class="back" href="#map">← 学习地图</a><h1>自由实验沙盒</h1><p>不受关卡限制，自由搭建多路组合电路或编写 RV32I 程序并实时观察五级流水线冒险与转发效果。</p></div><div class="sandbox-tabs" role="tablist"><button type="button" class="btn' + (s.tab === "circuit" ? " primary" : "") + '" role="tab" aria-selected="' + (s.tab === "circuit") + '" data-click="sandbox-setTab" data-arg="circuit">数字电路画布</button><button type="button" class="btn' + (s.tab === "rv" ? " primary" : "") + '" role="tab" aria-selected="' + (s.tab === "rv") + '" data-click="sandbox-setTab" data-arg="rv">RISC-V + 流水线</button></div></div>' + (s.tab === "circuit" ? renderCircuit(s) : renderRv(s)) + "</div>";
    if (s.tab === "circuit") {
      const vl = virtualLesson(s);
      Wiring.mount(vl, s.circuit, {
        save: (patch2) => saveState({ circuit: { ...getState().circuit, ...patch2 } })
      });
    }
  }
  var Sandbox = {
    render: render3,
    setTab: (tab) => saveState({ tab }),
    loadCircuit: loadCircuitPreset,
    setIO,
    loadRv: loadRvPreset,
    setInit: updateInit,
    editCode,
    editorKey: editorKey2,
    exec,
    resetRv,
    pipeStep: (c) => {
      pipeCycle = Math.max(1, c);
      render3();
    },
    toggleFwd: () => saveState({ forwarding: !getState().forwarding }),
    toggleCompare: () => saveState({ compareFwd: !getState().compareFwd }),
    presets: { circuit: circuitPresets, rv: rvPresets }
  };

  // ui/actions.js
  function bindActions(container, study) {
    const actions = {
      "study-hint": study.hint,
      "study-submit": study.submit,
      "study-backup": study.backup,
      "study-solution": study.solution,
      "study-restore": (el) => study.restore(el.files[0]),
      "bench-choose": (el) => Bench.choose(Number(el.dataset.arg)),
      "bench-operand": (el) => Bench.operand(Number(el.dataset.arg)),
      "bench-tryRow": (el) => Bench.tryRow(Number(el.dataset.arg)),
      "bench-wave": (el) => Bench.wave(Number(el.dataset.arg), el.value),
      "bench-edit": (el) => Bench.edit(el.value),
      "bench-changeCase": (el) => Bench.changeCase(el.value),
      "bench-editorKey": (el, event) => Bench.editorKey(event),
      "bench-step": () => Bench.execute(false),
      "bench-run": () => Bench.execute(true),
      "bench-restart": Bench.restart,
      "bench-resetCode": Bench.resetCode,
      "number": (el) => session.saveDraftOnly({ number: el.value }),
      "patch": (el) => session.setLabDraft(JSON.parse(el.dataset.arg)),
      "sandbox-setTab": (el) => Sandbox.setTab(el.dataset.arg),
      "sandbox-loadCircuit": (el) => Sandbox.loadCircuit(el.dataset.arg),
      "sandbox-loadRv": (el) => Sandbox.loadRv(el.dataset.arg),
      "sandbox-setIO": (el) => Sandbox.setIO(el.dataset.arg, el.value),
      "sandbox-setInit-register": (el) => Sandbox.setInit("reg", el.dataset.arg, el.value),
      "sandbox-setInit-memory": (el) => Sandbox.setInit("mem", el.dataset.arg, el.value),
      "sandbox-editorKey": (el, event) => Sandbox.editorKey(event),
      "sandbox-editCode": (el) => Sandbox.editCode(el.value),
      "sandbox-exec": (el) => Sandbox.exec(el.dataset.arg === "true"),
      "sandbox-resetRv": Sandbox.resetRv,
      "sandbox-pipeStep": (el) => Sandbox.pipeStep(Number(el.dataset.arg)),
      "sandbox-toggleCompare": Sandbox.toggleCompare,
      "sandbox-toggleFwd": Sandbox.toggleFwd
    };
    for (const type of ["click", "change", "input", "keydown"]) {
      container.addEventListener(type, (event) => {
        const control = event.target.closest("[data-" + type + "]");
        if (control) actions[control.dataset[type]](control, event);
      });
    }
  }

  // ui/experiments.js
  var lessons2 = /* @__PURE__ */ new Map();
  var esc = (value) => Bench.html(value);
  function register(ids, model2) {
    for (const id of ids.split(" ")) lessons2.set(id, model2);
  }
  function button2(label, patch2, pressed, disabled = false) {
    return '<button type="button" class="btn" data-trial="' + esc(JSON.stringify(patch2)) + '"' + (pressed == null ? "" : ' aria-pressed="' + pressed + '"') + (disabled ? " disabled" : "") + ">" + esc(label) + "</button>";
  }
  function options(label, key2, value, items) {
    return '<div class="trial-options" role="group" aria-label="' + esc(label) + '"><span>' + esc(label) + "</span>" + items.map((item) => {
      const [v, name] = Array.isArray(item) ? item : [item, item];
      return button2(name, { [key2]: v }, v === value);
    }).join("") + "</div>";
  }
  function bits(label, key2, value, names4) {
    return '<div class="trial-options" role="group" aria-label="' + esc(label) + '"><span>' + esc(label) + "</span>" + names4.map((name, i) => {
      const mask = 1 << names4.length - i - 1, on = Number(!!(value & mask));
      return '<button type="button" class="trial-bit" data-switch="' + i + '" data-word="' + esc(key2) + '" data-value="' + value + '" data-mask="' + mask + '" aria-label="' + esc(label + " " + name) + '" aria-pressed="' + !!on + '"><span>' + esc(name) + "</span>" + DragParts.switchThumb() + "<b>" + on + "</b></button>";
    }).join("") + "</div>";
  }
  function readings(pairs) {
    return '<dl class="trial-readings">' + pairs.map(([k, v]) => {
      const value = v?.lamp ? '<span class="trial-lamp' + (v.on ? " lit" : "") + '" aria-hidden="true"></span>' + (v.on ? "亮 · 1" : "灭 · 0") : esc(v);
      return "<div><dt>" + esc(k) + "</dt><dd>" + value + "</dd></div>";
    }).join("") + "</dl>";
  }
  function panel2(title, controls2, result2) {
    return { title, controls: controls2, result: result2 };
  }
  function steps(key2, n, max, label = "下一步") {
    return '<div class="trial-options">' + button2("上一步", { [key2]: n - 1 }, null, n <= 0) + button2(label, { [key2]: n + 1 }, null, n >= max) + "<span>进度 " + n + " / " + max + "</span></div>";
  }
  var binary2 = (n, width) => n.toString(2).padStart(width, "0");
  var light = (v) => ({ lamp: true, on: !!v });
  register("read-lamps binary-sum-split", (s, l) => {
    const sum = l.id === "binary-sum-split", v = s.word ?? (sum ? 0 : 2), a = v >> 1, b = v & 1;
    return panel2(
      sum ? "拨两个输入，看进位" : "拨两盏灯，读它们的记法",
      bits("开关", "word", v, sum ? ["A", "B"] : ["左灯", "右灯"]),
      readings(sum ? [["A + B", a + " + " + b + " = " + (a + b)], ["低位 Sum", light(a ^ b)], ["进位 Cout", light(a & b)]] : [["左灯", light(a)], ["右灯", light(b)], ["从左到右", binary2(v, 2)]])
    );
  });
  register("negative-card twos-complement", (s, l) => {
    const v = s.word ?? (l.id === "negative-card" ? 8 : 13);
    const weights = [-8, 4, 2, 1], sum = v >= 8 ? v - 16 : v;
    return panel2(
      "翻动四个开关，观察带符号的数",
      bits("位权", "word", v, weights),
      readings([["四位记法", binary2(v, 4)], ["亮卡相加", weights.filter((_, i) => v & 8 >> i).join(" + ") || "0"], ["数值", sum]])
    );
  });
  function clock(s, l) {
    const four = l.id === "four-bit-register", flip = l.columns?.includes("T");
    const enabled = four || l.columns?.includes("EN");
    const input = s.input ?? (four ? 3 : l.rows?.[0][0] ?? 0);
    const en = s.en ?? (l.rows?.[0][1] ?? 1), q = s.q ?? (l.initial ?? 0), count = s.count ?? 0;
    const next4 = flip ? q ^ input : en ? input : q, format = (v) => four ? binary2(v, 4) : light(v);
    const controls2 = bits(flip ? "翻转输入" : "待写入", "input", input, four ? ["8", "4", "2", "1"] : [flip ? "T" : "D"]) + (enabled ? bits("允许写入", "en", en, ["EN"]) : "") + button2("给一个时钟脉冲", { q: next4, count: count + 1, last: q, sampled: input, allowed: en });
    const record = !count ? "还没走第一拍" : (flip ? "T = " : "D = ") + (four ? binary2(s.sampled, 4) : s.sampled) + (enabled ? "，EN = " + s.allowed : "") + "，Q 从 " + s.last + " 变为 " + q;
    return panel2(s.row ? "试算表中第 " + s.row + " 拍 · 给一个时钟脉冲，看 Q" : "先改输入，再让时钟走一拍", controls2, readings([[s.row ? "本次试算走过的拍数" : "已走拍数", count], ["当前 Q", format(q)], ["最近一次上升沿", record]]));
  }
  register("wait-for-clock four-bit-register", clock);
  register("find-instruction-at-pc", (s) => {
    const pc = s.pc ?? 1, lines = ["把 2 写进 R1", "把 5 写进 R1", "让 R1 加 1"];
    return panel2("改变取指地址", options("PC 指向地址", "pc", pc, [0, 1, 2]), readings([["读到的指令", lines[pc]]]));
  });
  register("program-counter", (s) => {
    const r = s.r ?? 2;
    return panel2(
      "改变比较的两个数",
      options("R2 的值（R0 = 5）", "r", r, [2, 5, 7]),
      readings([["比较", r + " " + (r === 5 ? "=" : "≠") + " 5"], ["执行路径", r === 5 ? "顺序执行" : "跳转"], ["下一条 PC", r === 5 ? 5 : 1]])
    );
  });
  register("execute-one-li first-program", (s, l) => {
    const single = l.id === "execute-one-li", n = s.step ?? 0, start = single ? 1 : 0;
    const lines = single ? ["li r2, 9"] : ["li r1, 3", "li r2, 4", "add r2, r1, r2"];
    let r1 = 0, r2 = single ? 4 : 0;
    for (const line of lines.slice(0, n)) {
      if (line.startsWith("li r1")) r1 = Number(line.split(", ")[1]);
      else if (line.startsWith("li r2")) r2 = Number(line.split(", ")[1]);
      else r2 = r1 + r2;
    }
    return panel2(
      "逐条执行，观察寄存器",
      steps("step", n, lines.length, "执行下一条"),
      readings([["PC", start + n], ["下一条指令", lines[n] ?? "已执行完"], ["R1", r1], ["R2", r2]])
    );
  });
  function model(l) {
    return lessons2.get(l.id) || (l.type === "wave" ? clock : null);
  }
  function body(l, s) {
    const { title, controls: controls2, result: result2 } = model(l)(s, l);
    return '<div class="trial-head"><h3>' + esc(title) + '</h3><button type="button" class="trial-reset" data-reset>恢复初始状态</button></div><div class="trial-controls">' + controls2 + '</div><div class="trial-result" aria-live="polite">' + result2 + "</div>";
  }
  function render4(l, d) {
    return model(l) ? '<section class="trial" aria-label="动手实验">' + body(l, d.trial ?? {}) + "</section>" : "";
  }
  function mount3(bench, l, d) {
    const host = bench.querySelector(".trial");
    if (!host) return;
    let state2 = d.trial ?? {};
    function switches2() {
      DragParts.bindSwitches(host, (_i, value, b) => {
        const mask = Number(b.dataset.mask), word = Number(b.dataset.value);
        update({ ...state2, [b.dataset.word]: value ? word | mask : word & ~mask }, b);
      });
    }
    function update(next4, b) {
      const label = b.getAttribute("aria-label") ?? b.textContent;
      state2 = next4;
      session.saveDraftOnly({ trial: state2 }, { keepResult: true });
      host.innerHTML = body(l, state2);
      switches2();
      [...host.querySelectorAll("button")].find((el) => !el.disabled && (el.getAttribute("aria-label") ?? el.textContent) === label)?.focus({ preventScroll: true });
    }
    host.addEventListener("click", (e) => {
      const b = e.target.closest("[data-trial],[data-reset]");
      if (b) update(b.hasAttribute("data-reset") ? {} : { ...state2, ...JSON.parse(b.dataset.trial) }, b);
    });
    switches2();
  }
  var Experiments = { register, options, button: button2, bits, readings, panel: panel2, steps, binary: binary2, render: render4, mount: mount3 };

  // ui/experiments-rv.js
  var { register: register2, options: options2, bits: bits2, readings: readings2, panel: panel3, steps: steps2, binary: binary3 } = Experiments;
  var hex3 = (v, width) => v.toString(16).toUpperCase().padStart(width, "0");
  register2("rv-byte-size", (s) => {
    const n = s.n ?? 2, groups = ["0101", "0011", "1100", "0110"].slice(0, n);
    return panel3(
      "把四位一组的数字拼成字节",
      options2("取几组", "n", n, [1, 2, 3, 4]),
      readings2([["拼起来", groups.join(" ")], ["总位数", 4 * n], ["分成字节", Math.floor(n / 2) + " 个完整字节" + (n % 2 ? "，余 4 位" : "")]])
    );
  });
  register2("rv-hex-prefix", (s) => {
    const hi = s.hi ?? 1, lo = s.lo ?? 10;
    return panel3(
      "换一个十六进制数字",
      options2("高位", "hi", hi, [0, 1, 2]) + options2("低位", "lo", lo, [[9, "9"], [10, "A"], [11, "B"], [15, "F"]]),
      readings2([["十六进制", "0x" + hex3(hi, 1) + hex3(lo, 1)], ["十进制", hi + " × 16 + " + lo + " = " + (hi * 16 + lo)]])
    );
  });
  register2("rv-find-high-digits rv-read-addi", (s, l) => {
    const field = l.id === "rv-find-high-digits";
    const base = field ? 787 : 1299, imm = s.imm ?? (field ? 23 : 20);
    const word = imm * 1048576 + base, d = RV.decode(word);
    return panel3(
      "改立即数，观察机器码的哪几位变化",
      options2("立即数（十进制）", "imm", imm, [1, 20, 23, 26]),
      readings2([["32 位机器码", "0x" + hex3(word, 8)], ["高 12 位", hex3(word >>> 20, 3)], ["译出的指令", "addi x" + d.rd + ", x" + d.rs1 + ", " + d.imm]])
    );
  });
  register2("rv-read-one-line", (s) => {
    const src = s.src ?? 6, imm = s.imm ?? 3;
    const m = RV.machine(RV.assemble("addi x10, x5, " + imm), { regs: { x5: src } });
    RV.step(m);
    return panel3(
      "换两个输入，观察这条 addi 的结果",
      options2("原来的 x5", "src", src, [0, 4, 6, 9]) + options2("立即数", "imm", imm, [-1, 1, 3]),
      readings2([["指令", "addi x10, x5, " + imm], ["执行后 x5", m.regs[5]], ["执行后 x10", m.regs[10]]])
    );
  });
  register2("rv-mask-by-hand", (s) => {
    const mask = s.mask ?? 15, data = 182, names4 = ["7", "6", "5", "4", "3", "2", "1", "0"];
    return panel3(
      "逐位改变掩码",
      bits2("掩码的位号", "mask", mask, names4),
      readings2([["原数", binary3(data, 8)], ["掩码", binary3(mask, 8)], ["按位与", binary3(data & mask, 8)]])
    );
  });
  register2("rv-address-or-value", (s) => {
    const addr = s.addr ?? 100, memory = { 100: 37, 104: 12, 108: 64 };
    const m = RV.machine(RV.assemble("lw a1, 0(a0)"), { regs: { a0: addr }, mem: memory });
    RV.step(m);
    return panel3(
      "让寄存器指向不同的内存格",
      options2("a0 里的地址", "addr", addr, [100, 104, 108]),
      readings2([["读取指令", "lw a1, 0(a0)"], ["读取位置", "内存[" + addr + "]"], ["读到 a1", m.regs[11]]])
    );
  });
  register2("rv-next-word-address", (s) => {
    const a = s.addr ?? 260;
    return panel3(
      "移动到另一个四字节整数",
      options2("起始地址", "addr", a, [256, 260, 264]),
      readings2([["这一个整数占用", [a, a + 1, a + 2, a + 3].join("、")], ["下一个整数从这里开始", a + 4]])
    );
  });
  register2("rv-byte-layout", (s) => {
    const addr = s.addr ?? 300, word = 2309737967;
    const m = RV.machine(RV.assemble("lbu a1, 0(a0)"), { regs: { a0: addr }, mem: { 300: word } });
    RV.step(m);
    return panel3(
      "逐格读取同一个整数的四个字节",
      options2("读取地址", "addr", addr, [300, 301, 302, 303]),
      readings2([["内存中的字", "0x" + hex3(word, 8)], ["读到的字节", "0x" + hex3(m.regs[11], 2)]])
    );
  });
  register2("rv-follow-label", (s) => {
    const a = s.a ?? 0;
    const m = RV.machine(RV.assemble("beq a0, zero, empty\naddi a1, zero, 1\nempty: addi a1, zero, 0"), { regs: { a0: a } });
    RV.step(m);
    return panel3(
      "改变 a0，观察分支后取哪一行",
      options2("a0 的值", "a", a, [0, 1, 4]),
      readings2([["比较", a + " 与 0 " + (a === 0 ? "相等" : "不相等")], ["下一条 PC", m.pc], ["将要执行", m.program[m.pc / 4].text]])
    );
  });
  register2("rv-count-one-pass rv-array-one-pass", (s, l) => {
    const array = l.id === "rv-array-one-pass", max = array ? 1 : 2, n = s.step ?? 0;
    const controls2 = steps2("step", n, max, "执行一趟循环");
    const rows = [["剩余", max - n], ["累计", 6 + n * (array ? 5 : 2)]];
    if (array) rows.unshift(["下一项地址", 320 + 4 * n]);
    rows.push(["回到循环开头", n === max ? "剩余为 0，退出" : "还有 " + (max - n) + " 项，继续"]);
    return panel3(array ? "跟着地址和累计值走一趟" : "一趟一趟地累计", controls2, readings2(rows));
  });
  register2("rv-next-after-call rv-which-return-survives", (s, l) => {
    const nested = l.id === "rv-which-return-survives", addr = s.addr ?? (nested ? 48 : 20), n = s.step ?? 0;
    return panel3("执行调用，看返回地址写到哪里", options2("调用指令的地址", "addr", addr, [20, 48, 64]) + steps2("step", n, 1, "执行 jal"), readings2([
      ["PC", n ? 68 : addr],
      ["ra", n ? addr + 4 : nested ? 24 : 0],
      ["这一步", n ? "已跳到地址 68，返回时回到 " + (addr + 4) : "准备执行 jal ra, work，work 在地址 68"]
    ]));
  });
  register2("rv-save-slot", (s) => {
    const sp = s.sp ?? 400, n = s.step ?? 0, current = n ? sp - 16 : sp;
    return panel3(
      "逐条观察栈指针和写入地址",
      options2("初始 sp", "sp", sp, [384, 400, 416]) + steps2("step", n, 2, "执行下一条"),
      readings2([["sp", current], ["下一条", ["addi sp, sp, -16", "sw ra, 12(sp)", "已执行完"][n]], ["保存旧 ra 的位置", n === 2 ? "内存[" + (current + 12) + "]" : "尚未写入"]])
    );
  });
  register2("rv-debug-last-term", (s) => {
    const mode = s.mode ?? 0;
    const term = 3, sum = 3 + (mode === 1 ? term : mode === 2 ? term + 1 : 0);
    return panel3(
      "试三种退出方式，比较累计值",
      options2("最后一步", "mode", mode, [[0, "直接退出"], [1, "先加当前项"], [2, "先把当前项加 1 再累加"]]),
      readings2([["此前已累计", "1 + 2 = 3"], ["本次计入", sum - 3], ["退出时累计", sum]])
    );
  });

  // ui/experiments-performance.js
  var { register: register3, options: options3, readings: readings3, panel: panel4, steps: steps3 } = Experiments;
  var esc2 = (v) => Bench.html(v);
  var stageName = { IF: "取指", ID: "译码", EX: "执行", MEM: "访存", WB: "写回" };
  var inst = (op, text, rd, rs1, rs2 = null) => ({ op, text, rd, rs1, rs2 });
  register3("step-one-instruction step-two-overlap step-read-cell step-find-writer step-forward-result", (s, l) => {
    const single = l.id === "step-one-instruction", data = ["step-find-writer", "step-forward-result"].includes(l.id);
    const forward = s.forward ?? Number(l.id === "step-forward-result"), dep = s.dep ?? 1;
    const seq = single ? [inst("lw", "lw x4, 8(x1)", 4, 1)] : data ? [inst("add", "add x5, x1, x2", 5, 1, 2), inst("sub", "sub x8, x4, x" + (dep ? 5 : 3), 8, 4, dep ? 5 : 3)] : [inst("addi", "addi x1, x0, 3", 1, 0), inst("addi", "addi x2, x0, 5", 2, 0)];
    const result2 = schedule(seq, { forwarding: !!forward });
    const n = Math.min(s.step ?? 0, result2.cycles);
    const controls2 = (data ? options3("后一条读取", "dep", dep, [[1, "x5（前一条的结果）"], [0, "x3（独立）"]]) + options3("转发", "forward", forward, [[0, "关"], [1, "开"]]) : "") + steps3("step", n, result2.cycles, "走一拍");
    const positions = result2.rows.map((row) => {
      const mark = row.marks[n - 1], finished = row.marks.indexOf("WB") >= 0 && row.marks.indexOf("WB") + 1 < n;
      return [row.text, mark ? stageName[mark.replace("停", "")] + " · " + mark : finished ? "已完成" : "尚未进入"];
    });
    if (single) positions.push(["本拍发生了什么", ["等待取指", "取到 lw", "读出 x1 = 100", "算出地址 100 + 8 = 108", "从地址 108 读到 42", "把 42 写入 x4"][n]]);
    else if (data) positions.push(["两条指令的关系", dep ? "sub 需要 add 产生的 x5" : "sub 不读 x5，可以独立执行"]);
    let grid = "";
    if (["step-two-overlap", "step-read-cell"].includes(l.id)) {
      const cells = result2.rows.map((row) => '<tr><th scope="row">' + esc2(row.text) + "</th>" + [1, 2, 3, 4].map((t) => {
        const mark = row.marks[t - 1];
        return '<td class="' + (n === t ? "this-tick" : "") + '">' + (t > n ? "…" : mark || "·") + "</td>";
      }).join("") + "</tr>").join("");
      grid = '<table class="first-timeline"><caption>前四拍 · 每行跟一条指令</caption><thead><tr><th>指令</th>' + [1, 2, 3, 4].map((t) => "<th>第 " + t + " 拍</th>").join("") + "</tr></thead><tbody>" + cells + "</tbody></table>";
    }
    return panel4("逐拍观察指令的位置", controls2, grid + readings3(positions));
  });
  register3("perf-period", (s) => {
    const design = s.design ?? 0, original = timingDesigns[design];
    const delay = s.delay ?? original.delays[2], delays = [...original.delays];
    delays[2] = delay;
    const r = timing({ ...original, delays });
    return panel4(
      "试改执行级的延迟，看整段用时",
      options3("电路设计", "design", design, [[0, "关闭转发"], [1, "开启转发"]]) + options3("执行级延迟（ns）", "delay", delay, [0.8, 1, 1.5, 2]),
      readings3([["周期数", r.cycles], ["时钟周期", Number(r.period.toFixed(2)) + " ns"], ["整段用时", Number(r.time.toFixed(2)) + " ns"]])
    );
  });
  register3("step-cpi", (s) => {
    const cycles = s.cycles ?? 6, done = s.done ?? 4;
    return panel4(
      "改变拍数或完成条数",
      options3("经过的拍数", "cycles", cycles, [4, 6, 8]) + options3("完成指令数", "done", done, [2, 3, 4]),
      readings3([["每条指令平均用时", cycles + " ÷ " + done + " ≈ " + Number((cycles / done).toFixed(2)) + " 拍"]])
    );
  });
  register3("step-cache-hit", (s) => {
    const addr = s.addr ?? 12, n = s.step ?? 0;
    const visits = [12, addr].slice(0, n), result2 = cacheAccesses(visits, { blockSize: 8, sets: 1 });
    const last = result2.steps.at(-1);
    return panel4(
      "连续读两次内存，看第二次能否命中",
      options3("第二次读的地址", "addr", addr, [7, 12, 15, 16]) + steps3("step", n, 2, "读取下一地址"),
      readings3([
        ["最近读取", last ? "地址 " + last.address : "尚未读取"],
        ["缓存里保存的地址", last ? last.block * 8 + " 至 " + (last.block * 8 + 7) : "空"],
        ["本次结果", last ? last.hit ? "命中" : "缺失，装入整块" : "等待第一次读取"]
      ])
    );
  });
  register3("step-clock-time", (s) => {
    const period = s.period ?? 3, cycles = s.cycles ?? 4, t = cycles * period;
    return panel4(
      "改变甲的设计，与乙比较",
      options3("甲的总拍数", "cycles", cycles, [3, 4, 5]) + options3("甲每拍的纳秒数", "period", period, [1, 2, 3]),
      readings3([["甲用时", cycles + " × " + period + " = " + t + " 纳秒"], ["乙用时", "5 × 2 = 10 纳秒"], ["先完成", t === 10 ? "同时完成" : t < 10 ? "甲" : "乙"]])
    );
  });
  function ibexGrid(label, stages2, n, tick) {
    const cols = n + stages2.length - 1;
    const rows = Array.from({ length: n }, (_, i) => {
      const cells = Array.from({ length: cols }, (__, c) => {
        const t = c + 1, s = t - (i + 1);
        const mark = t > tick ? "" : s >= 0 && s < stages2.length ? stages2[s] : "";
        const cls = mark === "ID/EX" ? "EX" : mark;
        return "<td" + (t === tick ? ' class="this-tick"' : "") + ">" + (mark ? '<span class="sim-stage ' + cls + '">' + mark + "</span>" : t <= tick && s >= stages2.length ? "✓" : "·") + "</td>";
      }).join("");
      return '<tr><th scope="row">I' + (i + 1) + "</th>" + cells + "</tr>";
    }).join("");
    return '<div class="core-box"><div class="core-head"><strong>' + label + "</strong><span>已完成 " + Math.max(0, Math.min(n, tick - stages2.length + 1)) + " / " + n + '</span></div><div class="sim-scroll" tabindex="0"><table class="sim-timeline"><thead><tr><th>指令</th>' + Array.from({ length: cols }, (_, c) => "<th" + (c + 1 === tick ? ' class="this-tick"' : "") + ">" + (c + 1) + "</th>").join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div></div>";
  }
  register3("cores-ibex-fill", (s) => {
    const n = s.n ?? 8, tick = Math.min(s.step ?? 0, n + 4);
    const done = (depth) => Math.max(0, Math.min(n, tick - depth + 1));
    const visual = '<div class="core-compare">' + ibexGrid("Ibex 两级 (IF → ID/EX)", ["IF", "ID/EX"], n, tick) + ibexGrid("五级流水线 (IF → ID → EX → MEM → WB)", ["IF", "ID", "EX", "MEM", "WB"], n, tick) + "</div>";
    return panel4(
      "让两条流水线从空载一起起步",
      options3("独立指令数", "n", n, [2, 4, 8]) + steps3("step", tick, n + 4, "走一拍"),
      visual + readings3([["两级已完成", done(2) + " / " + n], ["五级已完成", done(5) + " / " + n], ["当前周期", tick]])
    );
  });
  register3("cores-ibex-target-alu", (s) => {
    const jumps2 = s.jumps ?? 4, shared = 24 + 2 * jumps2, dedicated = 24 + jumps2, max = 36;
    const bar = (name, val, extra) => '<div class="core-bar-row"><span>' + name + '</span><div class="core-bar"><i style="width:' + 24 / max * 100 + '%">24</i>' + (extra ? '<b style="width:' + extra / max * 100 + '%">+' + extra + "</b>" : "") + "</div><strong>" + val + " 拍</strong></div>";
    const visual = '<div class="core-bars">' + bar("共用主 ALU", shared, 2 * jumps2) + bar("独立目标加法器", dedicated, jumps2) + "</div>";
    return panel4(
      "改变实际跳转次数，比较等待",
      options3("6 条分支中实际跳转", "jumps", jumps2, [0, 2, 4, 6]),
      visual + readings3([
        ["共用加法器", "24 + " + jumps2 + " × 2 = " + shared + " 拍"],
        ["独立目标加法器", "24 + " + jumps2 + " × 1 = " + dedicated + " 拍"],
        ["节省", jumps2 + " 拍"]
      ])
    );
  });
  function issuePlan(deps, latency, width) {
    const issued = deps.map(() => 0), plan = [];
    for (let tick = 1; issued.some((v) => v === 0); tick++) {
      const ready = deps.map((dep, i) => !issued[i] && (dep === null || issued[dep] > 0 && issued[dep] + latency[dep] <= tick));
      const picked = ready.flatMap((ok, i) => ok ? [i] : []).slice(0, width);
      picked.forEach((i) => issued[i] = tick);
      plan.push(picked);
    }
    return plan;
  }
  register3("step-ready-pair step-ready-bypass cores-issue-width cores-ready-first", (s, l) => {
    const pair = l.id === "step-ready-pair", serial = ["step-ready-bypass", "cores-ready-first"].includes(l.id);
    const width = s.width ?? (serial ? 1 : 2), depends = s.dep ?? 1;
    const shortQueue = l.id === "step-ready-bypass";
    const deps = pair ? [null, depends ? 0 : null] : shortQueue ? [null, 0, null] : [null, 0, null, serial ? 2 : 1], latency = deps.map((_, i) => serial && i === 0 ? 3 : 1);
    const plan = issuePlan(deps, latency, width), n = Math.min(s.step ?? 0, plan.length);
    const picked = plan[n - 1] ?? [];
    const issuedAt = deps.map((_, i) => plan.findIndex((t) => t.includes(i)) + 1);
    const rules = pair ? depends ? "I2 读取 I1 产生的 x5" : "I1 和 I2 的输入都已就绪" : shortQueue ? "I2 等 I1，I3 独立。I1 的结果在第 4 拍可用。" : "I2 等 I1，I3 独立，I4 等 " + (serial ? "I3。I1 的结果在第 4 拍可用。" : "I2。结果从下一拍可用。");
    const queueCards = '<div class="core-queue">' + deps.map((dep, i) => {
      const t = issuedAt[i], isNow = picked.includes(i), gone = t > 0 && t < n;
      const ready = dep === null || issuedAt[dep] > 0 && issuedAt[dep] < n && issuedAt[dep] + latency[dep] <= n;
      const badge = isNow ? "本拍发射" : gone ? "第 " + t + " 拍已发" : n === 0 ? "尚未开始" : ready ? "就绪排队" : "等 I" + (dep + 1);
      const stateCls = isNow ? "active" : gone ? "done" : ready && n > 0 ? "ready" : "wait";
      return '<div class="queue-slot ' + stateCls + '"><b>I' + (i + 1) + "</b><small>" + (dep === null ? "独立" : "等 I" + (dep + 1)) + "</small><span>" + badge + "</span></div>";
    }).join("") + "</div>";
    const timeline = '<div class="core-ticks">' + plan.map((list2, idx) => {
      const t = idx + 1;
      return '<div class="tick-chip' + (t === n ? " current" : "") + (t > n ? " future" : "") + '"><span>第 ' + t + " 拍</span><b>" + (t <= n ? list2.map((i) => "I" + (i + 1)).join("、") || "等待" : "…") + "</b></div>";
    }).join("") + "</div>";
    return panel4(
      "逐拍从队列发射",
      options3("每拍最多发射", "width", width, [[1, "1 条"], [2, "2 条"]]) + (pair ? options3("I2 的输入", "dep", depends, [[1, "等待 I1"], [0, "独立"]]) : "") + steps3("step", n, plan.length, "走一拍"),
      queueCards + timeline + readings3([
        ["依赖关系", rules],
        ["本拍发射", n ? picked.map((i) => "I" + (i + 1)).join("、") || "等待数据" : "尚未开始"],
        ["仍在排队", deps.map((_, i) => i).filter((i) => !plan.slice(0, n).some((t) => t.includes(i))).map((i) => "I" + (i + 1)).join("、") || "全部发出"]
      ])
    );
  });
  register3("step-commit-in-order cores-retire-order", (s, l) => {
    const pair = l.id === "step-commit-in-order", finish = pair ? [4, 1] : [4, 1, 2, 3], width = s.width ?? (pair ? 1 : 2);
    let head = 0;
    const plan = [];
    for (let tick = 1; head < finish.length; tick++) {
      const picked2 = [];
      while (head < finish.length && picked2.length < width && finish[head] < tick) picked2.push(head++);
      plan.push(picked2);
    }
    const n = Math.min(s.step ?? 0, plan.length), retired = plan.slice(0, n).flat(), picked = plan[n - 1] ?? [];
    const deq = finish.findIndex((_, i) => !retired.includes(i));
    const rob = '<div class="core-queue rob-strip">' + finish.map((f, i) => {
      const isNow = picked.includes(i), isDone = retired.includes(i) && !isNow, ready = f <= n;
      const cls = isNow ? "active" : isDone ? "done" : ready ? "ready" : "wait";
      const label = isNow ? "本拍提交" : isDone ? "已提交" : ready ? "已完成等提交" : "第 " + f + " 拍末完成";
      return '<div class="queue-slot ' + cls + '"><b>I' + (i + 1) + (i === deq ? " <em>队头</em>" : "") + "</b><small>第 " + f + " 拍末完</small><span>" + label + "</span></div>";
    }).join("") + "</div>";
    return panel4(
      "观察拍末的完成与提交",
      options3("每拍最多提交", "width", width, [[1, "1 条"], [2, "2 条"]]) + steps3("step", n, plan.length, "走一拍"),
      rob + readings3([
        ["各条指令完成的拍末", finish.map((t, i) => "I" + (i + 1) + " 第" + t + "拍").join("，")],
        ["已完成，等提交", finish.flatMap((t, i) => t <= n && !retired.includes(i) ? ["I" + (i + 1)] : []).join("、") || "无"],
        ["本拍提交", picked.map((i) => "I" + (i + 1)).join("、") || "无"]
      ])
    );
  });

  // ui/app.js
  var chapters = [
    ["bits", "从灯到数字", "拨一盏灯，再用两张点卡数出 1、2、3。", "01", "bit"],
    ["logic", "组合逻辑", "连接逻辑门，造出全加器和多路选择器。", "02", "gates"],
    ["state", "时钟与状态", "沿着时钟边沿跟踪寄存器和程序计数器。", "03", "wave"],
    ["cpu", "第一颗处理器", "给运算单元接上控制信号，执行第一条指令。", "04", "chip"],
    ["asm", "RISC-V 指令", "操作寄存器和内存，用分支改变执行顺序。", "05", "code"],
    ["program", "程序与调试", "遍历数组、调用函数，调通数列求和。", "06", "stack"],
    ["pipeline", "五级流水线", "逐拍观察数据依赖、转发、停顿与分支。", "07", "pipe"],
    ["perf", "缓存与性能", "查看缓存命中，比较周期数和实际执行时间。", "08", "cache"],
    ["cores", "走进开源处理器", "从教学核读到香山，跟踪真实设计的发射与提交。", "09", "core"]
  ];
  var lessons3 = studyCourse;
  var h3 = Bench.html;
  var app = document.getElementById("app");
  var key = "xintu.rv32.study.v1";
  var empty = () => ({ done: {}, drafts: {}, parts: {}, choices: {}, last: "first-bit", trace: [], sandbox: null });
  var state;
  try {
    state = Object.assign(empty(), JSON.parse(localStorage.getItem(key)) || {});
  } catch {
    state = empty();
  }
  session.lastRVTrace = state.trace;
  session.lastRVTraceInfo = state.traceInfo;
  session.sandboxStorage = { get: () => state.sandbox, set: (v) => {
    state.sandbox = v;
    persist();
  }, parts: () => state.parts, hardware: () => hardware2 };
  var lesson = null;
  var reviewOrigin = null;
  var feedback2 = null;
  var hints = 0;
  var shownSolution = false;
  var storeIssue = false;
  function persist() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      storeIssue = true;
    }
  }
  var currentDraft = () => {
    if (!lesson) return {};
    const saved = state.drafts[lesson.id] ?? {};
    const draft = { control: lesson.presetControl, ...lesson.startingCircuit, ...saved };
    if (CircuitCourse.practice(lesson, saved)) Object.assign(draft, CircuitCourse.seed(lesson), { input: lesson.inputs.map(() => 0) }, saved.wirePractice, { boardMode: "practice" });
    if (PairGuide.matches(lesson)) draft.nodes = PairGuide.layout(draft);
    return draft;
  };
  var hardware2 = Logic.hardware(state.parts);
  session.labContext = () => ({ l: lesson, d: currentDraft(), hardware: hardware2, overrides: state.choices });
  session.rememberTrace = (trace) => {
    const hasStop = trace.at(-1)?.op === "ebreak";
    state.traceInfo = { length: trace.length - Number(hasStop), hasStop };
    state.trace = trace.slice(0, 13).map(({ op, rd, rs1, rs2, taken, text, pc }) => ({ op, rd, rs1, rs2, taken, text, pc }));
    session.lastRVTrace = state.trace;
    session.lastRVTraceInfo = state.traceInfo;
    persist();
  };
  function clearMark() {
    feedback2 = null;
    const el = document.querySelector("#submit-result");
    if (el) el.innerHTML = "";
  }
  session.saveDraftOnly = (changes2, { keepResult = false } = {}) => {
    if (!lesson) return;
    const saved = state.drafts[lesson.id] ??= {};
    if (CircuitCourse.practice(lesson, saved) && ("nodes" in changes2 || "outputs" in changes2 || "input" in changes2)) {
      Object.assign(saved.wirePractice ??= {}, changes2);
    } else Object.assign(saved, changes2);
    if (!keepResult) clearMark();
    persist();
    if (hints && !hasBoardHint2()) showHints();
  };
  session.setLabDraft = (changes2, options4) => {
    session.saveDraftOnly(changes2, options4);
    session.refreshBench();
  };
  var list = (id) => lessons3.filter((l) => l.chapter === id);
  var chap = (id) => chapters.find((c) => c[0] === id);
  var firstOpen = () => lessons3.find((l) => !state.done[l.id]) || lessons3[0];
  function introduceNewLessons() {
    if (state.courseEdition === "small-steps") return;
    const lastIndex = lessons3.findIndex((l) => l.id === state.last);
    const missing = lessons3.slice(0, lastIndex).find((l) => !state.done[l.id]);
    if (missing) state.last = missing.id;
    state.courseEdition = "small-steps";
  }
  introduceNewLessons();
  persist();
  function resume() {
    const last = lessons3.find((l) => l.id === state.last);
    return last && !state.done[last.id] ? last : firstOpen();
  }
  var total = () => lessons3.filter((l) => state.done[l.id]).length;
  var jump = (id) => "#lab/" + id;
  var reviewLink = (id) => jump(id) + "?from=" + encodeURIComponent(lesson.id);
  var num = (n) => String(n).padStart(2, "0");
  function icon(id) {
    const groups = {
      bit: [0, 1, 4, 5, 8, 9, 12, 13],
      gates: [0, 1, 4, 6, 7, 8, 10, 12, 13],
      wave: [2, 3, 6, 8, 9, 10, 12],
      chip: [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14],
      code: [1, 3, 4, 6, 9, 11, 12, 14],
      stack: [1, 2, 4, 7, 9, 10, 12, 15],
      pipe: [0, 1, 5, 6, 10, 11, 15],
      cache: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14],
      core: [1, 2, 4, 7, 8, 10, 11, 13, 14]
    };
    return '<span class="pixel" aria-hidden="true">' + Array.from({ length: 16 }, (_, i) => '<i class="' + ((groups[id] || []).includes(i) ? "on" : "") + '"></i>').join("") + "</span>";
  }
  function map() {
    const next4 = resume(), c = chap(next4.chapter), done = total();
    const cards2 = chapters.filter((ch) => list(ch[0]).length).map((ch) => {
      const ls = list(ch[0]), n = ls.filter((l) => state.done[l.id]).length, allDone = n === ls.length;
      return '<details class="chaptercard' + (allDone ? " completed" : "") + '" id="ch-' + ch[0] + '"><summary><div class="cardtop">' + icon(ch[4]) + "<span>单元 " + ch[3] + '</span><span class="cardcount">' + (allDone ? "✓ " : "") + n + " / " + ls.length + "</span></div><h3>" + ch[1] + "</h3><p>" + ch[2] + '</p><div class="cardbottom"><span class="meter"><i style="width:' + n / ls.length * 100 + '%"></i></span><b aria-hidden="true">⌄</b></div></summary><div class="chapterlist">' + ls.map((l, i) => '<a href="' + jump(l.id) + '"><span>' + num(i + 1) + "</span>" + h3(l.title) + "<b>" + (state.done[l.id] ? "✓" : "→") + "</b></a>").join("") + "</div></details>";
    }).join("");
    const hwStatus = '<div class="hwstatus"><span>自造 CPU 部件</span><a href="' + jump("full-adder") + '">全加器 ' + (state.parts["full-adder"] ? "✓ 已接入" : "待接") + '</a><a href="' + jump("mux") + '">选择器 ' + (state.parts.mux ? "✓ 已接入" : "待接") + '</a><a class="sandboxlink" href="#sandbox">自由沙盒 ↗</a></div>';
    const banner = done === lessons3.length ? '<section class="complete-banner" role="status"><strong>🎉 恭喜！已通关全部 ' + lessons3.length + ' 关</strong><p>你已经亲手从一盏灯搭到了五级流水线与开源处理器模型。可以打开 <a href="#sandbox">自由实验沙盒</a> 任意设计电路与编写 RISC-V 程序。</p></section>' : "";
    app.innerHTML = '<div class="wrap"><section class="hero"><div class="herotext"><div class="eyeline"><i></i>数字电路 × RISC-V</div><h1>从逻辑门<br>到<span>流水线</span></h1><p>接出你的第一个加法器，运行自己写的程序，再逐拍观察处理器怎样工作。</p><a class="btn herocta" href="' + jump(next4.id) + '">' + (done || Object.keys(state.drafts).length ? "继续学习" : "开始第一关") + ' <b>→</b></a></div><div class="heroart"><img src="assets/chip-package.webp" width="1536" height="1024" alt="蓝色电路板上的芯片封装，四边的银色引脚逐一焊在板上，外壳左下角有标记第 1 脚的小圆点。"></div></section><section class="progresspanel"><div class="progressname"><span class="statdot"></span><b>我的学习进度</b></div><div class="meter"><i style="width:' + done / lessons3.length * 100 + '%"></i></div><strong>' + done + " <small>/ " + lessons3.length + ' 关</small></strong><a href="' + jump(next4.id) + '">' + (done === lessons3.length ? "重新练习" : "接下来") + " · " + h3(next4.title) + " →</a>" + hwStatus + "</section>" + banner + '<div class="sectionhead"><div><h2>学习单元</h2></div><p>' + chapters.filter((ch) => list(ch[0]).length).length + ' 个单元，可按顺序学习或直接选关</p></div><div class="cards">' + cards2 + "</div></div>";
    if (done || Object.keys(state.drafts).length) {
      document.querySelector(".herocta").insertAdjacentHTML("afterend", '<a class="restart-lamps" href="' + jump("lamp-right") + '">重新练“两张点卡”</a>');
    }
  }
  var mappings = { bits: ["f/3", "F3 数字逻辑电路基础"], logic: ["f/3", "F3 数字逻辑电路基础"], state: ["f/4", "F4 计算机系统的状态机模型"], cpu: ["e/5", "E5 功能完备的迷你 RISC-V 处理器"], asm: ["d/3", "D3 RISC-V 指令集"], program: ["d/4", "D4 程序的机器级表示"], pipeline: ["b/4", "B4 流水线处理器"], perf: ["b/3", "B3 性能优化和简易缓存"] };
  function reading(c) {
    const pair = mappings[c];
    if (!pair) return "";
    return '<p class="source"><b>一生一芯 v26.07</b>　' + pair[1] + '　<a target="_blank" rel="noreferrer" href="https://ysyx.oscc.cc/docs/2607/' + pair[0] + '.html">讲义 ↗</a></p>';
  }
  var refs = (l) => (l.refs || []).map((r) => '<a class="ref" href="' + h3(r.url) + '" target="_blank" rel="noreferrer">' + h3(r.title) + " ↗</a>").join("");
  function progressNav(c) {
    const ls = list(c[0]);
    return '<aside class="sidebar"><a class="back" href="#map">← 学习地图</a><div class="sidecaption">单元 ' + c[3] + "</div><h2>" + c[1] + '</h2><div class="sidelessons">' + ls.map((l, i) => '<a class="' + (l.id === lesson.id ? "active" : "") + '" href="' + jump(l.id) + '"><span>' + num(i + 1) + "</span><b>" + h3(l.title) + "</b>" + (state.done[l.id] ? "<em>✓</em>" : "") + "</a>").join("") + '</div><a class="sideguide" href="#guide">学习手册 ↗</a></aside>';
  }
  function hardwareInfo() {
    const partNames = { "full-adder": "全加器", mux: "选择器" };
    return '<details class="parts"><summary>查看本机使用的电路</summary><p>' + Object.keys(partNames).map((id) => '<a href="' + jump(id) + '">' + partNames[id] + "</a> · " + (state.parts[id] ? "你的接线" : "示范电路")).join("　") + "。通关后，CPU 用你的单比特电路逐位计算 32 位结果。已完成的指令控制也会用于运行汇编。</p></details>";
  }
  function stepGuide(l) {
    const example = l.worked ?? (l.type === "number" ? "" : l.example);
    const target = lessons3.find((v) => v.id === l.review);
    return '<section class="stepguide" aria-label="这一关怎么接着学"><div class="stepintro"><span>' + h3(l.prior) + "</span> " + h3(l.next) + "</div>" + (example ? '<details class="worked"><summary>先看一个例子</summary><p>' + h3(example) + "</p></details>" : "") + (target ? '<a class="recall" href="' + reviewLink(target.id) + '">想不起来？回看「' + h3(target.title) + "」</a>" : "") + "</section>";
  }
  function learningSequence() {
    return '<section class="studysequence"><h2>每一关接着学什么</h2><p>展开一个单元，可以从刚会的操作找到下一步，也可以回到任意练习。</p>' + chapters.map((c) => "<details><summary>" + h3(c[1]) + " · " + list(c[0]).length + " 关</summary><ol>" + list(c[0]).map((l) => '<li><a href="' + jump(l.id) + '">' + h3(l.title) + "</a><p>" + h3(l.prior) + " " + h3(l.next) + "</p></li>").join("") + "</ol></details>").join("") + "</section>";
  }
  function lab() {
    const c = chap(lesson.chapter), i = lessons3.indexOf(lesson);
    app.innerHTML = '<div class="wrap labshell">' + progressNav(c) + '<article class="lessonbody"><div class="crumb"><a href="#map">学习地图</a> / ' + c[1] + " / 第 " + num(i + 1) + ' 关</div><div class="lessonhead"><h1>' + h3(lesson.title) + "</h1><span>" + num(i + 1) + " <small>/ " + lessons3.length + '</small></span></div><div class="brief"><b>过关目标</b><p>' + h3(lesson.goal) + '</p></div><div class="teach">' + h3(lesson.lesson) + '</div><section class="work"><div class="workbar"><span class="instrument"></span><h2>实验台</h2><span class="labtype">' + ({ bits: "输入与输出", circuit: "逻辑门接线", wave: "时序推演", number: "推演与计算", asm: "RV32I 执行器", datapath: "CPU 数据通路", "pipeline-lab": "流水线排程", "cache-lab": "缓存访问", "clock-lab": "性能比较" }[lesson.type] || "交互实验") + '</span></div><div id="bench"></div></section><div id="hints"></div><div class="submitrow"><button class="btn primary" data-click="study-submit">检查并通关 →</button><button class="btn" id="hint-btn" data-click="study-hint">给我一步提示</button></div><div id="submit-result" aria-live="polite"></div><div class="connections"><h3>与后面实验的联系</h3><p>' + h3(lesson.bridge) + "</p>" + refs(lesson) + reading(lesson.chapter) + (["cpu", "asm", "program"].includes(lesson.chapter) ? hardwareInfo() : "") + '</div><div class="prevnext">' + (i ? '<a href="' + jump(lessons3[i - 1].id) + '">← 上一关</a>' : "<span></span>") + (state.done[lesson.id] && i < lessons3.length - 1 ? '<a href="' + jump(lessons3[i + 1].id) + '">下一关 →</a>' : '<a href="#map">选择其他关卡 ↗</a>') + "</div></article></div>";
    session.refreshBench();
    showHints();
    showResult();
    document.querySelector(".brief").insertAdjacentHTML("beforebegin", stepGuide(lesson));
    if (reviewOrigin) document.querySelector(".crumb").insertAdjacentHTML("afterend", '<a class="return-study" href="' + jump(reviewOrigin.id) + '">← 回到刚才的「' + h3(reviewOrigin.title) + "」</a>");
    if (lesson.type === "choice") document.querySelector(".labtype").textContent = "读题与选择";
    if (lesson.chapter === "bits") {
      const extra = document.querySelector(".connections");
      extra.innerHTML = "<details><summary>这一步以后怎么用</summary><p>" + h3(lesson.bridge) + "</p>" + reading(lesson.chapter) + "</details>";
    }
  }
  session.refreshBench = () => {
    const bench = document.getElementById("bench");
    if (!lesson || !bench) return;
    const draft = currentDraft();
    if (CircuitCourse.hasPractice(lesson)) document.querySelector(".teach").textContent = draft.boardMode === "practice" ? lesson.lesson : "这是你的自由画布，可以拖入元件自行接线。点「回到分步练习」可以从已经接好的那部分继续，两张画布分别保存。";
    bench.innerHTML = Experiments.render(lesson, draft) + Bench.render(lesson, draft);
    Experiments.mount(bench, lesson, draft);
    if (Decoder.matches(lesson)) {
      Decoder.mount(lesson, draft, hints > 0);
      const guided2 = Decoder.guided(lesson, draft), page2 = Decoder.page(draft);
      document.querySelector(".submitrow .primary").textContent = guided2 && page2 < 5 ? "下一步 →" : "检查并通关 →";
      showHints();
    } else if (lesson.type === "circuit" || lesson.type === "datapath") Wiring.mount(lesson, draft);
    if (hasBoardHint2()) Wiring.showPairHint(hints > 0);
    if (lesson.type === "bits") DragParts.bindSwitches(bench, Bench.bit);
  };
  function hasBoardHint2() {
    if (!lesson) return false;
    if (Decoder.matches(lesson)) return Decoder.hasBoardHint(lesson, currentDraft()) || !Decoder.guided(lesson, currentDraft());
    return CircuitCourse.matches(lesson) || PairGuide.matches(lesson) || lesson.type === "datapath";
  }
  function showHints() {
    const box = document.getElementById("hints");
    if (!box) return;
    if (hasBoardHint2()) {
      box.replaceChildren();
      document.getElementById("hint-btn").hidden = true;
      Wiring.showPairHint(hints > 0);
      return;
    }
    const draft = currentDraft(), live = ["bits", "wave"].includes(lesson.type) || lesson.id === "decoder" && Decoder.guided(lesson, draft);
    const starterOpen = !!box.querySelector("details")?.open;
    const lines = hints ? [LessonHints.next(lesson, draft)] : [];
    const solved = lesson.type === "choice" && draft.choice === lesson.correct || lesson.type === "number" && String(draft.number ?? "").trim() !== "" && Number(draft.number) === lesson.answer;
    if (!live && !solved) lines.push(...lesson.hints.slice(1, hints));
    box.innerHTML = hints ? '<div class="hintbox"><b>' + (live ? "看当前这一步" : "逐步提示") + "</b><ol>" + lines.map((t) => "<li>" + h3(t) + "</li>").join("") + "</ol>" + (hints === lesson.hints.length && lesson.solution ? '<button class="btn" data-click="study-solution">' + (shownSolution ? "收起" : "查看") + "参考程序</button>" + (shownSolution ? "<pre>" + h3(lesson.solution) + "</pre>" : "") : "") + "</div>" : "";
    if (hints && lesson.type === "asm" && draft.code != null && draft.code !== lesson.starter) {
      box.firstElementChild.insertAdjacentHTML("beforeend", "<details" + (starterOpen ? " open" : "") + "><summary>对照本关起步程序</summary><pre>" + h3(lesson.starter) + "</pre></details>");
    }
    const b = document.getElementById("hint-btn");
    b.hidden = false;
    b.disabled = !live && (solved && hints > 0 || hints >= lesson.hints.length);
    b.textContent = hints ? live ? "收起提示" : "下一条提示（" + hints + "/" + lesson.hints.length + "）" : "给我一步提示";
  }
  function showResult() {
    const b = document.getElementById("submit-result");
    if (!b || !feedback2) return;
    const next4 = lessons3[lessons3.indexOf(lesson) + 1];
    b.innerHTML = '<div class="feedback ' + (feedback2.ok ? "success" : "error") + '"><strong>' + (feedback2.ok ? "✓ 已通关" : "再试一次") + "</strong><p>" + h3(feedback2.message) + "</p>" + (feedback2.ok ? '<a class="btn primary" href="' + (next4 ? jump(next4.id) : "#map") + '">' + (next4 ? "进入下一关 · " + h3(next4.title) : "返回学习地图") + " →</a>" : "") + "</div>";
    if (!feedback2.ok) {
      const review = lessons3.find((l) => l.id === lesson.review);
      if (review) b.querySelector(".feedback").insertAdjacentHTML("beforeend", '<a href="' + reviewLink(review.id) + '">先回看「' + h3(review.title) + "」</a>");
    }
  }
  function submit() {
    const draft = currentDraft();
    feedback2 = Bench.check(lesson, draft);
    if (feedback2.ok && Decoder.guided(lesson, draft) && Decoder.page(draft) < 5) {
      hints = 0;
      session.setLabDraft({ walk: { ...draft.walk, page: Decoder.page(draft) + 1 } });
      return;
    }
    if (feedback2.ok) {
      state.done[lesson.id] = true;
      if (["full-adder", "mux"].includes(lesson.id)) {
        state.parts[lesson.id] = structuredClone({ nodes: draft.nodes, outputs: draft.outputs });
        hardware2 = Logic.hardware(state.parts);
      }
      if (lesson.type === "datapath") state.choices[lesson.instruction] = [...currentDraft().control];
      persist();
      lab();
      document.querySelector("#submit-result .btn.primary")?.focus({ preventScroll: true });
      document.getElementById("submit-result")?.scrollIntoView({ block: "nearest" });
    } else showResult();
  }
  var manual = [
    ["算术", "add / sub / addi", "add a0, a1, a2", "把两个寄存器相加。addi 的第三项是有符号 12 位常数。"],
    ["位运算", "and / or / xor / andi / ori / xori", "andi a0, a0, 15", "逐位逻辑运算，例子保留最低四位。"],
    ["移位与比较", "sll / srl / sra / slli / srli / srai / slt / sltu / slti / sltiu", "srai a0, a0, 1", "算术右移保留符号，逻辑右移补零。比较结果为 0 或 1，u 表示按无符号数比较。"],
    ["访问内存", "lb / lbu / lh / lhu / lw / sb / sh / sw", "lw a0, 4(sp)", "有效地址为基址加字节偏移。b、h、w 分别访问 1、2、4 字节。"],
    ["条件分支", "beq / bne / blt / bge / bltu / bgeu", "bne a0, zero, loop", "相等、不等、小于、大于等于时跳转。目标可写成标签。"],
    ["函数与跳转", "jal / jalr", "jal ra, fn　或　jalr zero, 0(ra)", "调用把下一条地址存入 ra。返回时跳到 ra 保存的地址。"],
    ["高位常数", "lui / auipc", "lui a0, 0x12345", "lui 把常数放到高 20 位。auipc 将高位常数加到当前 PC。"],
    ["常用伪指令", "li / mv / neg / not / j / ret / nop / beqz / bnez", "li a0, 0x12345\nbeqz a0, done", "li 支持任意 32 位整数（超出 12 位时自动拆成 lui + addi）；beqz/bnez 与 x0 比较；ret 等价于 jalr zero, 0(ra)。"],
    ["顺序与环境", "fence / ebreak / ecall", "ebreak", "本实验用 ebreak 停止。单核、顺序内存模型下 fence 不改变可见数据。ecall 报告环境调用，实验机没有操作系统。"]
  ];
  function guide() {
    const refs2 = (openCoreRefs || []).map((r) => '<div class="readingcard"><h3>' + h3(r.name) + "</h3><p>" + h3(r.desc) + '</p><a href="' + h3(r.url) + '" target="_blank" rel="noreferrer">项目或文档 ↗</a>　<a href="' + h3(r.source) + '" target="_blank" rel="noreferrer">' + h3(r.sourceTitle) + " ↗</a></div>").join("");
    app.innerHTML = '<div class="wrap handbook"><a class="back" href="#map">← 学习地图</a><h1>学习手册</h1><p class="guidelead">按需查阅指令、操作快捷键、实验约定和对应讲义。也可前往 <a href="#sandbox">自由实验沙盒</a> 自由搭建电路或联调流水线。</p><section><h2>怎样学这一课</h2><p>先读过关目标，再动手预测。接线题同时支持拖拽和「点击起点 → 点击终点」连线，按 Delete 键可删除选中的门或拔线；汇编编辑器支持 Tab 缩进、Ctrl+Enter 运行与 Shift+Enter 单步执行。</p><p>做完全加器与选择器后，程序会把它们装入 CPU。运行过汇编程序，再到五级流水线单元选择“分析我运行的程序”，或在 <a href="#sandbox">自由沙盒</a> 实时对比开启/关闭转发的流水线排程。</p></section><section><h2>RV32I 指令速查</h2><p>寄存器 x0 固定为 0。x1 / ra 保存返回地址，x2 / sp 用作栈指针，x10 / a0 常用于参数和返回值。本机分开存放程序和 64 KiB 数据，支持自然对齐的访问，按小端顺序存放字节。</p><div class="manual">' + manual.map(([title, ops2, sample, desc]) => "<details><summary>" + title + " <small>" + ops2 + "</small></summary><pre>" + h3(sample) + "</pre><p>" + desc + "</p></details>").join("") + '</div><a href="https://docs.riscv.org/reference/isa/unpriv/rv32.html" target="_blank" rel="noreferrer">RISC-V 官方规范 ↗</a></section><section><h2>对照公开课程与处理器</h2><p>关卡顺序参考《一生一芯》v26.07 的 F3–F5、E5、D3–D4、B2–B4。游戏使用原创练习，模型的指令宽度、缓存结构和时序条件在相应关卡内给出。</p><div class="readinggrid">' + refs2 + '</div><p><a href="https://ysyx.oscc.cc/docs/" target="_blank" rel="noreferrer">一生一芯课程主页 ↗</a>　<a href="https://github.com/mortbopet/Ripes" target="_blank" rel="noreferrer">Ripes 图形化处理器模拟器 ↗</a></p></section><section><h2>保存学习进度</h2><p>本机自动保存接线、代码、沙盒与通关记录。更换浏览器或移动游戏目录前，可以导出一份学习进度。</p><div class="tools"><button class="btn" data-click="study-backup">导出进度</button><label class="btn">导入进度<input type="file" accept=".xintu" hidden data-change="study-restore"></label></div><p id="backup-msg" role="status">' + (storeIssue ? "当前浏览器无法自动保存，请导出进度。" : "") + "</p></section></div>";
  }
  function backup() {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: "xintu-v1", state })], { type: "application/octet-stream" }));
    a.href = url;
    a.download = "GEM芯实验室-学习进度.xintu";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  async function restore(file) {
    if (!file) return;
    const msg = document.getElementById("backup-msg");
    try {
      const data = JSON.parse(await file.text());
      if (data.kind !== "xintu-v1" || !data.state?.drafts || !data.state?.done) throw Error();
      state = { ...empty(), ...data.state };
      introduceNewLessons();
      hardware2 = Logic.hardware(state.parts);
      session.lastRVTrace = state.trace;
      session.lastRVTraceInfo = state.traceInfo;
      persist();
      msg.textContent = "已导入 " + total() + " 关的通关记录。";
    } catch {
      msg.textContent = "无法读取这份进度，请选择从本游戏导出的 .xintu 文件。";
    }
  }
  function route() {
    const [path, query] = location.hash.slice(1).split("?");
    const [page2, id] = path.split("/");
    const from = new URLSearchParams(query).get("from");
    reviewOrigin = lessons3.find((l) => l.id === from) || null;
    if (page2 === "resume") {
      location.replace(jump(resume().id));
      return;
    }
    const next4 = page2 === "lab" ? lessons3.find((l) => l.id === id) : null;
    if (next4 !== lesson) {
      Wiring.unmount();
      Bench.forget();
      feedback2 = null;
      hints = 0;
      shownSolution = false;
    }
    lesson = next4;
    for (const p of ["map", "lab", "sandbox", "guide"]) document.getElementById("nav-" + p)?.classList.toggle("active", p === (lesson ? "lab" : page2 === "sandbox" ? "sandbox" : page2 === "guide" ? "guide" : "map"));
    if (lesson) {
      state.last = reviewOrigin?.id ?? lesson.id;
      persist();
      lab();
    } else if (page2 === "sandbox") {
      Sandbox.render();
    } else if (page2 === "guide") {
      guide();
      document.querySelector(".handbook section").insertAdjacentHTML("afterend", learningSequence());
    } else map();
    document.title = (lesson ? lesson.title : page2 === "sandbox" ? "自由沙盒" : page2 === "guide" ? "学习手册" : "学习地图") + " · GEM芯实验室";
    window.scrollTo(0, 0);
  }
  var Study = { submit, hint: () => {
    hints = hasBoardHint2() || ["bits", "wave"].includes(lesson.type) || lesson.id === "decoder" && Decoder.guided(lesson, currentDraft()) ? Number(!hints) : Math.min(hints + 1, lesson.hints.length);
    showHints();
  }, solution: () => {
    shownSolution = !shownSolution;
    showHints();
  }, backup, restore };
  bindActions(app, Study);
  window.addEventListener("hashchange", route);
  route();
})();
